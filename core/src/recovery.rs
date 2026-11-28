//! Bounded validation and recoverable, non-overwriting settings writes.
use super::Config;
use anyhow::{bail, Context, Result};
use serde::Serialize;
use std::{fs::{self, File, OpenOptions}, io::{Read, Write}, path::{Path, PathBuf}, sync::atomic::{AtomicU64, Ordering}, time::{SystemTime, UNIX_EPOCH}};

const MAX_CONFIG_BYTES: u64 = 256 * 1024;
static WRITE_ID: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Copy, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum FileState { Missing, Valid, Invalid, Unreadable }
#[derive(Debug, Copy, Clone, Serialize)]
pub struct RecoveryStatus { pub current: FileState, pub backup: FileState }

fn read_bytes(path: &Path) -> std::io::Result<Vec<u8>> {
    if !fs::symlink_metadata(path)?.is_file() {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "Not a settings file"));
    }
    let file = File::open(path)?;
    let mut bytes = Vec::new();
    file.take(MAX_CONFIG_BYTES + 1).read_to_end(&mut bytes)?;
    Ok(bytes)
}
fn parse(bytes: &[u8]) -> Result<Config> {
    if bytes.len() as u64 > MAX_CONFIG_BYTES { bail!("Settings file exceeds size limit"); }
    let value: serde_json::Value = serde_json::from_slice(bytes)?;
    if !value.is_object() { bail!("Settings must be a JSON object"); }
    let config: Config = serde_json::from_value(value)?;
    config.validate()?;
    Ok(config)
}
fn classify(path: &Path) -> FileState {
    match read_bytes(path) {
        Ok(bytes) => if parse(&bytes).is_ok() { FileState::Valid } else { FileState::Invalid },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => FileState::Missing,
        Err(_) => FileState::Unreadable,
    }
}
pub fn status(path: &Path) -> RecoveryStatus {
    RecoveryStatus { current: classify(path), backup: classify(&path.with_extension("bak")) }
}
pub fn load(path: &Path) -> Result<Config> {
    match read_bytes(path) {
        Ok(bytes) => parse(&bytes),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Config::default()),
        Err(e) => Err(e.into()),
    }
}
fn staging_dir(path: &Path) -> Result<PathBuf> {
    let parent = path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    fs::create_dir_all(parent)?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos();
    for _ in 0..32 {
        let sequence = WRITE_ID.fetch_add(1, Ordering::Relaxed);
        let dir = parent.join(format!("settings-write-{}-{now}-{sequence}", std::process::id()));
        match fs::create_dir(&dir) {
            Ok(()) => return Ok(dir),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.into()),
        }
    }
    bail!("Could not reserve a unique settings staging directory")
}
// Keep the old file available until the replacement is fully written. On
// Windows rename cannot replace an existing destination; move it aside first.
// An interrupted operation leaves the prior file in the unique staging dir.
fn replace(path: &Path, bytes: &[u8], preserve_prior: bool) -> Result<()> {
    let stage = staging_dir(path)?;
    let next = stage.join("new.json");
    let previous = stage.join("previous.json");
    let result = (|| -> Result<()> {
        let mut file = OpenOptions::new().write(true).create_new(true).open(&next)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        let had_previous = match fs::symlink_metadata(path) {
            Ok(meta) => {
                if !meta.is_file() { bail!("Settings destination is not a regular file"); }
                fs::rename(path, &previous)?;
                true
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => false,
            Err(e) => return Err(e.into()),
        };
        if let Err(e) = fs::rename(&next, path) {
            if had_previous && !path.exists() {
                // If restoration fails, preserve both files for manual recovery.
                let _ = fs::rename(&previous, path);
            }
            return Err(e).context("Could not install settings replacement");
        }
        if had_previous && !preserve_prior {
            let _ = fs::remove_file(&previous);
        }
        Ok(())
    })();
    // No recursive deletion, and never delete a preserved previous file.
    if result.is_ok() { let _ = fs::remove_dir(&stage); }
    result
}
pub fn save(path: &Path, config: &Config) -> Result<()> {
    config.validate()?;
    let bytes = serde_json::to_vec_pretty(config)?;
    if bytes.len() as u64 > MAX_CONFIG_BYTES { bail!("Settings exceed size limit"); }
    let preserve_prior = match read_bytes(path) {
        Ok(old) if parse(&old).is_ok() => {
            // Never replace the last valid backup with invalid settings.
            replace(&path.with_extension("bak"), &old, false)?;
            false
        }
        Ok(_) => true,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => false,
        Err(e) => return Err(e.into()),
    };
    replace(path, &bytes, preserve_prior)
}
pub fn restore(path: &Path) -> Result<Config> {
    let bytes = read_bytes(&path.with_extension("bak")).context("No readable settings backup")?;
    let config = parse(&bytes).context("Settings backup is not valid")?;
    // Explicit recovery never rewrites the backup. Preserve current bytes,
    // even if corrupt, in the unique settings-write directory.
    replace(path, &bytes, true)?;
    Ok(config)
}

#[cfg(test)]
mod tests {
    use super::*;
    struct Fixture(PathBuf);
    impl Drop for Fixture { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
    fn fixture() -> Fixture {
        let parent = std::env::temp_dir();
        Fixture(staging_dir(&parent.join("voice-settings-test.json")).unwrap())
    }
    #[test]
    fn backup_restore_preserves_corrupt_current_and_valid_backup() {
        let dir = fixture();
        let path = dir.0.join("config.json");
        let mut first = Config::default();
        first.chat_model = "qwen3:1.7b".into();
        save(&path, &first).unwrap();
        assert_eq!(status(&path).backup, FileState::Missing);
        save(&path, &Config::default()).unwrap();
        assert_eq!(status(&path).backup, FileState::Valid);
        let backup = fs::read(path.with_extension("bak")).unwrap();
        fs::write(&path, b"broken json").unwrap();
        assert_eq!(status(&path).current, FileState::Invalid);
        let restored = restore(&path).unwrap();
        assert_eq!(restored.chat_model, first.chat_model);
        assert_eq!(fs::read(path.with_extension("bak")).unwrap(), backup);
        assert!(fs::read_dir(&dir.0).unwrap().flatten().any(|e| fs::read(e.path().join("previous.json")).ok().as_deref() == Some(&b"broken json"[..])));
        assert_eq!(load(&path).unwrap().chat_model, first.chat_model);
    }
    #[test]
    fn saving_after_corruption_does_not_poison_backup() {
        let dir = fixture();
        let path = dir.0.join("config.json");
        save(&path, &Config::default()).unwrap();
        save(&path, &Config::default()).unwrap();
        let backup = fs::read(path.with_extension("bak")).unwrap();
        fs::write(&path, b"bad state").unwrap();
        save(&path, &Config::default()).unwrap();
        assert_eq!(fs::read(path.with_extension("bak")).unwrap(), backup);
        assert_eq!(status(&path).current, FileState::Valid);
    }
    #[test]
    fn invalid_or_oversized_backup_cannot_change_current() {
        let dir = fixture();
        let path = dir.0.join("config.json");
        save(&path, &Config::default()).unwrap();
        let original = fs::read(&path).unwrap();
        for bad in [b"[]".to_vec(), b"{\"ollama_url\":\"https://example.org\"}".to_vec(), vec![b' '; MAX_CONFIG_BYTES as usize + 1]] {
            fs::write(path.with_extension("bak"), bad).unwrap();
            assert_eq!(status(&path).backup, FileState::Invalid);
            assert!(restore(&path).is_err());
            assert_eq!(fs::read(&path).unwrap(), original);
        }
    }
}
