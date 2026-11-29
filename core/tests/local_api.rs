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
fn test_db() -> TestDb {
    TestDb(std::env::temp_dir().join(format!("voice-rag-{}-{}.sqlite",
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
async fn performance_profiles_bound_local_chat_requests() {
    let (url, join) = fake_http(|path, body| {
        assert_eq!(path, "/api/chat");
        assert_eq!(body["options"]["num_ctx"], 2048);
        assert_eq!(body["options"]["num_predict"], 256);
        assert_eq!(body["keep_alive"], "0");
        (200,"application/x-ndjson",b"{\"message\":{\"content\":\"OK\"},\"done\":true}\n".to_vec())
    }, 1);
    let mut cfg = Config::default();
    cfg.ollama_url = url;
    cfg.performance_profile = "low_memory".into();
    assert_eq!(chat_stream(&client().unwrap(), &cfg, &[Message::text("user","Hi")], &[], |_| {}).await.unwrap().content,"OK");
    join.join().unwrap();
    cfg.performance_profile = "unknown".into();
    assert!(cfg.validate().is_err());
}

#[tokio::test]
async fn pilot_backup_restore_rehearsal_preserves_original_and_knowledge() {
    // Only a unique synthetic directory; never touch installed app data.
    struct Fixture(PathBuf);
    impl Drop for Fixture {
        fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
    }
    let root = std::env::temp_dir().join(format!("voice-pilot-{}-{}",
        std::process::id(), std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
    std::fs::create_dir(&root).unwrap();
    let root = Fixture(root);
    let original = root.0.join("original");
    let archive = root.0.join("backup");
    let restored = root.0.join("restored");
    for dir in [&original, &archive, &restored] { std::fs::create_dir(dir).unwrap(); }
    let config_path = original.join("config.json");
    let db_path = original.join("knowledge.sqlite3");
    let (url, server) = mock_embeddings('a', false, 3);
    let mut cfg = Config::default();
    cfg.ollama_url = url;
    cfg.chat_model = "qwen3:1.7b".into();
    voice_core::recovery::save(&config_path, &cfg).unwrap();
    cfg.chat_model = "qwen3:4b".into();
    voice_core::recovery::save(&config_path, &cfg).unwrap();
    rag::ingest(&db_path, &client().unwrap(), &cfg, "Synthetic pilot notes",
        "Synthetic evidence only.", None).await.unwrap();
    server.join().unwrap();
    let source = rag::sources(&db_path).unwrap().remove(0);

    // All database connections are closed. The copy is isolated and
    // byte-checked before use. Real stopped-device backup remains manual.
    let names = ["config.json", "config.bak", "knowledge.sqlite3"];
    let saved: Vec<_> = names.iter().map(|n| std::fs::read(original.join(n)).unwrap()).collect();
    for (name, bytes) in names.iter().zip(&saved) {
        std::fs::copy(original.join(name), archive.join(name)).unwrap();
        std::fs::copy(archive.join(name), restored.join(name)).unwrap();
        assert_eq!(&std::fs::read(restored.join(name)).unwrap(), bytes);
    }
    let restored_config = restored.join("config.json");
    let restored_db = restored.join("knowledge.sqlite3");
    assert_eq!(voice_core::recovery::load(&restored_config).unwrap().chat_model, "qwen3:4b");
    std::fs::write(&restored_config, b"synthetic corrupt settings").unwrap();
    let previous = voice_core::recovery::restore(&restored_config).unwrap();
    assert_eq!(previous.chat_model, "qwen3:1.7b");
    assert_eq!(std::fs::read(&restored_db).unwrap(), saved[2]);
    {
        let db = rusqlite::Connection::open(&restored_db).unwrap();
        let integrity: String = db.query_row("PRAGMA integrity_check", [], |r| r.get(0)).unwrap();
        assert_eq!(integrity, "ok");
        let text: String = db.query_row("SELECT text FROM chunks WHERE source=?1",
            ["Synthetic pilot notes"], |r| r.get(0)).unwrap();
        assert_eq!(text, "Synthetic evidence only.");
    }
    let restored_source = rag::sources(&restored_db).unwrap().remove(0);
    assert_eq!(restored_source.name, source.name);
    assert_eq!(restored_source.chunks, source.chunks);
    assert_eq!(restored_source.revision, source.revision);
    assert_eq!(restored_source.model_digest, source.model_digest);
    for (name, bytes) in names.iter().zip(&saved) {
        assert_eq!(&std::fs::read(original.join(name)).unwrap(), bytes);
        assert_eq!(&std::fs::read(archive.join(name)).unwrap(), bytes);
    }
}

#[test]
fn source_inspection_is_read_only_bounded_and_revision_checked() {
    let db = test_db();
    assert!(rag::source_chunks(&db.0, "Missing", 1, 0).is_err());
    assert!(!db.0.exists());
    assert!(rag::sources(&db.0).unwrap().is_empty());
    {
        let conn = rusqlite::Connection::open(&db.0).unwrap();
        for i in 0..10 {
            conn.execute("INSERT INTO chunks VALUES (?1,?2,'local','synthetic ' || ?2,'[1,0]')", rusqlite::params!["Notes",i]).unwrap();
        }
        conn.execute("INSERT INTO chunks VALUES ('Other',0,'local','other secret','[1,0]')", []).unwrap();
    }
    let sources = rag::sources(&db.0).unwrap();
    let revision = sources.iter().find(|s| s.name=="Notes").unwrap().revision;
    let before = std::fs::read(&db.0).unwrap();
    let first = rag::source_chunks(&db.0,"Notes",revision,0).unwrap();
    let second = rag::source_chunks(&db.0,"Notes",revision,8).unwrap();
    assert_eq!((first.total,first.offset,first.chunks.len()),(10,0,8));
    assert_eq!((second.total,second.offset,second.chunks.len()),(10,8,2));
    assert_eq!(second.chunks[0].chunk,9);
    assert_eq!(second.chunks[0].text,"synthetic 8");
    assert!(first.chunks.iter().all(|c| c.text.starts_with("synthetic")));
    let serialized = serde_json::to_value(&first).unwrap();
    assert_eq!(serialized.as_object().unwrap().len(),5);
    assert_eq!(serialized["chunks"][0].as_object().unwrap().len(),2);
    for offset in [1,16,2048,usize::MAX] {
        assert!(rag::source_chunks(&db.0,"Notes",revision,offset).is_err());
    }
    assert!(rag::source_chunks(&db.0,"Other",revision,0).is_err());
    assert!(rag::source_chunks(&db.0,"Notes",revision+100,0).is_err());
    assert_eq!(before,std::fs::read(&db.0).unwrap());
    rag::delete(&db.0,"Notes",revision).unwrap();
    assert!(rag::source_chunks(&db.0,"Notes",revision,0).is_err());
}
#[test]
fn source_inspection_rejects_corrupt_oversize_or_noncontiguous_rows() {
    let db = test_db();
    rag::sources(&db.0).unwrap();
    for (name,ordinal,text) in [("Gap",1,"normal".to_owned()),("Oversize",0,"🦜".repeat(513)),("Null",0,"a\0b".to_owned()),("Empty",0," ".to_owned())] {
        let conn=rusqlite::Connection::open(&db.0).unwrap();
        conn.execute("INSERT INTO chunks VALUES (?1,?2,'local',?3,'[]')",rusqlite::params![name,ordinal,text]).unwrap();
    }
    for source in rag::sources(&db.0).unwrap(){
        assert!(rag::source_chunks(&db.0,&source.name,source.revision,0).is_err());
    }
}
