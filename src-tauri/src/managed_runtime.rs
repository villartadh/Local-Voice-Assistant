use serde_json::{json,Value};
use tauri::Manager;
pub const SPEECH_URL: &str = "http://127.0.0.1:18881";
pub const PORTABLE_URL: &str = "http://127.0.0.1:11435";
#[cfg(any(windows,test))]
fn portable_install_failure(status:Option<i32>)->&'static str{
    match status{
        Some(20)=>"Portable Ollama could not write its files. Check free disk space and access to your Windows profile.",
        Some(21)=>"The pinned Ollama package could not download. Check the internet connection and retry, or open the official Windows Ollama app.",
        Some(22)=>"The Ollama download failed its integrity check and was not installed. Retry the official download.",
        Some(23)=>"The Ollama package could not unpack or finish installing. Check free disk space and access to your Windows profile.",
        Some(24)=>"The existing portable Ollama installation is incomplete. It was not overwritten. You can open the official Windows Ollama app instead.",
        _=>"Windows did not complete the portable setup script. Its exact cause is unknown. Do not change Windows Script Policy; you can open the official Windows Ollama app instead.",
    }
}

#[cfg(test)]
mod portable_install_tests{
    use super::portable_install_failure;
    #[test]
    fn portable_setup_errors_report_only_known_stages(){
        for (code, clue) in [(20,"free disk space"),(21,"could not download"),(22,"integrity check"),
            (23,"could not unpack"),(24,"not overwritten"),(1,"exact cause is unknown")]{ 
            assert!(portable_install_failure(Some(code)).contains(clue));
        }
        assert!(portable_install_failure(None).contains("Do not change Windows Script Policy"));
    }
}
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
    static SPEECH_SERVER:Mutex<Option<Child>>=Mutex::new(None);
    fn speech_running()->bool{
        let Ok(mut server)=SPEECH_SERVER.lock() else{return false};
        if let Some(child)=server.as_mut(){if matches!(child.try_wait(),Ok(None)){return true;}}
        *server=None;false
    }
    pub fn stop_speech()->Result<(),String>{
        let mut server=SPEECH_SERVER.lock().map_err(|_|"Speech runtime lock unavailable.")?;
        if let Some(mut child)=server.take(){
            // Closing the ownership pipe also stops the Python interpreter behind the Windows venv launcher.
            drop(child.stdin.take());
            let deadline=Instant::now()+Duration::from_secs(5);
            loop {match child.try_wait(){
                Ok(Some(_))=>break,
                Ok(None) if Instant::now()<deadline=>std::thread::sleep(Duration::from_millis(100)),
                _=>{if child.kill().is_err(){*server=Some(child);return Err("Could not stop managed speech.".into());}let _=child.wait();break;}
            }}
        }
        Ok(())
    }
    fn original_weights(dir:&Path)->bool{
        ["ve.safetensors","t3_cfg.safetensors","s3gen.safetensors","tokenizer.json","conds.pt"].iter()
            .all(|name|dir.join(name).metadata().is_ok_and(|m|m.is_file()&&m.len()>0))
    }

    struct SpeechSlot;
    impl Drop for SpeechSlot {fn drop(&mut self){SPEECH_INSTALLING.store(false,Ordering::Release);}}
    fn speech_python(root:&Path)->Option<PathBuf>{
        let dir=root.join("chatterbox-0.1.7");
        let exe=dir.join("Scripts/python.exe");
        (exe.is_file() && std::fs::read_to_string(dir.join("jarvis-runtime.version")).is_ok_and(|v|v.trim()=="0.1.7-cpu-v1")).then_some(exe)
    }
    fn base_python(root:&Path)->Option<PathBuf>{
        let private=root.join("python-3.11");
        let exe=private.join("python.exe");
        if exe.is_file() && std::fs::read_to_string(private.join("jarvis-python.version")).is_ok_and(|v|v.trim()=="python-3.11-x64-v1"){return Some(exe);}
        let candidates=[
            std::env::var_os("LOCALAPPDATA").map(|p|PathBuf::from(p).join("Programs/Python/Python311/python.exe")),
            std::env::var_os("ProgramFiles").map(|p|PathBuf::from(p).join("Python311/python.exe")),
        ];
        candidates.into_iter().flatten().find(|p|p.is_file())
    }
    pub async fn speech_action(window:tauri::WebviewWindow,action:&str)->Result<Value,String>{
        let root=root(&window)?;
        let models=root.parent().ok_or("Speech model directory unavailable.")?.join("models/chatterbox");
        let _slot=if action=="status"{None}else{if SPEECH_INSTALLING.swap(true,Ordering::AcqRel){return Err("Another speech operation is in progress.".into());}Some(SpeechSlot)};
        match action {
            "status"=>{},
            "install_python"=>{
                if base_python(&root).is_none(){
                    let script=window.app_handle().path().resolve("setup-python-runtime.ps1",tauri::path::BaseDirectory::Resource).map_err(|_|"Python setup resource unavailable.")?;
                    let system=std::env::var_os("SystemRoot").ok_or("Windows SystemRoot unavailable.")?;
                    let powershell=PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
                    let target=root.clone();
                    tokio::task::spawn_blocking(move ||{
                        let mut child=Command::new(powershell).args(["-NoProfile","-NonInteractive","-File"]).arg(script).arg("-Root").arg(target)
                            .creation_flags(0x08000000).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_|"Could not launch Python setup.")?;
                        let deadline=Instant::now()+Duration::from_secs(900);
                        loop {match child.try_wait(){
                            Ok(Some(status)) if status.success()=>return Ok(()),
                            Ok(Some(_))=>return Err("Python setup failed. Check Windows App Installer, network and storage; incomplete files are retained."),
                            Ok(None) if Instant::now()<deadline=>std::thread::sleep(Duration::from_millis(300)),
                            _=>{let _=child.kill();let _=child.wait();return Err("Python setup timed out.");}
                        }}
                    }).await.map_err(|_|"Python setup interrupted.")??;
                    if base_python(&root).is_none(){return Err("Python runtime was not verified.".into());}
                }
            },
            "install"|"retry"=>{
                if speech_python(&root).is_none(){
                    let python=base_python(&root).ok_or("Install Python 3.11 using the Models tab first.")?;
                    let script=window.app_handle().path().resolve("setup-chatterbox-runtime.ps1",tauri::path::BaseDirectory::Resource).map_err(|_|"Speech setup resource unavailable.")?;
                    let system=std::env::var_os("SystemRoot").ok_or("Windows SystemRoot unavailable.")?;
                    let powershell=PathBuf::from(system).join("System32/WindowsPowerShell/v1.0/powershell.exe");
                    let target=root.clone();
                    let retry=action=="retry";
                    tokio::task::spawn_blocking(move ||{
                        let mut setup=Command::new(powershell);
                        setup.args(["-NoProfile","-NonInteractive","-File"]).arg(script).arg("-Root").arg(target).arg("-Python").arg(python);
                        if retry {setup.arg("-RetryIncomplete");}
                        let mut child=setup.creation_flags(0x08000000).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|_|"Could not launch speech setup.")?;
                        let deadline=Instant::now()+Duration::from_secs(3600);
                        loop {match child.try_wait(){
                            Ok(Some(status)) if status.success()=>return Ok(()),
                            Ok(Some(_))=>return Err("Speech setup failed. Check Python, disk space, network and Windows script policy. Refresh speech status before retrying."),
                            Ok(None) if Instant::now()<deadline=>std::thread::sleep(Duration::from_millis(300)),
                            _=>{let _=child.kill();let _=child.wait();return Err("Speech installation timed out.");}
                        }}
                    }).await.map_err(|_|"Speech setup interrupted.")??;
                    if speech_python(&root).is_none(){return Err("Speech environment was not verified.".into());}
                }
            },
            "start"=>{
                let python=speech_python(&root).ok_or("Install the speech environment first.")?;
                if !original_weights(&models){return Err("Download Chatterbox Original model weights first.".into());}
                if !speech_running(){
                    let script=window.app_handle().path().resolve("chatterbox_server.py",tauri::path::BaseDirectory::Resource).map_err(|_|"Speech adapter resource unavailable.")?;
                    let listener=std::net::TcpListener::bind("127.0.0.1:18881").map_err(|_|"Speech port 18881 is occupied. Existing services will not be stopped.")?;
                    let session=format!("{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|_|"System clock unavailable.")?.as_nanos());
                    let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(2)).build().map_err(|_|"Speech health client unavailable.")?;
                    {let mut server=SPEECH_SERVER.lock().map_err(|_|"Speech runtime lock unavailable.")?;
                    if server.is_some(){return Err("Speech runtime is already starting.".into());}
                    drop(listener);
                    let child=Command::new(python).arg("-I").arg(script)
                        .env("CHATTERBOX_MANAGED_SESSION",&session).env("CHATTERBOX_VARIANT","original").env("CHATTERBOX_DEVICE","cpu")
                        .env("CHATTERBOX_MODEL_DIRECTORY",&models).env("CHATTERBOX_ALLOW_BUILTIN_VOICE","1")
                        .env("CHATTERBOX_PORT","18881").env("VOICE_DIRECTORY",root.join("speech-voices"))
                        .env("HF_HUB_OFFLINE","1").env("TRANSFORMERS_OFFLINE","1")
                        .stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).creation_flags(0x08000000)
                        .spawn().map_err(|_|"Could not start managed speech.")?;
                    *server=Some(child);
                    }
                    let mut ready=false;
                    for _ in 0..60{
                        if !speech_running(){break;}
                        if let Ok(resp)=client.get(format!("{SPEECH_URL}/health")).send().await{
                            if resp.status().is_success() && resp.json::<Value>().await.is_ok_and(|v|v["managed_session"]==session.as_str() && v["variant"]=="original"){ready=true;break;}
                        }
                        tokio::time::sleep(Duration::from_secs(1)).await;
                    }
                    if !ready{let _=stop_speech();return Err("Managed speech did not become ready. Check the local runtime and weights.".into());}
                }
            },
            "stop"=>{tokio::task::spawn_blocking(stop_speech).await.map_err(|_|"Speech shutdown interrupted.")??;},
            _=>return Err("Unknown speech runtime action.".into()),
        }
        Ok(json!({"supported":true,"python_available":base_python(&root).is_some(),"installed":speech_python(&root).is_some(),"partial":root.join("chatterbox-0.1.7").exists() && speech_python(&root).is_none(),"weights_found":original_weights(&models),"running":speech_running(),"url":SPEECH_URL}))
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
                        Ok(Some(status))=>return Err(portable_install_failure(status.code())),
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
pub fn stop_owned_runtime(){#[cfg(windows)]{let _=windows::stop_speech();let _=windows::stop();}}

#[tauri::command]
pub async fn managed_speech(window:tauri::WebviewWindow,action:String)->Result<Value,String>{
    if window.label()!="settings"{return Err("Speech setup is only available from Settings.".into());}
    #[cfg(windows)] {windows::speech_action(window,&action).await}
    #[cfg(not(windows))] {let _=(window,action);Ok(json!({"supported":false,"python_available":false,"installed":false,"partial":false,"weights_found":false,"running":false,"url":SPEECH_URL}))}
}
