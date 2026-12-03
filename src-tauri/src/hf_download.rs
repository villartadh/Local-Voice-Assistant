// Fixed, revision-pinned public model downloads. No webview-provided URLs,
// credentials, executable content or paths. Models are streamed to staging
// files; verified existing files are never overwritten.
use sha2::{Digest, Sha256};
use std::{fs::{self, File, OpenOptions}, io::{Read, Write}, path::{Path, PathBuf}, time::Duration};
use tauri::{Emitter, Manager};
use serde_json::{json, Value};
const MAX_FILE: u64 = 3 * 1024 * 1024 * 1024;
const SMALL_FILE: u64 = 8 * 1024 * 1024;
const WHISPER_SHA: &str = "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe";
struct Catalog { repo: &'static str, revision: &'static str, directory: &'static str, files: &'static [&'static str] }
const ORIGINAL: &[&str] = &["ve.safetensors","t3_cfg.safetensors","s3gen.safetensors","tokenizer.json","conds.pt"];
const NANO: &[&str] = &["ve.safetensors","t3_nano_v1.safetensors","s3gen_meanflow.safetensors","added_tokens.json","merges.txt","special_tokens_map.json","tokenizer_config.json","vocab.json","conds.pt"];
const TURBO: &[&str] = &["ve.safetensors","t3_turbo_v1.safetensors","s3gen_meanflow.safetensors","added_tokens.json","merges.txt","special_tokens_map.json","tokenizer_config.json","vocab.json","conds.pt"];
fn catalog(id: &str) -> Option<Catalog> {
    let (repo, revision, directory, files) = match id {
        "whisper" => ("ggerganov/whisper.cpp","fb5ed9369c26eaf08392504d8446da431e0fffb9","",&["ggml-base.bin"][..]),
        "chatterbox" => ("ResembleAI/chatterbox","5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18","chatterbox",ORIGINAL),
        "chatterbox-nano" => ("ResembleAI/chatterbox-nano","71ccd1d0081b430592cea481f4307e764e07bc64","chatterbox-nano",NANO),
        "chatterbox-turbo" => ("ResembleAI/chatterbox-turbo","749d1c1a46eb10492095d68fbcf55691ccf137cd","chatterbox-turbo",TURBO),
        _ => return None,
    };
    Some(Catalog {repo,revision,directory,files})
}
pub fn supports(id: &str) -> bool { catalog(id).is_some() }
fn trusted_redirect(url: &reqwest::Url) -> bool {
    url.scheme() == "https" && url.username().is_empty() && url.password().is_none()
        && url.port().is_none_or(|p| p == 443)
        && url.host_str().is_some_and(|host| host == "huggingface.co" || host.ends_with(".huggingface.co") || host.ends_with(".hf.co"))
}
fn header_sha(value: &str) -> Option<String> {
    let s = value.trim_matches('"');
    (s.len()==64 && s.bytes().all(|b| b.is_ascii_hexdigit())).then(||s.to_ascii_lowercase())
}
fn hash_file(path: &Path, max: u64) -> Result<(u64,String),String> {
    let mut input=File::open(path).map_err(|_|"Cannot read existing model file.")?;
    let mut hash=Sha256::new(); let mut total=0u64; let mut buf=[0u8;65536];
    loop {
        let n=input.read(&mut buf).map_err(|_|"Cannot read existing model file.")?;
        if n==0 {break;} total+=n as u64;
        if total>max {return Err("Existing model file exceeds expected size.".into());}
        hash.update(&buf[..n]);
    }
    Ok((total,format!("{:x}",hash.finalize())))
}
struct Staging(PathBuf);
impl Drop for Staging {fn drop(&mut self){let _=fs::remove_file(&self.0);}}
/// On Windows keep the same managed location used by discovery and setup.
pub async fn download(window: &tauri::WebviewWindow,id: &str) -> Result<Value,String> {
    let spec=catalog(id).ok_or("Unknown model.")?;
    let dir=window.app_handle().path().local_data_dir().map_err(|_|"Local application data unavailable.")?.join("LocalVoiceAssistant/models").join(spec.directory);
    let path=download_to(spec,id,&dir,|completed,total|{let _=window.emit("model-download-progress",json!({"id":id,"completed":completed,"total":total}));}).await?;
    Ok(json!({"message":if id=="whisper"{"Whisper downloaded and checksum verified."}else{"Model weights downloaded. Configure and start the speech adapter separately."},"path":path}))
}
async fn download_to(spec: Catalog,id: &str,dir: &Path,progress: impl Fn(u64,u64)) -> Result<PathBuf,String> {
    fs::create_dir_all(dir).map_err(|_|"Cannot create model directory.")?;
    let metadata=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(30)).build().map_err(|_|"Cannot create metadata client.")?;
    let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::custom(|a| {
        if a.previous().len()>=5 || !trusted_redirect(a.url()) {a.error("Untrusted download redirect")} else {a.follow()}
    })).connect_timeout(Duration::from_secs(10)).timeout(Duration::from_secs(3600)).build().map_err(|_|"Cannot create model download client.")?;
    for name in spec.files {
        let url=format!("https://huggingface.co/{}/resolve/{}/{}",spec.repo,spec.revision,name);
        let head=metadata.head(&url).send().await.map_err(|_|"Cannot reach the model repository.")?;
        if !head.status().is_success() && !head.status().is_redirection(){return Err("Model repository did not confirm the pinned file.".into());}
        let expected=head.headers().get("x-linked-etag").or_else(||head.headers().get("etag")).and_then(|v|v.to_str().ok()).and_then(header_sha);
        let expected=if id=="whisper" {Some(WHISPER_SHA.to_owned())} else {expected};
        let size=head.headers().get("x-linked-size").or_else(||head.headers().get("content-length")).and_then(|v|v.to_str().ok()).and_then(|v|v.parse::<u64>().ok()).ok_or("Model file size not confirmed.")?;
        if size==0 || size>MAX_FILE || (id=="whisper" && !(100*1024*1024..=160*1024*1024).contains(&size)) || (expected.is_none()&&size>SMALL_FILE) {return Err("Unverified model size or checksum.".into());}
        let path=dir.join(name);
        if path.exists() {
            if let Some(ref sha)=expected {
                if hash_file(&path,size)?==(size,sha.clone()){continue;}
                return Err("Existing model file failed verification. It will not be overwritten.".into());
            }
        }
        let temp=dir.join(format!(".{}.{}.part",name,std::process::id()));
        let guard;
        let mut file=OpenOptions::new().write(true).create_new(true).open(&temp).map_err(|_|"Cannot create download staging file; check storage or remove stale partial files.")?;
        guard=Staging(temp.clone());
        let mut response=client.get(&url).send().await.map_err(|_|"Model download connection failed.")?;
        if !response.status().is_success(){return Err("Model download rejected.".into());}
        let mut hash=Sha256::new(); let mut total=0; let mut last_update=std::time::Instant::now();
        while let Some(chunk)=response.chunk().await.map_err(|_|"Model download interrupted.")? {
            total+=chunk.len() as u64;
            if total>size{return Err("Model download exceeded expected size.".into());}
            file.write_all(&chunk).map_err(|_|"Cannot write model file; check storage.")?;hash.update(&chunk);
            if last_update.elapsed()>=Duration::from_millis(250) {
                progress(total,size);
                last_update=std::time::Instant::now();
            }
        }
        let actual=format!("{:x}",hash.finalize());
        if total!=size || expected.as_ref().is_some_and(|sha|sha!=&actual){return Err("Model file integrity verification failed.".into());}
        file.sync_all().map_err(|_|"Cannot flush model file.")?;drop(file);
        if path.exists() {
            if hash_file(&path,size)?!=(size,actual){return Err("Existing model file differs; it will not be overwritten.".into());}
        } else {
            fs::hard_link(&temp,&path).map_err(|_|"Cannot install verified model file without overwriting.")?;
        }
        drop(guard);
    }
    Ok(if id=="whisper"{dir.join("ggml-base.bin")}else{dir.to_owned()})
}
#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    #[ignore = "Explicit network integration test; downloads pinned Whisper weights"]
    async fn live_native_whisper_download() {
        let dir=std::env::temp_dir().join(format!("jarvis-native-whisper-test-{}",std::process::id()));
        assert!(!dir.exists());
        let result=download_to(catalog("whisper").unwrap(),"whisper",&dir,|_,_|{}).await;
        if let Ok(ref path)=result {
            assert_eq!(hash_file(path,160*1024*1024).unwrap().1,WHISPER_SHA);
            assert_eq!(download_to(catalog("whisper").unwrap(),"whisper",&dir,|_,_|{}).await.unwrap(),*path);
        }
        let _=fs::remove_dir_all(&dir);
        result.expect("Pinned native Whisper download must succeed");
    }
    #[tokio::test]
    #[ignore = "Explicit network integration test; downloads three pinned speech models"]
    async fn live_native_chatterbox_download() {
        for id in ["chatterbox","chatterbox-nano","chatterbox-turbo"] {
            let dir=std::env::temp_dir().join(format!("jarvis-native-{id}-test-{}",std::process::id()));
            assert!(!dir.exists());
            let spec=catalog(id).unwrap();
            let files=spec.files;
            let result=download_to(spec,id,&dir,|_,_|{}).await;
            let verified=result.is_ok() && files.iter().all(|f| dir.join(f).metadata().is_ok_and(|m| m.is_file() && m.len()>0));
            let no_partial=fs::read_dir(&dir).is_ok_and(|mut entries| entries.all(|e| e.is_ok_and(|e| !e.file_name().to_string_lossy().ends_with(".part"))));
            let _=fs::remove_dir_all(&dir);
            assert!(verified && no_partial,"Pinned model {id} failed: {result:?}");
        }
    }
    #[test] fn staging_guard_removes_partial_after_file_closes() {
        let path=std::env::temp_dir().join(format!("jarvis-staging-test-{}.part",std::process::id()));
        {
            let guard;
            let mut file=OpenOptions::new().write(true).create_new(true).open(&path).unwrap();
            guard=Staging(path.clone());
            file.write_all(b"partial").unwrap();
            let _keep=&guard;
        }
        assert!(!path.exists());
    }
    #[test] fn fixed_catalog_and_redirects() {
        assert!(supports("chatterbox-nano"));assert!(supports("whisper"));assert!(!supports("../x"));
        assert!(trusted_redirect(&reqwest::Url::parse("https://cas-bridge.xethub.hf.co/file").unwrap()));
        assert!(!trusted_redirect(&reqwest::Url::parse("https://hf.co.evil.example/file").unwrap()));
        assert!(!trusted_redirect(&reqwest::Url::parse("http://127.0.0.1/file").unwrap()));
        assert_eq!(header_sha(WHISPER_SHA),Some(WHISPER_SHA.into()));
        assert_eq!(header_sha("garbage"),None);
    }
}
