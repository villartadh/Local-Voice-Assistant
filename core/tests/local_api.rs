use serde_json::{json, Value};
use std::{
    io::{Read, Write},
    net::TcpListener,
    path::PathBuf,
    thread,
};
use voice_core::{chat_stream, client, rag, speech, Config, Message};

fn fake_http(
    handler: impl Fn(&str, Value) -> (u16, &'static str, Vec<u8>) + Send + 'static,
    count: usize,
) -> (String, thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let task = thread::spawn(move || {
        for _ in 0..count {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(std::time::Duration::from_secs(5)))
                .unwrap();
            let mut data = vec![];
            let mut buf = [0; 4096];
            let (end, len) = loop {
                let n = stream.read(&mut buf).unwrap();
                assert!(n > 0);
                data.extend_from_slice(&buf[..n]);
                if let Some(p) = data.windows(4).position(|x| x == b"\r\n\r\n") {
                    let headers = String::from_utf8_lossy(&data[..p]);
                    let length = headers
                        .lines()
                        .find_map(|line| {
                            line.to_lowercase()
                                .strip_prefix("content-length:")
                                .map(|s| s.trim().parse::<usize>().unwrap())
                        })
                        .unwrap_or(0);
                    break (p + 4, length);
                }
            };
            while data.len() < end + len {
                let n = stream.read(&mut buf).unwrap();
                assert!(n > 0);
                data.extend_from_slice(&buf[..n]);
            }
            let head = String::from_utf8_lossy(&data[..end]);
            let path = head
                .lines()
                .next()
                .unwrap()
                .split_whitespace()
                .nth(1)
                .unwrap();
            let body = if len == 0 {
                Value::Null
            } else {
                serde_json::from_slice(&data[end..end + len]).unwrap()
            };
            let (status, content_type, reply) = handler(path, body);
            write!(stream,"HTTP/1.1 {status} {}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",if status==200{"OK"}else{"Error"},reply.len()).unwrap();
            for part in reply.chunks(7) {
                stream.write_all(part).unwrap();
            }
        }
    });
    (url, task)
}
#[tokio::test]
async fn streams_complete_text_and_tool_payload() {
    let (url, join) = fake_http(
        |path, body| {
            assert_eq!(path, "/api/chat");
            assert_eq!(body["think"], false);
            assert_eq!(body["stream"], true);
            (200,"application/x-ndjson",b"{\"message\":{\"content\":\"Hello \"},\"done\":false}\n{\"message\":{\"content\":\"world.\"},\"done\":true}\n".to_vec())
        },
        1,
    );
    let mut cfg = Config::default();
    cfg.ollama_url = url;
    let mut tokens = String::new();
    let answer = chat_stream(
        &client().unwrap(),
        &cfg,
        &[Message::text("user", "Hi")],
        &[],
        |t| tokens.push_str(t),
    )
    .await
    .unwrap();
    assert_eq!(answer.content, "Hello world.");
    assert_eq!(tokens, answer.content);
    join.join().unwrap();
}
#[tokio::test]
async fn rejects_truncated_ollama_response() {
    let (url, join) = fake_http(
        |_, _| {
            (
                200,
                "application/x-ndjson",
                b"{\"message\":{\"content\":\"unfinished\"},\"done\":false}\n".to_vec(),
            )
        },
        1,
    );
    let mut c = Config::default();
    c.ollama_url = url;
    assert!(chat_stream(&client().unwrap(), &c, &[], &[], |_| {})
        .await
        .is_err());
    join.join().unwrap();
}
#[tokio::test]
async fn validates_wav_shape() {
    let (url, join) = fake_http(
        |path, body| {
            assert_eq!(path, "/v1/audio/speech");
            assert_eq!(body["response_format"], "wav");
            (200, "audio/wav", b"RIFF\x26\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00\x00\x7d\x00\x00\x02\x00\x10\x00data\x02\x00\x00\x00\x00\x00".to_vec())
        },
        1,
    );
    let mut c = Config::default();
    c.tts_url = url;
    assert!(speech(&client().unwrap(), &c, "hi").await.is_ok());
    join.join().unwrap();
}
#[tokio::test]
async fn reject_html_instead_of_audio() {
    let (url, join) = fake_http(
        |_, _| (200, "text/html", b"<html>error happened</html>".to_vec()),
        1,
    );
    let mut c = Config::default();
    c.tts_url = url;
    assert!(speech(&client().unwrap(), &c, "hi").await.is_err());
    join.join().unwrap();
}
struct TestDb(PathBuf);
impl Drop for TestDb {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}
#[tokio::test]
async fn rag_ingest_search_delete() {
    let (url, join) = fake_http(
        |path, body| {
            assert_eq!(path, "/api/embed");
            let count = body["input"].as_array().unwrap().len();
            (
                200,
                "application/json",
                serde_json::to_vec(&json!({"embeddings":vec![vec![1.0,0.0];count]})).unwrap(),
            )
        },
        2,
    );
    let db = TestDb(std::env::temp_dir().join(format!(
            "voice-rag-{}-{}.sqlite",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        )));
    let mut cfg = Config::default();
    cfg.ollama_url = url;
    let http = client().unwrap();
    assert_eq!(
        rag::ingest(&db.0, &http, &cfg, "Print notes", "Paper is five pesos.")
            .await
            .unwrap(),
        1
    );
    assert_eq!(rag::sources(&db.0).unwrap().len(), 1);
    let hits = rag::search(&db.0, &http, &cfg, "Paper").await.unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].source, "Print notes");
    assert_eq!(rag::delete(&db.0, "Print notes").unwrap(), 1);
    assert!(rag::sources(&db.0).unwrap().is_empty());
    join.join().unwrap();
}
