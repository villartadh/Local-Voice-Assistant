//! Experimental Windows candidate gate. It never opens a microphone or accepts commands.
use anyhow::{ensure, Result};

const MAX_SAMPLES: usize = 8 * 16_000;

fn pcm_wave(audio: &[f32]) -> Result<Vec<u8>> {
    ensure!(!audio.is_empty() && audio.len() <= MAX_SAMPLES, "Invalid wake audio length");
    ensure!(audio.iter().all(|v| v.is_finite()), "Invalid wake audio sample");
    let size = (audio.len() * 2) as u32;
    let mut wav = Vec::with_capacity(44 + size as usize);
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + size).to_le_bytes());
    wav.extend_from_slice(b"WAVEfmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&16_000u32.to_le_bytes());
    wav.extend_from_slice(&32_000u32.to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes());
    wav.extend_from_slice(&16u16.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&size.to_le_bytes());
    for sample in audio {
        wav.extend_from_slice(&((sample.clamp(-1.0, 32767.0 / 32768.0) * 32768.0).round() as i16).to_le_bytes());
    }
    Ok(wav)
}

#[cfg(windows)]
pub(crate) fn classify(audio: &[f32]) -> Result<bool> {
    use anyhow::{bail, Context};
    use std::{io::Write, os::windows::process::CommandExt, process::{Command, Stdio}, time::{Duration, Instant}};
    let wav = pcm_wave(audio)?;
    let root = std::env::var_os("SystemRoot").context("Windows system root unavailable")?;
    let exe = std::path::PathBuf::from(root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let mut child = Command::new(exe)
        .args(["-NoProfile", "-NonInteractive", "-Command", include_str!("wake_detector.ps1")])
        .creation_flags(0x08000000)
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().context("Cannot start offline wake recognizer")?;
    let mut input = child.stdin.take().expect("piped stdin");
    let writer = std::thread::spawn(move || input.write_all(&wav));
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = writer.join();
                bail!("Offline wake recognizer failed or timed out");
            }
        }
    }
    writer.join().map_err(|_| anyhow::anyhow!("Wake input writer failed"))??;
    let output = child.wait_with_output()?;
    ensure!(output.status.success(), "Offline wake recognizer failed");
    match std::str::from_utf8(&output.stdout)?.trim() {
        "CANDIDATE" => Ok(true),
        "REJECT" => Ok(false),
        _ => bail!("Unexpected wake recognizer output"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wave_is_bounded_and_preserves_pcm() {
        let wav = pcm_wave(&[-1.0, 0.0, 1.0]).unwrap();
        assert_eq!(&wav[..4], b"RIFF");
        assert_eq!(&wav[44..], &[0, 128, 0, 0, 255, 127]);
        assert_eq!(wav.len(), 50);
        assert!(pcm_wave(&[]).is_err());
        assert!(pcm_wave(&[f32::NAN]).is_err());
        assert!(pcm_wave(&vec![0.0; MAX_SAMPLES + 1]).is_err());
    }
}
