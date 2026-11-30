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
    listener.set_nonblocking(true).unwrap();
    let task = thread::spawn(move || {
        for _ in 0..count {
            let deadline = std::time::Instant::now() + std::time::Duration::from_secs(15);
            let (mut stream, _) = loop {
                match listener.accept() {
                    Ok(pair) => break pair,
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        assert!(std::time::Instant::now() < deadline, "Mock HTTP request did not arrive");
                        thread::sleep(std::time::Duration::from_millis(5));
                    }
                    Err(e) => panic!("Mock HTTP accept failed: {e}"),
                }
            };
            stream.set_nonblocking(false).unwrap();
            stream.set_write_timeout(Some(std::time::Duration::from_secs(5))).unwrap();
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
            assert_eq!(body["model"], "chatterbox");
            (200, "audio/wav", b"RIFF\x26\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00\x00\x7d\x00\x00\x02\x00\x10\x00data\x02\x00\x00\x00\x00\x00".to_vec())
        },
        1,
    );
    let mut c = Config::default();
    c.tts_url = url;
    assert!(speech(&client().unwrap(), &c, "hi").await.is_ok());
    join.join().unwrap();
}
#[test]
fn speech_provider_is_backward_compatible_and_allowlisted() {
    let mut cfg: Config = serde_json::from_value(json!({})).unwrap();
    assert_eq!(cfg.speech_model().unwrap(), "chatterbox");
    cfg.tts_provider = "kokoro".to_owned();
    assert!(cfg.validate().is_ok());
    cfg.tts_provider = "arbitrary".to_owned();
    assert!(cfg.validate().is_err());
}

