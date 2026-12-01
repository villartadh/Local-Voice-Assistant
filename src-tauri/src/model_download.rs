use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};
static BUSY: AtomicBool = AtomicBool::new(false);
struct Slot;
impl Drop for Slot { fn drop(&mut self) { BUSY.store(false, Ordering::Release); } }

fn ollama_tag(id: &str) -> Option<&'static str> {
    match id {
        "qwen-small" => Some("qwen3:1.7b"),
        "qwen-large" => Some("qwen3:4b"),
        "embedding" => Some("nomic-embed-text"),
        "vision" => Some("llava"),
        _ => None,
    }
}
#[tauri::command]
pub async fn download_model(window: tauri::WebviewWindow, id: String, config: voice_core::Config) -> Result<Value, String> {
    if window.label() != "settings" { return Err("Downloads are only available from Settings.".into()); }
    config.validate().map_err(|e| e.to_string())?;
    if BUSY.swap(true, Ordering::AcqRel) { return Err("A download is already running.".into()); }
    let _slot = Slot;
    if let Some(tag) = ollama_tag(&id) {
        let client = reqwest::Client::builder().no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(std::time::Duration::from_secs(5))
            .timeout(std::time::Duration::from_secs(3600))
            .build().map_err(|_| "Could not create local download client.")?;
        let mut response = client.post(format!("{}/api/pull", config.ollama_url.trim_end_matches('/')))
            .json(&json!({"model":tag,"stream":true})).send().await
            .map_err(|_| "Cannot reach Ollama. Start the local service and retry.")?;
        if !response.status().is_success() { return Err("Ollama rejected the download request.".into()); }
        let mut buffer = Vec::new();
        let mut success = false;
        while let Some(chunk) = response.chunk().await.map_err(|_| "Model download interrupted.")? {
            for byte in chunk {
                if byte != b'\n' {
                    if buffer.len() >= 16384 { return Err("Unexpected Ollama progress response.".into()); }
                    buffer.push(byte);
                    continue;
                }
                if buffer.is_empty() { continue; }
                let frame: Value = serde_json::from_slice(&buffer).map_err(|_| "Invalid Ollama progress response.")?;
                buffer.clear();
                if frame.get("error").is_some() { return Err("Ollama reported a model download failure.".into()); }
                success = frame["status"] == "success";
                let completed = frame["completed"].as_u64().unwrap_or(0);
                let total = frame["total"].as_u64().unwrap_or(0);
                let _ = window.emit("model-download-progress", json!({"id":id,"completed":completed.min(total),"total":total}));
            }
        }
        if !success || !buffer.is_empty() { return Err("Ollama did not confirm completion. Scan and retry.".into()); }
        return Ok(json!({"message":"Ollama confirmed model download.","model":tag}));
    }
    #[cfg(windows)]
    {
        let result = windows_download(&window, &id).await?;
        return Ok(result);
    }
    #[cfg(not(windows))]
    { Err("This download currently requires Windows.".into()) }
}
#[cfg(windows)]
async fn windows_download(window: &tauri::WebviewWindow, id: &str) -> Result<Value, String> {
    use std::{path::PathBuf, os::windows::process::CommandExt, process::{Command, Stdio}};
    let local = window.app_handle().path().local_data_dir().map_err(|_| "Local application data is unavailable.")?;
    let (mut cmd, result) = match id {
        "whisper" => {
            let script = window.app_handle().path().resolve("setup-models.ps1", tauri::path::BaseDirectory::Resource).map_err(|_| "Setup resource unavailable.")?;
            let root = std::env::var_os("SystemRoot").ok_or("Windows SystemRoot is missing.")?;
            let mut c = Command::new(PathBuf::from(root).join("System32/WindowsPowerShell/v1.0/powershell.exe"));
            c.args(["-NoProfile","-NonInteractive","-File"]).arg(script).arg("-DownloadWhisperOnly");
            (c, json!({"message":"Whisper downloaded and checksum verified.","path":local.join("LocalVoiceAssistant/models/ggml-base.bin")}))
        }
        "chatterbox" => {
            let python = local.join("Programs/Python/Python311/python.exe");
            if !python.is_file() { return Err("Install Python 3.11 and huggingface_hub first (see server setup guide).".into()); }
            let dir = local.join("LocalVoiceAssistant/models/chatterbox");
            let mut c = Command::new(python);
            c.args(["-I","-c","import sys; from huggingface_hub import snapshot_download; snapshot_download(repo_id='ResembleAI/chatterbox', revision='5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18', local_dir=sys.argv[1], allow_patterns=['ve.safetensors','t3_cfg.safetensors','s3gen.safetensors','tokenizer.json','conds.pt'])"]).arg(&dir);
            (c, json!({"message":"Chatterbox original weights downloaded. Configure and start the speech adapter separately.","path":dir}))
        }
        "kokoro" => {
            let root = std::env::var_os("ProgramFiles").ok_or("Program Files unavailable.")?;
            let docker = PathBuf::from(root).join("Docker/Docker/resources/bin/docker.exe");
            if !docker.is_file() { return Err("Install and start Docker Desktop first.".into()); }
            let mut c = Command::new(docker);
            c.args(["--host","npipe:////./pipe/docker_engine","pull","ghcr.io/remsky/kokoro-fastapi-cpu@sha256:9f68713fb42c9ef31c876eb57150f7e7be37855c3ccdda7287dc8b7376525142"]);
            (c, json!({"message":"Pinned Kokoro image downloaded. Start the speech container separately."}))
        }
        _ => return Err("Unknown model.".into()),
    };
    cmd.creation_flags(0x08000000).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    tokio::task::spawn_blocking(move || {
        let mut child = cmd.spawn().map_err(|_| "Could not start the required downloader.")?;
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(3600);
        loop {
            match child.try_wait() {
                Ok(Some(status)) if status.success() => return Ok(result),
                Ok(Some(_)) => return Err("Download failed. Check prerequisites, available storage, network and Windows script policy."),
                Ok(None) if std::time::Instant::now() < deadline => std::thread::sleep(std::time::Duration::from_millis(250)),
                _ => { let _ = child.kill(); let _ = child.wait(); return Err("Download timed out or was interrupted."); }
            }
        }
    }).await.map_err(|_| "Downloader interrupted.")?.map_err(str::to_owned)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn only_catalog_tags() {
        assert_eq!(ollama_tag("vision"), Some("llava"));
        assert_eq!(ollama_tag("qwen-small"), Some("qwen3:1.7b"));
        assert_eq!(ollama_tag("evil:cloud"), None);
        assert_eq!(ollama_tag("https://example.com"), None);
    }
}
