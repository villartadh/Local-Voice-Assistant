use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};
static BUSY: AtomicBool = AtomicBool::new(false);
static STOP_WAITING: AtomicBool = AtomicBool::new(false);
static OLLAMA_ACTIVE: AtomicBool = AtomicBool::new(false);
struct Slot;
impl Drop for Slot { fn drop(&mut self) { OLLAMA_ACTIVE.store(false, Ordering::Release); BUSY.store(false, Ordering::Release); } }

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
pub fn stop_model_wait(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "settings" || !OLLAMA_ACTIVE.load(Ordering::Acquire) {
        return Err("No active Ollama download to stop waiting for.".into());
    }
    STOP_WAITING.store(true, Ordering::Release);
    Ok(())
}
async fn wait_for_stop() {
    while !STOP_WAITING.load(Ordering::Acquire) {
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    }
}
const STOP_MESSAGE: &str = "Stopped waiting. Ollama may continue downloading in the background; refresh installed models later.";
#[tauri::command]
pub async fn download_model(window: tauri::WebviewWindow, id: String, config: voice_core::Config) -> Result<Value, String> {
    if window.label() != "settings" { return Err("Downloads are only available from Settings.".into()); }
    config.validate().map_err(|e| e.to_string())?;
    if BUSY.swap(true, Ordering::AcqRel) { return Err("A download is already running.".into()); }
    let _slot = Slot;
    if let Some(tag) = ollama_tag(&id) {
        STOP_WAITING.store(false, Ordering::Release);
        OLLAMA_ACTIVE.store(true, Ordering::Release);
        let client = reqwest::Client::builder().no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(std::time::Duration::from_secs(5))
            .timeout(std::time::Duration::from_secs(3600))
            .build().map_err(|_| "Could not create local download client.")?;
        let mut response = tokio::select! {
            _ = wait_for_stop() => return Err(STOP_MESSAGE.into()),
            result = client.post(format!("{}/api/pull", config.ollama_url.trim_end_matches('/')))
                .json(&json!({"model":tag,"stream":true})).send() => result
                .map_err(|_| "Cannot reach Ollama. Start the local service and retry.")?,
        };
        if !response.status().is_success() { return Err("Ollama rejected the download request.".into()); }
        let mut buffer = Vec::new();
        let mut success = false;
        loop {
            let chunk = tokio::select! {
                _ = wait_for_stop() => return Err(STOP_MESSAGE.into()),
                result = response.chunk() => result.map_err(|_| "Model download interrupted.")?,
            };
            let Some(chunk) = chunk else { break; };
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
        "chatterbox" | "chatterbox-nano" | "chatterbox-turbo" => {
            let python = local.join("Programs/Python/Python311/python.exe");
            if !python.is_file() { return Err("Install Python 3.11 and huggingface_hub first (see server setup guide).".into()); }
            let (repo, revision, t3, label) = match id {
                "chatterbox-nano" => ("ResembleAI/chatterbox-nano", "71ccd1d0081b430592cea481f4307e764e07bc64", "t3_nano_v1.safetensors", "Nano"),
                "chatterbox-turbo" => ("ResembleAI/chatterbox-turbo", "749d1c1a46eb10492095d68fbcf55691ccf137cd", "t3_turbo_v1.safetensors", "Turbo"),
                _ => ("ResembleAI/chatterbox", "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18", "t3_cfg.safetensors", "Original"),
            };
            let dir = local.join("LocalVoiceAssistant/models").join(id);
            let mut c = Command::new(python);
            // No user-supplied repositories, Python source or credentials.
            c.env_remove("HF_TOKEN").env_remove("HUGGING_FACE_HUB_TOKEN")
                .env_remove("HF_ENDPOINT").env("HF_HUB_DISABLE_IMPLICIT_TOKEN","1")
                .env("HF_HUB_DISABLE_TELEMETRY","1").env("HF_HUB_DISABLE_XET","1");
            c.args(["-I","-c","import sys; from pathlib import Path; from huggingface_hub import snapshot_download; files=['ve.safetensors',sys.argv[4],'conds.pt']+(['s3gen.safetensors','tokenizer.json'] if sys.argv[4]=='t3_cfg.safetensors' else ['s3gen_meanflow.safetensors','added_tokens.json','merges.txt','special_tokens_map.json','tokenizer_config.json','vocab.json']); snapshot_download(repo_id=sys.argv[2],revision=sys.argv[3],local_dir=sys.argv[1],allow_patterns=files,token=False); assert all((Path(sys.argv[1])/f).is_file() and (Path(sys.argv[1])/f).stat().st_size>0 for f in files)"]).arg(&dir).args([repo,revision,t3]);
            (c, json!({"message":format!("Chatterbox {label} weights downloaded. Configure and start the speech adapter separately."),"path":dir}))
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