#[tokio::test]
async fn sends_selected_kokoro_provider_and_voice() {
    let (url, join) = fake_http(
        |path, body| {
            assert_eq!(path, "/v1/audio/speech");
            assert_eq!(body, json!({"model":"kokoro","input":"hi","voice":"af_heart","response_format":"wav"}));
            (200, "audio/wav", b"RIFF\x26\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00\x00\x7d\x00\x00\x02\x00\x10\x00data\x02\x00\x00\x00\x00\x00".to_vec())
        },
        1,
    );
    let mut cfg = Config::default();
    cfg.tts_url = url;
    cfg.tts_provider = "kokoro".into();
    cfg.voice = "af_heart".into();
    assert!(speech(&client().unwrap(), &cfg, "hi").await.is_ok());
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
fn test_db() -> TestDb {
    static NEXT_DB: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let sequence = NEXT_DB.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    TestDb(std::env::temp_dir().join(format!("voice-rag-{}-{}-{sequence}.sqlite",
        std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos())))
}
fn mock_embeddings(digest: char, invalid: bool, count: usize) -> (String, thread::JoinHandle<()>) {
    fake_http(move |path, body| {
        let result = match path {
            "/api/tags" => json!({"models":[{"name":"nomic-embed-text:latest","digest":digest.to_string().repeat(64)}]}),
            "/api/embed" => {
                let n = body["input"].as_array().unwrap().len();
                let vector = if invalid { vec![0.0,0.0] } else { vec![1.0,0.0] };
                json!({"model":"nomic-embed-text:latest","embeddings":vec![vector;n]})
            }
            _ => panic!("Unexpected endpoint: {path}"),
        };
        (200, "application/json", serde_json::to_vec(&result).unwrap())
    }, count)
}
#[tokio::test]
async fn rag_ingest_search_delete() {
    let (url, join) = mock_embeddings('a', false, 6);
    let db = test_db();
    let mut cfg = Config::default();
    cfg.ollama_url = url;
    let http = client().unwrap();
    assert_eq!(rag::ingest(&db.0, &http, &cfg, "Print notes", "Paper is five pesos.", None).await.unwrap(), 1);
    let source = rag::sources(&db.0).unwrap().remove(0);
    assert_eq!(source.dimensions, 2);
    assert_eq!(source.model_digest, "a".repeat(64));
    assert!(rag::ingest(&db.0, &http, &cfg, "Print notes", "No overwrite", None).await.is_err());
    // Aliases match even though the rollback-compatible store uses raw model name.
    cfg.embedding_model = "nomic-embed-text:latest".into();
    let report = rag::search(&db.0, &http, &cfg, "Paper").await.unwrap();
    assert_eq!(report.hits.len(), 1);
    assert_eq!(report.hits[0].source, "Print notes");
    assert_eq!(report.hits[0].chunk, 1);
    assert_eq!(report.skipped_sources, 0);
    assert_eq!(rag::delete(&db.0, "Print notes", source.revision).unwrap(), 1);
    assert!(rag::sources(&db.0).unwrap().is_empty());
    // Empty search will not call Ollama.
    assert!(rag::search(&db.0, &http, &cfg, "Paper").await.unwrap().hits.is_empty());
    join.join().unwrap();
}
#[tokio::test]
async fn rag_legacy_reindex_and_changed_digest_are_safe() {
    let db = test_db();
    {
        let conn = rusqlite::Connection::open(&db.0).unwrap();
        conn.execute_batch("CREATE TABLE chunks(source TEXT NOT NULL,ordinal INTEGER NOT NULL,model TEXT NOT NULL,text TEXT NOT NULL,embedding TEXT NOT NULL,PRIMARY KEY(source,ordinal)); INSERT INTO chunks VALUES('Legacy',0,'nomic-embed-text','Original notes','[1.0,0.0]');").unwrap();
    }
    let mut cfg = Config::default();
    let http = client().unwrap();
    let (url, join) = mock_embeddings('a', false, 9);
    cfg.ollama_url = url;
    let old = rag::sources(&db.0).unwrap().remove(0);
    assert!(old.model_digest.is_empty());
    let report = rag::search(&db.0, &http, &cfg, "Notes").await.unwrap();
    assert_eq!(report.skipped_sources, 1);
    assert!(report.hits.is_empty());
    rag::reindex(&db.0, &http, &cfg, "Legacy", old.revision).await.unwrap();
    let current = rag::sources(&db.0).unwrap().remove(0);
    assert_ne!(old.revision, current.revision);
    assert!(rag::delete(&db.0, "Legacy", old.revision).is_err());
    assert_eq!(rag::search(&db.0, &http, &cfg, "Notes").await.unwrap().hits[0].text, "Original notes");
    join.join().unwrap();
    let (url, join) = mock_embeddings('b', false, 3);
    cfg.ollama_url = url;
    let report = rag::search(&db.0, &http, &cfg, "Notes").await.unwrap();
    assert_eq!(report.skipped_sources, 1);
    assert!(report.hits.is_empty());
    join.join().unwrap();
    // An old binary writing the original schema invalidates the verified metadata.
    let conn = rusqlite::Connection::open(&db.0).unwrap();
    conn.execute("UPDATE chunks SET text='Changed by old version' WHERE source='Legacy'", []).unwrap();
    let after = rag::sources(&db.0).unwrap().remove(0);
    assert!(after.model_digest.is_empty());
    assert_ne!(after.revision, current.revision);
}
#[tokio::test]
async fn rag_failed_replace_preserves_old_source() {
    let db = test_db();
    let mut cfg = Config::default();
    let http = client().unwrap();
    let (url, join) = mock_embeddings('a', false, 3);
    cfg.ollama_url = url;
    rag::ingest(&db.0, &http, &cfg, "Notes", "Old text", None).await.unwrap();
    join.join().unwrap();
    let old = rag::sources(&db.0).unwrap().remove(0);
    let (url, join) = mock_embeddings('b', true, 2);
    cfg.ollama_url = url;
    assert!(rag::ingest(&db.0, &http, &cfg, "Notes", "New text", Some(old.revision)).await.is_err());
    join.join().unwrap();
    let current = rag::sources(&db.0).unwrap().remove(0);
    assert_eq!(old.revision, current.revision);
    assert_eq!(old.model_digest, current.model_digest);
    let (url, join) = mock_embeddings('a', false, 3);
    cfg.ollama_url = url;
    assert_eq!(rag::search(&db.0, &http, &cfg, "Notes").await.unwrap().hits[0].text, "Old text");
    join.join().unwrap();
}

#[test]
fn model_identifiers_reject_whitespace() {
    let mut cfg = Config::default();
    cfg.embedding_model = "nomic-embed-text ".into();
    assert!(cfg.validate().is_err());
    cfg.embedding_model = "some-model:cloud ".into();
    assert!(cfg.validate().is_err());
}

#[tokio::test]
async fn optional_local_inference_streams_text_and_rejects_truncation() {
    for complete in [true, false] {
        let (url, join) = fake_http(move |path, body| {
            assert_eq!(path, "/v1/chat/completions");
            assert_eq!(body["model"], "local-test");
            assert_eq!(body["messages"], json!([{"role":"user","content":"hi"}]));
            assert!(body.get("tools").is_none());
            let mut reply = b"data: {\"choices\":[{\"delta\":{\"content\":\"Hello\"},\"finish_reason\":null}]}\r\n\r\n".to_vec();
            if complete {
                reply.extend_from_slice(b"data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n");
            }
            (200, "text/event-stream", reply)
        }, 1);
        let mut cfg = Config::default();
        cfg.inference_provider = "openai-local".into();
        cfg.inference_url = url;
        cfg.inference_model = "local-test".into();
        let mut tokens = String::new();
        let result = chat_stream(&client().unwrap(), &cfg, &[Message::text("user","hi")], &[], |t| tokens.push_str(t)).await;
        assert_eq!(tokens, "Hello");
        assert_eq!(result.is_ok(), complete);
        join.join().unwrap();
    }
}

#[tokio::test]
async fn optional_inference_fails_closed_for_tools_and_remote_endpoints() {
    let mut cfg = Config::default();
    cfg.inference_provider = "openai-local".into();
    cfg.inference_model = "local-test".into();
    assert!(chat_stream(&client().unwrap(), &cfg, &[], &[json!({})], |_| {}).await.is_err());
    let mut image = Message::text("user", "describe");
    image.images.push("dummy".into());
    assert!(chat_stream(&client().unwrap(), &cfg, &[image], &[], |_| {}).await.is_err());
    cfg.inference_url = "http://example.com".into();
    assert!(cfg.validate().is_err());
}

#[tokio::test]
async fn optional_catalog_is_read_only_and_rejects_bad_shapes() {
    for (payload, expected) in [
        (json!({"data":[{"id":"local-test"},{"id":"other"}]}), true),
        (json!({"data":[{"id":123}]}), false),
        (json!({"models":[]}), false),
    ] {
        let (url, join) = fake_http(move |path, body| {
            assert_eq!(path, "/v1/models");
            assert!(body.is_null());
            (200, "application/json", serde_json::to_vec(&payload).unwrap())
        }, 1);
        let mut cfg = Config::default();
        cfg.inference_provider = "openai-local".into();
        cfg.inference_url = url;
        cfg.inference_model = "local-test".into();
        let result = voice_core::local_inference_models(&client().unwrap(), &cfg).await;
        assert_eq!(result.is_ok(), expected);
        if expected { assert_eq!(result.unwrap(), vec!["local-test", "other"]); }
        join.join().unwrap();
    }
}

#[tokio::test]
async fn ollama_rejects_unsolicited_malformed_and_excessive_tool_calls() {
    let call = json!({"function":{"name":"current_time","arguments":{}}});
    for (calls, planning, expected) in [
        (json!([call.clone()]), false, false),
        (json!({"function":{}}), true, false),
        (json!(vec![call.clone(); 7]), true, false),
        (json!([call]), true, true),
    ] {
        let (url, join) = fake_http(move |_, _| {
            let reply = json!({"message":{"tool_calls":calls},"done":true});
            (200, "application/x-ndjson", format!("{reply}\n").into_bytes())
        }, 1);
        let mut cfg = Config::default();
        cfg.ollama_url = url;
        let defs = if planning { voice_core::tool_defs(&cfg) } else { vec![] };
        let result = chat_stream(&client().unwrap(), &cfg, &[], &defs, |_| {}).await;
        assert_eq!(result.is_ok(), expected);
        if expected { assert_eq!(result.unwrap().tool_calls.len(), 1); }
        join.join().unwrap();
    }
}

#[tokio::test]
async fn ollama_rejects_frames_after_completion_and_sanitizes_server_errors() {
    for reply in [
        "{\"done\":true}\n{\"message\":{\"content\":\"unexpected\"},\"done\":true}\n",
        "{\"error\":\"sensitive server text\"}\n",
    ] {
        let (url, join) = fake_http(move |_, _| (200, "application/x-ndjson", reply.as_bytes().to_vec()), 1);
        let mut cfg = Config::default();
        cfg.ollama_url = url;
        let err = chat_stream(&client().unwrap(), &cfg, &[], &[], |_| {}).await.unwrap_err().to_string();
        assert!(!err.contains("sensitive server text"));
        join.join().unwrap();
    }
}
