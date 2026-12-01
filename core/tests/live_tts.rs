// Explicit opt-in real server acceptance. Never use personal text or speakers.
use base64::Engine;
use std::time::Instant;
use voice_core::{client, speech, Config};

#[tokio::test]
#[ignore = "requires isolated real Kokoro service"]
async fn live_kokoro_audio() {
    exercise("kokoro", "af_heart").await;
}

#[tokio::test]
#[ignore = "requires isolated real Chatterbox service"]
async fn live_chatterbox_audio() {
    exercise("chatterbox", "default").await;
}

async fn exercise(provider: &str, voice: &str) {
    let mut cfg = Config::default();
    cfg.tts_provider = provider.into();
    cfg.tts_url = std::env::var("VOICE_UAT_TTS_URL").expect("local TTS URL");
    cfg.voice = voice.into();
    cfg.validate().expect("valid config");
    let http = client().unwrap();
    let mut timings = Vec::new();
    for iteration in 0..3 {
        let (generation_ms, duration_ms, rate) = measure(&http, &cfg).await;
        println!("LIVE_{}_PASS generation_ms={} duration_ms={} sample_rate={} iteration={}", provider.to_ascii_uppercase(), generation_ms, duration_ms, rate, iteration + 1);
        timings.push(generation_ms);
    }
    println!("LIVE_TTS_BENCH provider={} first_request_ms={} repeat_1_ms={} repeat_2_ms={}", provider, timings[0], timings[1], timings[2]);
}

async fn measure(http: &reqwest::Client, cfg: &Config) -> (u128, u64, u32) {
    let started = Instant::now();
    let encoded = speech(http, cfg, "The local voice assistant is ready.")
        .await.expect("real speech generation");
    let wav = base64::engine::general_purpose::STANDARD.decode(encoded).unwrap();
    // Production validates the RIFF envelope. Also assert PCM16, plausible
    // sample duration and meaningful non-zero energy rather than header-only success.
    let mut pos = 12;
    let mut rate = 0u32;
    let mut pcm = None;
    while pos + 8 <= wav.len() {
        let len = u32::from_le_bytes(wav[pos+4..pos+8].try_into().unwrap()) as usize;
        let start = pos + 8;
        let end = start + len;
        assert!(end <= wav.len());
        if &wav[pos..pos+4] == b"fmt " {
            assert!(len >= 16);
            assert_eq!(u16::from_le_bytes(wav[start..start+2].try_into().unwrap()), 1);
            assert_eq!(u16::from_le_bytes(wav[start+2..start+4].try_into().unwrap()), 1);
            rate = u32::from_le_bytes(wav[start+4..start+8].try_into().unwrap());
            assert_eq!(u16::from_le_bytes(wav[start+14..start+16].try_into().unwrap()), 16);
        }
        if &wav[pos..pos+4] == b"data" { pcm = Some(&wav[start..end]); }
        pos = end + len % 2;
    }
    let pcm = pcm.expect("audio data");
    assert!(rate >= 8000 && rate <= 48000 && pcm.len() % 2 == 0);
    let seconds = pcm.len() as f64 / (2.0 * rate as f64);
    assert!((0.5..=15.0).contains(&seconds));
    let energetic = pcm.chunks_exact(2).filter(|b| i16::from_le_bytes([b[0], b[1]]).unsigned_abs() > 100).count();
    assert!(energetic > rate as usize / 10, "silent or nearly silent speech");
    (started.elapsed().as_millis(), (seconds*1000.0) as u64, rate)
}
