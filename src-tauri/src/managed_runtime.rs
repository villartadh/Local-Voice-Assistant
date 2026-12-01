use serde_json::{json,Value};
use tauri::Manager;
pub const PORTABLE_URL: &str = "http://127.0.0.1:11435";
#[cfg(windows)]
mod windows {
    use super::*;
    use std::{path::{Path,PathBuf}, process::{Child,Command,Stdio}, sync::{Mutex,atomic::{AtomicBool,Ordering}}, os::windows::process::CommandExt, time::{Duration,Instant}};
    const DIGEST:&str="ca97292ac1e9acc77fcf473bb2741fa6acd12e3798f261b419680068b7cc4c16";
    const VERSION:&str="0.40.18";
    static ACTION_ACTIVE:AtomicBool=AtomicBool::new(false);
    static SERVER:Mutex<Option<Child>>=Mutex::new(None);
    struct InstallSlot;
    impl Drop for InstallSlot {fn drop(&mut self){ACTION_ACTIVE.store(false,Ordering::Release);}}
    fn root(window:&tauri::WebviewWindow)->Result<PathBuf,String>{
        Ok(window.app_handle().path().local_data_dir().map_err(|_|"Local data directory unavailable.")?.join("LocalVoiceAssistant/runtime"))
    }
    fn executable(root:&Path)->Option<PathBuf>{
        let dir=root.join(format!("ollama-{VERSION}"));
        let exe=dir.join("ollama.exe");
        (exe.is_file() && std::fs::read_to_string(dir.join("jarvis-runtime.sha256")).is_ok_and(|v|v.trim()==DIGEST)).then_some(exe)
    }
    fn running()->bool{
        let Ok(mut server)=SERVER.lock() else{return false};
        if let Some(child)=server.as_mut(){if matches!(child.try_wait(),Ok(None)){return true;}}
        *server=None;false
    }
    pub fn stop()->Result<(),String>{
        let mut server=SERVER.lock().map_err(|_|"Runtime lock unavailable.")?;
        if let Some(mut child)=server.take(){
            if matches!(child.try_wait(),Ok(None)){
                if child.kill().is_err(){*server=Some(child);return Err("Could not stop the managed runtime.".into());}
                let _=child.wait();
            }
        }
        Ok(())
    }
    static SPEECH_INSTALLING:AtomicBool=AtomicBool::new(false);
    struct SpeechSlot;
    impl Drop for SpeechSlot {fn drop(&mut self){SPEECH_INSTALLING.store(false,Ordering::Release);}}
    fn speech_python(root:&Path)->Option<PathBuf>{
        let dir=root.join("chatterbox-0.1.7");
        let exe=dir.join("Scripts/python.exe");
        (exe.is_file() && std::fs::read_to_string(dir.join("jarvis-runtime.version")).is_ok_and(|v|v.trim()=="0.1.7-cpu-v1")).then_some(exe)
    }
    fn base_python()->Option<PathBuf>{
        let candidates=[
            std::env::var_os("LOCALAPPDATA").map(|p|PathBuf::from(p).join("Programs/Python/Python311/python.exe")),
            std::env::var_os("ProgramFiles").map(|p|PathBuf::from(p).join("Python311/python.exe")),
        ];
        candidates.into_iter().flatten().find(|p|p.is_file())
    }
    pub async fn speech_action(window:tauri::WebviewWindow,action:&str)->Result<Value,String>{
        let root=root(&window)?;
        match action {
            "status"=>{},
            "install"=>{
                if speech_python(&root).is_none(){
                    if SPEECH_INSTALLING.swap(true,Ordering::AcqRel){return Err("Speech setup is already running.".into());}
                    let _slot=SpeechSlot;
                    let python=base_python().ok_or("Install 64-bit Python 3.11 in its standard Windows location first.")?;
                    let script=window.app_handle().path().resolve("setup-chatterbox-runtime.ps1",tauri::path::BaseDirectory::Resource).map_err(|_|"Speech setup resource unavailable.")?;
                    let system=std::env::var_os("SystemRoot").ok_or("Windows SystemRoot unavailable.")?;
                    let powershell=PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
                    let target=root.clone();
                    tokio::task::spawn_blocking(move ||{
                        let mut child=Command::new(powershell).args(["-NoProfile","-NonInteractive","-File"]).arg(script).arg("-Root").arg(target).arg("-Python").arg(python)
                            .creation_flags(0x08000000).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_|"Could not launch speech setup.")?;
                        let deadline=Instant::now()+Duration::from_secs(3600);
                        loop {match child.try_wait(){
                            Ok(Some(status)) if status.success()=>return Ok(()),
                            Ok(Some(_))=>return Err("Speech setup failed. Check Python, disk space, network and Windows script policy."),
                            Ok(None) if Instant::now()<deadline=>std::thread::sleep(Duration::from_millis(300)),
                            _=>{let _=child.kill();let _=child.wait();return Err("Speech installation timed out.");}
                        }}
                    }).await.map_err(|_|"Speech setup interrupted.")??;
                    if speech_python(&root).is_none(){return Err("Speech environment was not verified.".into());}
                }
            },
            _=>return Err("Unknown speech runtime action.".into()),
        }
        Ok(json!({"supported":true,"python_available":base_python().is_some(),"installed":speech_python(&root).is_some(),"partial":root.join("chatterbox-0.1.7").exists() && speech_python(&root).is_none()}))
    }
    pub async fn action(window:tauri::WebviewWindow,action:&str)->Result<Value,String>{
        let root=root(&window)?;
        let _slot=if action=="status"{None}else{if ACTION_ACTIVE.swap(true,Ordering::AcqRel){return Err("Another runtime operation is in progress.".into());}Some(InstallSlot)};
        match action {
            "status"=>{},
            "install"=>{
                let script=window.app_handle().path().resolve("setup-ollama-runtime.ps1",tauri::path::BaseDirectory::Resource).map_err(|_|"Portable runtime setup resource unavailable.")?;
                let system=std::env::var_os("SystemRoot").ok_or("Windows SystemRoot unavailable.")?;
                let powershell=PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
                let target=root.clone();
                tokio::task::spawn_blocking(move ||{
                    let mut child=Command::new(powershell).args(["-NoProfile","-NonInteractive","-File"]).arg(script).arg("-Root").arg(target)
                        .creation_flags(0x08000000).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_|"Could not launch runtime provisioning.")?;
                    let deadline=Instant::now()+Duration::from_secs(3600);
                    loop {match child.try_wait(){
                        Ok(Some(status)) if status.success()=>return Ok(()),
                        Ok(Some(_))=>return Err("Portable installation failed; check network, storage and Windows script policy."),
                        Ok(None) if Instant::now()<deadline=>std::thread::sleep(Duration::from_millis(300)),
                        _=>{let _=child.kill();let _=child.wait();return Err("Portable runtime installation timed out.");}
                    }}
                }).await.map_err(|_|"Runtime provisioning interrupted.")??;
                if executable(&root).is_none(){return Err("Portable installation was not verified.".into());}
            },
            "start"=>{
                let exe=executable(&root).ok_or("Install the portable Ollama runtime first.")?;
                if !running(){
                    // Do not displace another process or start on a non-loopback address.
                    let listener=std::net::TcpListener::bind("127.0.0.1:11435").map_err(|_|"Port 11435 is occupied. Leave the other service running and configure it manually.")?;
                    let mut server=SERVER.lock().map_err(|_|"Runtime lock unavailable.")?;
                    if server.is_some(){return Err("Managed runtime is already starting.".into());}
                    drop(listener);
                    let child=Command::new(exe).arg("serve").env("OLLAMA_HOST","127.0.0.1:11435").env("OLLAMA_NO_CLOUD","1")
                        .env("OLLAMA_MODELS",root.join("ollama-models"))
                        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).creation_flags(0x08000000)
                        .spawn().map_err(|_|"Could not start portable Ollama.")?;
                    *server=Some(child);
                }
                let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(2)).build().map_err(|_|"Local runtime client unavailable.")?;
                let mut ready=false;
                for _ in 0..30{
                    if !running(){break;}
                    if let Ok(resp)=client.get(format!("{PORTABLE_URL}/api/version")).send().await{
                        if resp.status().is_success() && resp.json::<Value>().await.is_ok_and(|v|v["version"]==VERSION){ready=true;break;}
                    }
                    tokio::time::sleep(Duration::from_secs(1)).await;
                }
                if !ready{let _=stop();return Err("Portable Ollama did not become ready. Check available storage and memory.".into());}
            },
            "stop"=>stop()?,
            _=>return Err("Unknown runtime action.".into()),
        }
        Ok(json!({"supported":true,"installed":executable(&root).is_some(),"running":running(),"url":PORTABLE_URL,"version":VERSION}))
    }
}
#[tauri::command]
pub async fn managed_ollama(window:tauri::WebviewWindow,action:String)->Result<Value,String>{
    if window.label()!="settings"{return Err("Runtime setup is only available from Settings.".into());}
    #[cfg(windows)] {windows::action(window,&action).await}
    #[cfg(not(windows))] {let _=(window,action);Ok(json!({"supported":false,"installed":false,"running":false,"url":PORTABLE_URL}))}
}
pub fn stop_owned_runtime(){#[cfg(windows)]{let _=windows::stop();}}

#[tauri::command]
pub async fn managed_speech(window:tauri::WebviewWindow,action:String)->Result<Value,String>{
    if window.label()!="settings"{return Err("Speech setup is only available from Settings.".into());}
    #[cfg(windows)] {windows::speech_action(window,&action).await}
    #[cfg(not(windows))] {let _=(window,action);Ok(json!({"supported":false,"python_available":false,"installed":false,"partial":false}))}
}
