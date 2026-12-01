use anyhow::{bail, Context, Result};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::Serialize;
use std::sync::{atomic::{AtomicBool, Ordering}, mpsc, Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::oneshot;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

#[derive(Debug)]
pub struct NoWakeSpeech;
impl std::fmt::Display for NoWakeSpeech {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "No sustained speech detected during wake listening")
    }
}
impl std::error::Error for NoWakeSpeech {}

const MAX_SECONDS: usize = 60;
static CAPTURE_BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Debug)]
pub enum Control {
    Finish,
    Cancel,
    Failed(String),
}

pub struct Capture {
    pub stop: mpsc::Sender<Control>,
    pub started: oneshot::Receiver<()>,
    pub result: oneshot::Receiver<Result<Vec<f32>>>,
}
struct CaptureSlot;
impl Drop for CaptureSlot {
    fn drop(&mut self) { CAPTURE_BUSY.store(false, Ordering::SeqCst); }
}
pub fn record(name: String, wake_seconds: Option<usize>) -> Result<Capture> {
    if CAPTURE_BUSY.swap(true, Ordering::SeqCst) {
        bail!("Previous microphone capture is still closing; try again shortly");
    }
    let slot = CaptureSlot;
    let (stop, rx) = mpsc::channel();
    let errors = stop.clone();
    let (ready, started) = oneshot::channel();
    let (tx, result) = oneshot::channel();
    std::thread::Builder::new().name("voice-capture".into()).spawn(move || {
        let outcome = capture(rx, errors, ready, &name, wake_seconds);
        drop(slot);
        let _ = tx.send(outcome);
    })?;
    Ok(Capture { stop, started, result })
}

