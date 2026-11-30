// Explicit opt-in: real local embedding model and isolated disposable database.
use std::{path::PathBuf, time::Instant};
use voice_core::{client, rag, Config};

#[tokio::test]
#[ignore = "requires isolated Ollama with pinned embedding model"]
async fn live_knowledge_lifecycle() {
    let mut cfg = Config::default();
    cfg.ollama_url = std::env::var("VOICE_UAT_OLLAMA_URL").expect("local URL");
    cfg.embedding_model = "nomic-embed-text:latest".into();
    cfg.validate().unwrap();
    let db = PathBuf::from(std::env::var("VOICE_UAT_RAG_DB").expect("disposable DB path"));
    assert!(!db.exists(), "acceptance requires fresh database");
    let http = client().unwrap();
    let start = Instant::now();
    let paper = "The synthetic acceptance catalog lists the cobalt blue A4 paper at 137 pesos per pack.";
    let sky = "Jupiter is a gas giant with a large storm and many orbiting moons.";
    assert_eq!(rag::ingest(&db, &http, &cfg, "catalog", paper, None).await.unwrap(), 1);
    assert_eq!(rag::ingest(&db, &http, &cfg, "astronomy", sky, None).await.unwrap(), 1);
    let sources = rag::sources(&db).unwrap();
    assert_eq!(sources.len(), 2);
    let original = sources.iter().find(|s| s.name == "catalog").unwrap();
    assert_eq!(original.dimensions, 768);
    assert!(original.model_digest.ends_with("0a109f422b47e3a30ba2b10eca18548e944e8a23073ee3f3e947efcf3c45e59f"));
    let query = "What is the price per pack of cobalt blue A4 paper?";
    let found = rag::search(&db, &http, &cfg, query).await.unwrap();
    assert_eq!(found.skipped_sources, 0);
    assert_eq!(found.invalid_chunks, 0);
    let hit = found.hits.first().expect("relevant knowledge hit");
    assert_eq!(hit.source, "catalog");
    assert_eq!(hit.text, paper);
    assert!(rag::ingest(&db, &http, &cfg, "catalog", "stale replacement", None).await.is_err());
    assert_eq!(rag::reindex(&db, &http, &cfg, "catalog", original.revision).await.unwrap(), 1);
    let updated = rag::sources(&db).unwrap();
    let catalog = updated.iter().find(|s| s.name == "catalog").unwrap();
    assert_ne!(catalog.revision, original.revision);
    assert!(rag::delete(&db, "catalog", original.revision).is_err());
    assert_eq!(rag::delete(&db, "catalog", catalog.revision).unwrap(), 1);
    let remaining = rag::search(&db, &http, &cfg, query).await.unwrap();
    assert!(remaining.hits.iter().all(|h| h.source != "catalog"));
    let astronomy = updated.iter().find(|s| s.name == "astronomy").unwrap();
    assert_eq!(rag::delete(&db, "astronomy", astronomy.revision).unwrap(), 1);
    assert!(rag::sources(&db).unwrap().is_empty());
    assert!(rag::search(&db, &http, &cfg, query).await.unwrap().hits.is_empty());
    println!("LIVE_RAG_PASS dimensions={} top_score={:.4} lifecycle_ms={}", original.dimensions, hit.score, start.elapsed().as_millis());
}
