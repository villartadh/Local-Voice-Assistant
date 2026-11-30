// Explicit opt-in real-model acceptance, never part of ordinary offline tests.
use std::time::Instant;
use voice_core::{chat_stream, client, Config, Message};

#[tokio::test]
#[ignore = "requires isolated local Ollama with pinned model"]
async fn live_ollama_stream() {
    let mut cfg = Config::default();
    cfg.ollama_url = std::env::var("VOICE_UAT_OLLAMA_URL").expect("local URL");
    cfg.chat_model = "qwen3:1.7b".into();
    cfg.validate().expect("valid local config");
    let start = Instant::now();
    let mut first = None;
    let mut streamed = String::new();
    let answer = chat_stream(
        &client().unwrap(), &cfg,
        &[Message::text("user", "What is six times seven? Answer with only the number.")],
        &[], |token| {
            if !token.is_empty() && first.is_none() { first = Some(start.elapsed().as_millis()); }
            streamed.push_str(token);
        }
    ).await.expect("live Ollama completion");
    assert!(answer.tool_calls.is_empty());
    assert_eq!(streamed, answer.content);
    assert!(answer.content.split(|c: char| !c.is_ascii_digit()).any(|word| word == "42"),
        "expected correct arithmetic in synthetic prompt");
    println!("LIVE_OLLAMA_PASS first_token_ms={} complete_ms={}", first.expect("streamed token"), start.elapsed().as_millis());
}
