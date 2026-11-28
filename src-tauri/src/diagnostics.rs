//! Private-by-construction diagnostic records: no text or payload fields.
use anyhow::{bail, Result};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{collections::VecDeque, fs::{self, OpenOptions}, io::Write, path::{Path, PathBuf}, time::Instant};
use voice_core::recovery::{FileState, RecoveryStatus};

const LIMIT: usize = 256;
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    SessionStarted, ConfigMissing, ConfigLoaded, ConfigInvalid, ConfigSaved, ConfigRecovered,
    HotkeysReady, HotkeyUnavailable, TurnReset, CaptureStarting, Listening, Processing,
    Thinking, TurnComplete, TurnError, TurnWarning, ToolStarted, ToolCompleted,
    ToolNotCompleted, ApprovalRequested, ApprovalClosed, ServiceCheck, JournalCleared,
}
#[derive(Clone, Serialize)]
pub struct Entry { pub sequence: u64, pub elapsed_ms: u64, pub turn: u64, pub code: Code }
#[derive(Clone, Serialize)]
pub struct Probe {
    pub whisper_file_present: bool,
    pub ollama_api: bool,
    pub chat_tag: Option<bool>,
    pub embedding_tag: Option<bool>,
    pub vision_tag: Option<bool>,
    pub tts_health: Option<bool>,
}
#[derive(Clone, Serialize)]
pub struct Report {
    pub schema: u8,
    pub version: &'static str,
    pub platform: &'static str,
    pub manual_uat: &'static str,
    pub config: RecoveryStatus,
    pub talk_registered: bool,
    pub dismiss_registered: bool,
    pub restart_required: bool,
    pub saved_probe: Option<Probe>,
    pub elapsed_ms: u64,
    pub discarded_events: u64,
    pub events: Vec<Entry>,
    pub latency_samples: Vec<crate::performance::Sample>,
}
pub struct Journal {
    start: Instant,
    sequence: u64,
    discarded: u64,
    entries: VecDeque<Entry>,
    pub probe: Option<Probe>,
    pub latency: crate::performance::Latency,
}
impl Journal {
    pub fn new(config: FileState) -> Self {
        let mut journal = Self { start: Instant::now(), sequence: 0, discarded: 0, entries: VecDeque::new(), probe: None, latency: Default::default() };
        journal.record(0, Code::SessionStarted);
        journal.record(0, match config { FileState::Missing => Code::ConfigMissing, FileState::Valid => Code::ConfigLoaded, _ => Code::ConfigInvalid });
        journal
    }
    fn elapsed(&self) -> u64 { self.start.elapsed().as_millis().min(u64::MAX as u128) as u64 }
    pub fn record(&mut self, turn: u64, code: Code) {
        if self.entries.len() == LIMIT {
            self.entries.pop_front();
            self.discarded += 1;
        }
        self.sequence += 1;
        let elapsed_ms = self.elapsed();
        self.entries.push_back(Entry { sequence: self.sequence, elapsed_ms, turn, code });
    }
    pub fn clear(&mut self) {
        self.entries.clear();
        self.discarded = 0;
        self.probe = None;
        self.latency = Default::default();
        self.record(0, Code::JournalCleared);
    }
    pub fn report(&self, config: RecoveryStatus, talk_registered: bool, dismiss_registered: bool, restart_required: bool) -> Report {
        Report {
            schema: 1, version: env!("CARGO_PKG_VERSION"), platform: std::env::consts::OS,
            manual_uat: "PENDING", config, talk_registered, dismiss_registered, restart_required,
            saved_probe: self.probe.clone(), elapsed_ms: self.elapsed(),
            discarded_events: self.discarded, events: self.entries.iter().cloned().collect(), latency_samples: self.latency.samples(),
        }
    }
}
// Inspect only known structural markers. Untrusted or sensitive values
// (tokens, audio, user text, source refs, URLs, error details) are ignored.
pub fn event_code(kind: &str, data: &serde_json::Value) -> Option<Code> {
    Some(match kind {
        "reset" => Code::TurnReset,
        "state" => match data.as_str()? {
            "starting" => Code::CaptureStarting,
            "listening" => Code::Listening,
            "processing" => Code::Processing,
            "thinking" => Code::Thinking,
            _ => return None,
        },
        "done" => Code::TurnComplete,
        "error" => Code::TurnError,
        "warning" => Code::TurnWarning,
        "tool" => Code::ToolStarted,
        "tool_result" => match data.get("status")?.as_str()? {
            "completed" => Code::ToolCompleted,
            "not_completed" => Code::ToolNotCompleted,
            _ => return None,
        },
        "approval" => Code::ApprovalRequested,
        "approval_closed" => Code::ApprovalClosed,
        _ => return None,
    })
}