#[derive(Serialize)]
pub struct InputDevice {
    pub name: String,
    pub ambiguous: bool,
}
#[derive(Serialize)]
pub struct InputDevices {
    pub default_name: Option<String>,
    pub devices: Vec<InputDevice>,
}
pub fn input_devices() -> Result<InputDevices> {
    let host = cpal::default_host();
    let default_name = host.default_input_device().and_then(|d| d.name().ok());
    let mut counts = std::collections::BTreeMap::<String, usize>::new();
    for device in host.input_devices()? {
        if let Ok(name) = device.name() {
            if !name.is_empty() { *counts.entry(name).or_default() += 1; }
        }
    }
    Ok(InputDevices { default_name, devices: counts.into_iter().map(|(name, count)| InputDevice { name, ambiguous: count != 1 }).collect() })
}
fn choose_device(name: &str) -> Result<cpal::Device> {
    let host = cpal::default_host();
    if name.is_empty() {
        return host.default_input_device().context("No default microphone is available; check Windows audio and microphone permissions");
    }
    let mut matches = host.input_devices()?.filter(|d| d.name().ok().as_deref() == Some(name));
    let device = matches.next().context("Selected microphone is disconnected or unavailable; choose a device in Settings")?;
    if matches.next().is_some() {
        bail!("Selected microphone name is ambiguous; choose Windows default or rename the devices in Windows");
    }
    Ok(device)
}
fn check_open_control(stop: &mpsc::Receiver<Control>) -> Result<()> {
    match stop.try_recv() {
        Err(mpsc::TryRecvError::Empty) => Ok(()),
        Ok(Control::Finish) => bail!("Released before the microphone was ready; hold the shortcut while speaking"),
        Ok(Control::Failed(error)) => bail!("Microphone failed: {error}"),
        Ok(Control::Cancel) | Err(mpsc::TryRecvError::Disconnected) => bail!("Recording cancelled"),
    }
}
fn capture(stop: mpsc::Receiver<Control>, errors: mpsc::Sender<Control>, ready: oneshot::Sender<()>, name: &str, wake_seconds: Option<usize>) -> Result<Vec<f32>> {
    check_open_control(&stop)?;
    let device = choose_device(name)?;
    let supported = device.default_input_config().context("Could not read microphone format")?;
    let channels = supported.channels() as usize;
    let rate = supported.sample_rate().0 as usize;
    if !(1..=64).contains(&channels) || !(8_000..=384_000).contains(&rate) {
        bail!("Unsupported microphone channel count or sample rate");
    }
    let config = supported.config();
    // Downmix in the callback so memory stays bounded even with multi-channel input.
    let pcm = Arc::new(Mutex::new(Vec::<f32>::with_capacity(rate * 2)));
    let seconds = wake_seconds.unwrap_or(MAX_SECONDS).clamp(1, MAX_SECONDS);
    let max = rate * seconds;
    let err = move |e: cpal::StreamError| {
        let _ = errors.send(Control::Failed(e.to_string()));
    };
    macro_rules! input {
        ($sample:ty, $convert:expr) => {{
            let p = pcm.clone();
            device.build_input_stream(&config, move |data: &[$sample], _| {
                append_frames(&p, data, channels, max, $convert);
            }, err, None)?
        }};
    }
    let stream = match supported.sample_format() {
        cpal::SampleFormat::F32 => input!(f32, |s| s),
        cpal::SampleFormat::F64 => input!(f64, |s| s as f32),
        cpal::SampleFormat::I16 => input!(i16, |s| s as f32 / 32768.0),
        cpal::SampleFormat::U16 => input!(u16, |s| s as f32 / 32768.0 - 1.0),
        cpal::SampleFormat::I32 => input!(i32, |s| s as f32 / 2147483648.0),
        cpal::SampleFormat::U32 => input!(u32, |s| s as f32 / 2147483648.0 - 1.0),
        other => bail!("Unsupported microphone sample format: {:?}", other),
    };
    check_open_control(&stop)?;
    stream.play().context("Could not start microphone; check device and permissions")?;
    let _ = ready.send(());
    let mut endpoint = WakeEndpoint::default();
    let control = if wake_seconds.is_some() {
        wait_for_wake_endpoint(&stop, &pcm, rate, Duration::from_secs(seconds as u64), &mut endpoint)
    } else {
        stop.recv_timeout(Duration::from_secs(seconds as u64))
    };
    drop(stream);
    // Only explicitly armed one-shot capture may finish on timeout.
    check_end_control(control, wake_seconds.is_some())?;
    // A stream error or cancellation racing the release must not send partial audio.
    while let Ok(control) = stop.try_recv() {
        match control {
            Control::Finish => {},
            Control::Cancel => bail!("Recording cancelled"),
            Control::Failed(e) => bail!("Microphone failed: {e}"),
        }
    }
    let mono = std::mem::take(&mut *pcm.lock().unwrap());
    if wake_seconds.is_some() {
        endpoint.observe(&mono, rate);
        finish_audio(endpoint.candidate(&mono, rate)?, rate)
    } else {
        finish_audio(&mono, rate)
    }
}
// A cheap energy endpoint, not a wake-word classifier. Only used after the
// user arms a bounded session. Require sustained activity and trailing silence.
#[derive(Default)]
struct WakeEndpoint {
    examined: usize,
    active_windows: usize,
    quiet_windows: usize,
    onset: Option<usize>,
}
impl WakeEndpoint {
    fn observe(&mut self, pcm: &[f32], rate: usize) -> bool {
        let window = rate / 10;
        if window == 0 { return false; }
        while self.examined + window <= pcm.len() {
            let samples = &pcm[self.examined..self.examined + window];
            self.examined += window;
            let energy = samples.iter().map(|v| v * v).sum::<f32>() / window as f32;
            if energy >= 0.008_f32.powi(2) {
                self.active_windows += 1;
                if self.active_windows == 3 {
                    self.onset = Some(self.examined.saturating_sub(window * 3));
                }
                self.quiet_windows = 0;
            } else if self.active_windows >= 3 {
                self.quiet_windows += 1;
            } else {
                self.active_windows = 0;
            }
        }
        self.active_windows >= 3 && (self.quiet_windows >= 15 ||
            self.onset.is_some_and(|start| self.examined.saturating_sub(start) >= rate * 7))
    }
    fn candidate<'a>(&self, pcm: &'a [f32], rate: usize) -> Result<&'a [f32]> {
        let onset = self.onset.ok_or(NoWakeSpeech)?;
        // Keep up to 300 ms before onset, and never give Whisper more than 8 s.
        let start = onset.saturating_sub(rate * 3 / 10);
        let end = pcm.len().min(start.saturating_add(rate * 8));
        Ok(&pcm[start..end])
    }
}
fn wait_for_wake_endpoint(
    stop: &mpsc::Receiver<Control>, pcm: &Mutex<Vec<f32>>, rate: usize, limit: Duration, endpoint: &mut WakeEndpoint,
) -> std::result::Result<Control, mpsc::RecvTimeoutError> {
    let deadline = Instant::now() + limit;
    loop {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() { return Err(mpsc::RecvTimeoutError::Timeout); }
        match stop.recv_timeout(left.min(Duration::from_millis(100))) {
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if endpoint.observe(&pcm.lock().unwrap(), rate) {
                    return Ok(Control::Finish);
                }
            }
            result => return result,
        }
    }
}
fn check_end_control(control: std::result::Result<Control, mpsc::RecvTimeoutError>, timed: bool) -> Result<()> {
    match control {
        Ok(Control::Finish) => Ok(()),
        Ok(Control::Failed(e)) => bail!("Microphone failed: {e}"),
        Ok(Control::Cancel) | Err(mpsc::RecvTimeoutError::Disconnected) => bail!("Recording cancelled"),
        Err(mpsc::RecvTimeoutError::Timeout) if timed => Ok(()),
        Err(mpsc::RecvTimeoutError::Timeout) => bail!("Recording reached the 60-second limit and was discarded; release and try again"),
    }
}
fn append_frames<T: Copy>(p: &Mutex<Vec<f32>>, data: &[T], channels: usize, max: usize, convert: impl Fn(T) -> f32) {
    if channels == 0 { return; }
    if let Ok(mut p) = p.lock() {
        let remain = max.saturating_sub(p.len());
        p.extend(data.chunks_exact(channels).take(remain).map(|frame| {
            frame.iter().map(|s| {
                let value = convert(*s);
                if value.is_finite() { value.clamp(-1.0, 1.0) } else { 0.0 }
            }).sum::<f32>() / channels as f32
        }));
    }
}
fn finish_audio(mono: &[f32], rate: usize) -> Result<Vec<f32>> {
    let audio = resample(mono, rate, 16000);
    if audio.len() < 2400 {
        bail!("Recording is too short; hold the shortcut while speaking");
    }
    let rms = (audio.iter().map(|x| x * x).sum::<f32>() / audio.len() as f32).sqrt();
    if rms < 0.0025 {
        bail!("No speech detected; check the selected microphone");
    }
    Ok(audio)
}
fn resample(x: &[f32], from: usize, to: usize) -> Vec<f32> {
    if from == to {
        return x.to_vec();
    }
    if x.is_empty() || from == 0 || to == 0 {
        return vec![];
    }
    let length = x.len() * to / from;
    (0..length)
        .map(|i| {
            let pos = i as f64 * from as f64 / to as f64;
            let j = pos.floor() as usize;
            let frac = (pos - j as f64) as f32;
            let a = x[j.min(x.len() - 1)];
            let b = x[(j + 1).min(x.len() - 1)];
            a + (b - a) * frac
        })
        .collect()
}
const WHISPER_IDLE: Duration = Duration::from_secs(60);

