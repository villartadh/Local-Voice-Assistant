use anyhow::{bail, Context, Result};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use std::sync::{mpsc, Arc, Mutex};
use tokio::sync::oneshot;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

pub struct Capture {
    pub stop: mpsc::Sender<()>,
    pub result: oneshot::Receiver<Result<Vec<f32>>>,
}
pub fn record() -> Capture {
    let (stop, rx) = mpsc::channel();
    let (tx, result) = oneshot::channel();
    std::thread::spawn(move || {
        let _ = tx.send(capture(rx));
    });
    Capture { stop, result }
}
fn capture(stop: mpsc::Receiver<()>) -> Result<Vec<f32>> {
    let host = cpal::default_host();
    let device = host
        .default_input_device()
        .context("No microphone input device is available")?;
    let supported = device.default_input_config()?;
    let channels = supported.channels() as usize;
    let rate = supported.sample_rate().0 as usize;
    let config = supported.config();
    let pcm = Arc::new(Mutex::new(Vec::<f32>::new()));
    let error = Arc::new(Mutex::new(None::<String>));
    let max = rate * channels * 60;
    let error_ref = error.clone();
    let err = move |e: cpal::StreamError| {
        *error_ref.lock().unwrap() = Some(e.to_string());
    };
    let stream = match supported.sample_format() {
        cpal::SampleFormat::F32 => {
            let p = pcm.clone();
            device.build_input_stream(
                &config,
                move |data: &[f32], _| {
                    append(&p, data.iter().copied(), max);
                },
                err,
                None,
            )?
        }
        cpal::SampleFormat::I16 => {
            let p = pcm.clone();
            device.build_input_stream(
                &config,
                move |data: &[i16], _| {
                    append(&p, data.iter().map(|s| *s as f32 / 32768.0), max);
                },
                err,
                None,
            )?
        }
        cpal::SampleFormat::U16 => {
            let p = pcm.clone();
            device.build_input_stream(
                &config,
                move |data: &[u16], _| {
                    append(&p, data.iter().map(|s| *s as f32 / 32768.0 - 1.0), max);
                },
                err,
                None,
            )?
        }
        other => bail!("Unsupported microphone sample format: {:?}", other),
    };
    stream.play()?;
    let _ = stop.recv_timeout(std::time::Duration::from_secs(60));
    drop(stream);
    if let Some(e) = error.lock().unwrap().take() {
        bail!("Microphone failed: {e}");
    }
    let pcm = std::mem::take(&mut *pcm.lock().unwrap());
    let mono: Vec<f32> = pcm
        .chunks_exact(channels)
        .map(|s| s.iter().sum::<f32>() / channels as f32)
        .collect();
    let audio = resample(&mono, rate, 16000);
    if audio.len() < 2400 {
        bail!("Recording is too short; hold the shortcut while speaking");
    }
    let rms = (audio.iter().map(|x| x * x).sum::<f32>() / audio.len() as f32).sqrt();
    if rms < 0.0025 {
        bail!("No speech detected; check the selected microphone");
    }
    Ok(audio)
}
fn append(p: &Mutex<Vec<f32>>, data: impl Iterator<Item = f32>, max: usize) {
    if let Ok(mut p) = p.lock() {
        let remain = max.saturating_sub(p.len());
        p.extend(data.take(remain).map(|s| {
            if s.is_finite() {
                s.clamp(-1.0, 1.0)
            } else {
                0.0
            }
        }));
    }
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
pub fn transcribe(audio: Vec<f32>, model: &str, lang: &str) -> Result<String> {
    if model.is_empty() || !std::path::Path::new(model).is_file() {
        bail!("Select a downloaded Whisper GGML model in Settings");
    }
    let mut context = WhisperContextParameters::default();
    context.use_gpu(false);
    let ctx =
        WhisperContext::new_with_params(model, context).context("Could not load Whisper model")?;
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
    fn interpolation() {
        assert_eq!(
            resample(&[0., 1., 0.], 3, 6),
            vec![0., 0.5, 1., 0.5, 0., 0.]
        );
    }
}