// A narrow ZIP writer: two fixed, small, uncompressed ASCII-named entries.
// No traversal, library dependency on a new network package, or file scanning.
// SHA-256 covers the exact JSON bytes inside the archive; not a signature.
fn put16(out: &mut Vec<u8>, n: u16) { out.extend(n.to_le_bytes()); }
fn put32(out: &mut Vec<u8>, n: u32) { out.extend(n.to_le_bytes()); }
fn archive(report: &Report) -> Result<Vec<u8>> {
    let bytes = serde_json::to_vec_pretty(report)?;
    if bytes.len() > 128 * 1024 { bail!("Diagnostic report exceeds size limit"); }
    let checksum = format!("{:x}  report.json\n", Sha256::digest(&bytes)).into_bytes();
    let files: [(&[u8], &[u8]); 2] = [(b"report.json", &bytes), (b"report.sha256", &checksum)];
    let mut out = Vec::new();
    let mut central = Vec::new();
    for (name, data) in files {
        let offset = out.len() as u32;
        let crc = crc32fast::hash(data);
        let size = data.len() as u32;
        put32(&mut out, 0x04034b50); put16(&mut out, 20);
        // flags/method/time zero, DOS date 2000-01-01 (avoid epoch-boundary conversions)
        put16(&mut out, 0); put16(&mut out, 0); put16(&mut out, 0); put16(&mut out, 0x2821);
        put32(&mut out, crc); put32(&mut out, size); put32(&mut out, size);
        put16(&mut out, name.len() as u16); put16(&mut out, 0);
        out.extend(name); out.extend(data);
        put32(&mut central, 0x02014b50); put16(&mut central, 20); put16(&mut central, 20);
        put16(&mut central, 0); put16(&mut central, 0); put16(&mut central, 0); put16(&mut central, 0x2821);
        put32(&mut central, crc); put32(&mut central, size); put32(&mut central, size);
        put16(&mut central, name.len() as u16); put16(&mut central, 0); put16(&mut central, 0);
        put16(&mut central, 0); put16(&mut central, 0); put32(&mut central, 0); put32(&mut central, offset);
        central.extend(name);
    }
    let start = out.len() as u32;
    let size = central.len() as u32;
    out.extend(central);
    put32(&mut out, 0x06054b50); put16(&mut out, 0); put16(&mut out, 0);
    put16(&mut out, 2); put16(&mut out, 2); put32(&mut out, size); put32(&mut out, start); put16(&mut out, 0);
    Ok(out)
}
pub fn export(directory: &Path, report: &Report) -> Result<PathBuf> {
    let bytes = archive(report)?;
    fs::create_dir_all(directory)?;
    let stamp = chrono::Utc::now().format("%Y%m%dT%H%M%S%.3fZ").to_string();
    for n in 0..100 {
        let path = directory.join(format!("voice-support-{stamp}-{n}.zip"));
        match OpenOptions::new().create_new(true).write(true).open(&path) {
            Ok(mut file) => {
                let result = file.write_all(&bytes).and_then(|_| file.sync_all());
                drop(file);
                if let Err(e) = result { let _ = fs::remove_file(&path); return Err(e.into()); }
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.into()),
        }
    }
    bail!("Could not reserve an unused support archive name")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn report(journal: &Journal) -> Report {
        journal.report(RecoveryStatus { current: FileState::Invalid, backup: FileState::Valid }, true, false, true)
    }
    #[test]
    fn journal_is_bounded_and_never_serializes_payloads() {
        let mut journal = Journal::new(FileState::Invalid);
        let secret = "SECRET-TRANSCRIPT-CLIPBOARD-CUSTOM-DEVICE";
        for kind in ["user", "token", "audio", "knowledge_refs", "error", "tool", "approval"] {
            if let Some(code) = event_code(kind, &json!(secret)) { journal.record(1, code); }
        }
        let actual = serde_json::to_string(&report(&journal)).unwrap();
        assert!(!actual.contains(secret));
        assert!(actual.contains("turn_error"));
        for _ in 0..300 { journal.record(2, Code::TurnComplete); }
        let r = report(&journal);
        assert_eq!(r.events.len(), LIMIT);
        assert_eq!(r.discarded_events, 49);
        journal.clear();
        let r = report(&journal);
        assert_eq!(r.events.len(), 1);
        assert_eq!(r.events[0].code, Code::JournalCleared);
        assert_eq!(r.discarded_events, 0);
    }
    #[test]
    fn archive_has_only_two_entries_with_exact_checksum() {
        let bytes = archive(&report(&Journal::new(FileState::Missing))).unwrap();
        let read16 = |i: usize| u16::from_le_bytes(bytes[i..i+2].try_into().unwrap()) as usize;
        let read32 = |i: usize| u32::from_le_bytes(bytes[i..i+4].try_into().unwrap()) as usize;
        let mut pos = 0;
        let mut content = Vec::new();
        for expected in ["report.json", "report.sha256"] {
            assert_eq!(read32(pos), 0x04034b50);
            assert_eq!(read16(pos+8), 0);
            let n = read16(pos+26);
            let size = read32(pos+18);
            assert_eq!(&bytes[pos+30..pos+30+n], expected.as_bytes());
            let data = &bytes[pos+30+n..pos+30+n+size];
            assert_eq!(crc32fast::hash(data) as usize, read32(pos+14));
            content.push(data);
            pos += 30+n+size;
        }
        assert_eq!(content[1], format!("{:x}  report.json\n", Sha256::digest(content[0])).as_bytes());
        let central_start = pos;
        let mut local_offset = 0;
        for expected in ["report.json", "report.sha256"] {
            assert_eq!(read32(pos), 0x02014b50);
            let n = read16(pos+28);
            assert_eq!(&bytes[pos+46..pos+46+n], expected.as_bytes());
            assert_eq!(read32(pos+42), local_offset);
            assert_eq!(read32(pos+16), read32(local_offset+14));
            assert_eq!(read32(pos+24), read32(local_offset+22));
            assert_eq!(read16(pos+30), 0);
            assert_eq!(read16(pos+32), 0);
            local_offset += 30 + read16(local_offset+26) + read32(local_offset+18);
            pos += 46+n;
        }
        assert_eq!(local_offset, central_start);
        let end = bytes.len()-22;
        assert_eq!(pos, end);
        assert_eq!(read32(end), 0x06054b50);
        assert_eq!(read16(end+10), 2);
        assert_eq!(read32(end+16), central_start);
        assert_eq!(read32(end+12), end-central_start);
    }
    #[cfg(windows)]
    #[test]
    fn exported_zip_opens_with_windows_archive_reader_and_does_not_overwrite() {
        struct Temp(PathBuf);
        impl Drop for Temp { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root = Temp(std::env::temp_dir().join(format!("voice-support-test-{}-{nonce}", std::process::id())));
        fs::create_dir(&root.0).unwrap();
        let report = report(&Journal::new(FileState::Valid));
        let first = export(&root.0, &report).unwrap();
        let original = fs::read(&first).unwrap();
        let second = export(&root.0, &report).unwrap();
        assert_ne!(first, second);
        assert_eq!(fs::read(&first).unwrap(), original);
        let destination = root.0.join("extracted");
        let powershell = PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32/WindowsPowerShell/v1.0/powershell.exe");
        // Exercise Windows' independent .NET ZIP reader directly, without
        // relying on the PowerShell Archive scripted module or its policy.
        // Fixture-only stdout/stderr are safe and essential for CI diagnosis.
        let script = "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory($env:VOICE_TEST_ZIP, $env:VOICE_TEST_DEST)";
        let output = std::process::Command::new(powershell)
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .env("VOICE_TEST_ZIP", &first).env("VOICE_TEST_DEST", &destination).output().unwrap();
        assert!(output.status.success(), "Windows archive reader rejected support ZIP: stdout={} stderr={}", String::from_utf8_lossy(&output.stdout), String::from_utf8_lossy(&output.stderr));
        assert_eq!(fs::read_dir(&destination).unwrap().count(), 2);
        let content = fs::read(destination.join("report.json")).unwrap();
        assert_eq!(fs::read_to_string(destination.join("report.sha256")).unwrap(), format!("{:x}  report.json\n", Sha256::digest(&content)));
    }

}