#[derive(PartialEq, Eq)]
struct ModelIdentity {
    path: std::path::PathBuf,
    length: u64,
    modified: std::time::SystemTime,
}
impl ModelIdentity {
    fn read(model: &str) -> Result<Self> {
        if model.is_empty() { bail!("Select a downloaded Whisper GGML model in Settings"); }
        let path = std::fs::canonicalize(model).context("Whisper model is unavailable")?;
        let info = std::fs::metadata(&path)?;
        if !info.is_file() { bail!("Select a downloaded Whisper GGML model in Settings"); }
        Ok(Self { path, length: info.len(), modified: info.modified()? })
    }
}
struct CachedWhisper {
    identity: ModelIdentity,
    context: WhisperContext,
    last_used: Instant,
}
#[derive(Default)]
pub struct WhisperCache {
    entry: Option<CachedWhisper>,
    #[cfg(test)]
    loads: usize,
}
impl WhisperCache {
    pub fn evict_idle(&mut self) {
        if self.entry.as_ref().is_some_and(|entry| entry.last_used.elapsed() >= WHISPER_IDLE) {
            self.entry = None;
        }
    }
    pub fn transcribe(&mut self, audio: Vec<f32>, model: &str, lang: &str) -> Result<String> {
        self.evict_idle();
        let identity = match ModelIdentity::read(model) {
            Ok(identity) => identity,
            Err(error) => { self.entry = None; return Err(error); }
        };
        if !self.entry.as_ref().is_some_and(|entry| entry.identity == identity) {
            self.entry = None;
            let mut params = WhisperContextParameters::default();
            params.use_gpu(false);
            let context = WhisperContext::new_with_params(model, params).context("Could not load Whisper model")?;
            self.entry = Some(CachedWhisper { identity, context, last_used: Instant::now() });
            #[cfg(test)]
            { self.loads += 1; }
        }
        let entry = self.entry.as_mut().expect("model context loaded");
        // A fresh inference state for every turn: no prior transcript or audio is reused.
        let result = transcribe_context(audio, &entry.context, lang);
        entry.last_used = Instant::now();
        if result.is_err() { self.entry = None; }
        result
    }
}
pub fn schedule_whisper_eviction(cache: Arc<Mutex<WhisperCache>>) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(WHISPER_IDLE).await;
        // Never block the runtime or evict an in-use context.
        if let Ok(mut cache) = cache.try_lock() { cache.evict_idle(); }
    });
}
#[cfg(test)]
pub fn transcribe(audio: Vec<f32>, model: &str, lang: &str) -> Result<String> {
    WhisperCache::default().transcribe(audio, model, lang)
}
fn transcribe_context(audio: Vec<f32>, ctx: &WhisperContext, lang: &str) -> Result<String> {
    let mut state = ctx.create_state()?;
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_n_threads(
        std::thread::available_parallelism()
            .map(|n| n.get().min(6) as i32)
            .unwrap_or(4),
    );
    params.set_translate(false);
    params.set_language(if lang == "auto" { None } else { Some(lang) });
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    params.set_print_special(false);
    state.full(params, &audio)?;
    let segments = state.full_n_segments()?;
    let mut text = String::new();
    for i in 0..segments {
        text.push_str(&state.full_get_segment_text(i)?);
    }
    let text = text.trim().to_owned();
    if text.is_empty() {
        bail!("No intelligible speech detected");
    }
    Ok(text)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn frames_are_downmixed_sanitized_and_bounded() {
        let pcm = Mutex::new(vec![]);
        append_frames(&pcm, &[1.0_f32, -1.0, f32::NAN, 4.0, 0.5, 0.5], 2, 2, |s| s);
        assert_eq!(*pcm.lock().unwrap(), vec![0.0, 0.5]);
    }
    #[test]
    fn short_and_silent_audio_are_rejected() {
        assert!(finish_audio(&[0.5; 2000], 16000).is_err());
        assert!(finish_audio(&[0.0; 4000], 16000).is_err());
        assert_eq!(finish_audio(&[0.1; 4800], 16000).unwrap().len(), 4800);
    }
    #[test]
    fn early_release_or_cancel_disallows_opening_the_stream() {
        let (tx, rx) = mpsc::channel();
        assert!(check_open_control(&rx).is_ok());
        tx.send(Control::Finish).unwrap();
        assert!(check_open_control(&rx).is_err());
        tx.send(Control::Cancel).unwrap();
        assert!(check_open_control(&rx).is_err());
    }
    #[test]
    fn timeout_cancel_disconnect_and_stream_error_fail_closed() {
        assert!(check_end_control(Ok(Control::Finish), false).is_ok());
        assert!(check_end_control(Ok(Control::Cancel), false).is_err());
        assert!(check_end_control(Ok(Control::Failed("unplugged".into())), false).is_err());
        assert!(check_end_control(Err(mpsc::RecvTimeoutError::Timeout), false).is_err());
        assert!(check_end_control(Err(mpsc::RecvTimeoutError::Disconnected), false).is_err());
    }
    #[test]
    fn only_armed_capture_can_finish_on_timeout() {
        assert!(check_end_control(Err(mpsc::RecvTimeoutError::Timeout), true).is_ok());
        assert!(check_end_control(Ok(Control::Cancel), true).is_err());
        assert!(check_end_control(Ok(Control::Failed("unplugged".into())), true).is_err());
        assert!(check_end_control(Err(mpsc::RecvTimeoutError::Disconnected), true).is_err());
    }
    #[test]
    fn endpoint_requires_activity_then_silence_and_consumes_windows_once() {
        let mut endpoint = WakeEndpoint::default();
        let mut pcm = vec![0.0; 16000 * 2];
        assert!(!endpoint.observe(&pcm, 16000));
        pcm.extend(vec![0.05; 1600 * 3]);
        pcm.extend(vec![0.0; 1600 * 14]);
        assert!(!endpoint.observe(&pcm, 16000));
        assert!(!endpoint.observe(&pcm, 16000));
        pcm.extend(vec![0.05; 1600]);
        pcm.extend(vec![0.0; 1600 * 15]);
        assert!(endpoint.observe(&pcm, 16000));
    }
    #[test]
    fn endpoint_rejects_short_noise_and_caps_continuous_audio() {
        let mut endpoint = WakeEndpoint::default();
        let mut pcm = vec![0.05; 1600 * 2];
        pcm.extend(vec![0.0; 16000 * 2]);
        assert!(!endpoint.observe(&pcm, 16000));
        let mut endpoint = WakeEndpoint::default();
        assert!(endpoint.observe(&vec![0.05; 16000 * 8], 16000));
        let mut endpoint = WakeEndpoint::default();
        let mut intermittent = Vec::new();
        for _ in 0..4 {
            intermittent.extend(vec![0.05; 1600]);
            intermittent.extend(vec![0.0; 1600]);
        }
        intermittent.extend(vec![0.0; 16000 * 2]);
        assert!(!endpoint.observe(&intermittent, 16000));
    }
    #[test]
    fn late_wake_candidate_omits_idle_audio_and_stays_bounded() {
        let mut endpoint = WakeEndpoint::default();
        let mut pcm = vec![0.0; 16000 * 20];
        assert!(!endpoint.observe(&pcm, 16000));
        assert!(endpoint.candidate(&pcm, 16000).is_err());
        pcm.extend(vec![0.05; 16000 * 8]);
        assert!(endpoint.observe(&pcm, 16000));
        let candidate = endpoint.candidate(&pcm, 16000).unwrap();
        assert_eq!(candidate.len(), 16000 * 8);
        assert_eq!(candidate[0], 0.0);
        assert_eq!(candidate[16000 * 3 / 10], 0.05);
    }
    // Live model exercise, explicitly invoked by the disposable Windows CI runner.
    // Synthetic speech avoids private recordings and does not claim microphone UAT.
    #[test]
    #[ignore = "requires pinned Whisper model and synthetic PCM fixture"]
    fn live_whisper_synthetic_speech() {
        let model = std::env::var("VOICE_UAT_WHISPER_MODEL").expect("model path");
        let fixture = std::env::var("VOICE_UAT_PCM").expect("PCM path");
        let bytes = std::fs::read(fixture).expect("synthetic PCM");
        assert!(bytes.len() >= 16000 && bytes.len() <= 320000 && bytes.len() % 2 == 0);
        let pcm: Vec<f32> = bytes.chunks_exact(2)
            .map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0)
            .collect();
        let pcm = finish_audio(&pcm, 16000).expect("valid synthetic speech");
        let started = std::time::Instant::now();
        let mut cache = WhisperCache::default();
        let result = cache.transcribe(pcm.clone(), &model, "en").expect("native Whisper inference");
        let cold_ms = started.elapsed().as_millis();
        assert_eq!(cache.loads, 1);
        let warm_started = Instant::now();
        let repeat = cache.transcribe(pcm.clone(), &model, "en").expect("warm Whisper inference");
        let warm_ms = warm_started.elapsed().as_millis();
        assert_eq!(result, repeat, "fresh inference states must produce the same synthetic transcript");
        assert_eq!(cache.loads, 1, "same model should not reload");
        cache.entry.as_mut().unwrap().last_used = Instant::now() - WHISPER_IDLE;
        cache.evict_idle();
        assert!(cache.entry.is_none());
        assert_eq!(cache.transcribe(pcm.clone(), &model, "en").unwrap(), result);
        assert_eq!(cache.loads, 2, "expired model must reload");
        assert!(cache.transcribe(pcm, "", "en").is_err());
        assert!(cache.entry.is_none(), "invalid model must discard the old context");
        println!("WHISPER_CACHE_PASS cold_ms={cold_ms} warm_ms={warm_ms}");
        let normalized = result.to_ascii_lowercase();
        assert!(normalized.contains("voice") && normalized.contains("assistant"),
            "synthetic speech did not contain expected keywords: {result}");
        assert!(voice_core::wake_command(&result).is_none(), "ordinary speech must not arm a command");
        println!("LIVE_WHISPER_PASS elapsed_ms={}", started.elapsed().as_millis());
    }
    #[test]
    #[ignore = "requires pinned Whisper and synthetic WAV"]
    fn live_whisper_verify_wake_only() {
        let model = std::env::var("VOICE_UAT_WHISPER_MODEL").unwrap();
        let wav = std::fs::read(std::env::var("VOICE_UAT_WAKE_WAV").unwrap()).unwrap();
        assert!(wav.len() >= 44 && wav.len() <= 300_000);
        assert_eq!(&wav[..4], b"RIFF");
        assert_eq!(&wav[8..12], b"WAVE");
        let mut offset = 12;
        let mut format_ok = false;
        let mut pcm = None;
        while offset + 8 <= wav.len() {
            let id = &wav[offset..offset+4];
            let len = u32::from_le_bytes(wav[offset+4..offset+8].try_into().unwrap()) as usize;
            let start = offset + 8;
            assert!(len <= wav.len() - start);
            let data = &wav[start..start+len];
            if id == b"fmt " && len >= 16 {
                format_ok = data[..8] == [1,0,1,0,128,62,0,0] && data[14..16] == [16,0];
            }
            if id == b"data" { pcm = Some(data); }
            offset = start + len + len % 2;
        }
        assert!(format_ok);
        let bytes = pcm.unwrap();
        assert!(bytes.len() % 2 == 0);
        let audio: Vec<f32> = bytes.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0).collect();
        #[cfg(windows)]
        let candidate = crate::wake_detector::classify(&audio).unwrap();
        #[cfg(not(windows))]
        let candidate = true;
        println!("{}", if candidate { "NATIVE_WAKE_YES" } else { "NATIVE_WAKE_NO" });
        let accepted = candidate && voice_core::is_wake_phrase(&transcribe(audio, &model, "en").unwrap());
        println!("{}", if accepted { "WAKE_VERIFY_YES" } else { "WAKE_VERIFY_NO" });
    }
    #[test]
    #[ignore = "requires pinned Whisper and synthetic wake PCM"]
    fn live_whisper_wake_phrase() {
        let model = std::env::var("VOICE_UAT_WHISPER_MODEL").unwrap();
        let bytes = std::fs::read(std::env::var("VOICE_UAT_PCM").unwrap()).unwrap();
        assert!(bytes.len() >= 16000 && bytes.len() <= 256000 && bytes.len() % 2 == 0);
        let pcm: Vec<f32> = bytes.chunks_exact(2).map(|b|
            i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0).collect();
        let transcript = transcribe(finish_audio(&pcm, 16000).unwrap(), &model, "en").unwrap();
        let command = voice_core::wake_command(&transcript).expect("synthetic wake phrase not recognized");
        assert!(command.to_ascii_lowercase().contains("time"), "expected time question");
        println!("LIVE_WAKE_PHRASE_PASS");
    }
    #[tokio::test]
    #[ignore = "requires pinned Whisper, Ollama, Chatterbox and synthetic speech"]
    async fn live_voice_pipeline() {
        use base64::Engine;
        let model = std::env::var("VOICE_UAT_WHISPER_MODEL").expect("Whisper model path");
        let bytes = std::fs::read(std::env::var("VOICE_UAT_PCM").expect("PCM path")).unwrap();
        assert!(bytes.len() >= 16000 && bytes.len() <= 320000 && bytes.len() % 2 == 0);
        let pcm: Vec<f32> = bytes.chunks_exact(2).map(|b|
            i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0).collect();
        let started = std::time::Instant::now();
        let transcript = transcribe(finish_audio(&pcm, 16000).unwrap(), &model, "en").unwrap();
        let normalized = transcript.to_ascii_lowercase();
        assert!((normalized.contains("six") || normalized.contains('6')) &&
                (normalized.contains("seven") || normalized.contains('7')), "synthetic question not recognized");
        let stt_ms = started.elapsed().as_millis();
        let mut cfg = voice_core::Config::default();
        cfg.ollama_url = std::env::var("VOICE_UAT_OLLAMA_URL").unwrap();
        cfg.tts_url = std::env::var("VOICE_UAT_TTS_URL").unwrap();
        cfg.chat_model = "qwen3:1.7b".into();
        cfg.validate().unwrap();
        let http = voice_core::client().unwrap();
        let mut collected = String::new();
        let llm_start = std::time::Instant::now();
        let answer = voice_core::chat_stream(&http, &cfg,
            &[voice_core::Message::text("user", transcript)], &[],
            |token| collected.push_str(token)).await.unwrap();
        let llm_ms = llm_start.elapsed().as_millis();
        assert_eq!(collected, answer.content);
        assert!(answer.tool_calls.is_empty());
        assert!(matches!(answer.content.trim(), "42" | "42."), "expected synthetic arithmetic answer");
        let tts_start = std::time::Instant::now();
        let encoded = voice_core::speech(&http, &cfg, answer.content.trim()).await.unwrap();
        let wav = base64::engine::general_purpose::STANDARD.decode(encoded).unwrap();
        // The production adapter has already checked RIFF bounds.
        let mut pos = 12;
        let mut audible = false;
        while pos + 8 <= wav.len() {
            let len = u32::from_le_bytes(wav[pos+4..pos+8].try_into().unwrap()) as usize;
            let start = pos+8;
            let end = start+len;
            if &wav[pos..pos+4] == b"data" {
                audible = wav[start..end].chunks_exact(2).filter(|b|
                    i16::from_le_bytes([b[0],b[1]]).unsigned_abs() > 100).count() > 1000;
            }
            pos = end + len % 2;
        }
        assert!(audible, "speech output is silent");
        println!("LIVE_PIPELINE_PASS stt_ms={} llm_ms={} tts_ms={} total_ms={}",
            stt_ms, llm_ms, tts_start.elapsed().as_millis(), started.elapsed().as_millis());
    }
    #[test]
    fn interpolation() {
        assert_eq!(
            resample(&[0., 1., 0.], 3, 6),
            vec![0., 0.5, 1., 0.5, 0., 0.]
        );
    }
}
