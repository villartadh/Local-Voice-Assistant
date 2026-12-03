import type {Config, LocalSetup} from './contracts';

type OllamaStatus={supported:boolean;installed:boolean;running:boolean;url:string};
type SpeechStatus={supported:boolean;python_available:boolean;installed:boolean;partial:boolean;weights_found:boolean;running:boolean;url:string};
type Download={path?:string};
export type StarterCommand=<T>(name:string,args?:Record<string,unknown>)=>Promise<T>;
const standard='http://127.0.0.1:11434';
const managed='http://127.0.0.1:11435';
const voiceUrl='http://127.0.0.1:18881';
const chat='qwen3:1.7b';
const hasChat=(scan:LocalSetup)=>scan.health.available_models.some(name=>name.toLowerCase()===chat);

export async function setupStarter(initial:Config,spoken:boolean,call:StarterCommand,progress:(step:string)=>void) {
 const draft={...initial,inference_provider:'ollama' as const,chat_model:chat,tts_enabled:false};
 let stage='Check local Ollama';
 const go=(name:string)=>{stage=name;progress(name)};
 const scan=()=>call<LocalSetup>('scan_local_setup',{config:{...draft}});
 try {
  go(stage);
  let found=await scan();
  if(!found.health.ollama_reachable&&draft.ollama_url!==standard){
   const previous=draft.ollama_url;
   draft.ollama_url=standard;
   found=await scan();
   if(!found.health.ollama_reachable)draft.ollama_url=previous;
  }
  if(!found.health.ollama_reachable){
   let ollama=await call<OllamaStatus>('managed_ollama',{action:'status'});
   if(!ollama.supported)throw new Error('Open an existing local Ollama install, then try again.');
   if(!ollama.installed){
    go('Install portable Ollama');
    ollama=await call<OllamaStatus>('managed_ollama',{action:'install'});
   }
   if(!ollama.running){
    go('Start portable Ollama');
    ollama=await call<OllamaStatus>('managed_ollama',{action:'start'});
   }
   if(!ollama.running||ollama.url!==managed)throw new Error('The managed Ollama endpoint was not verified.');
   draft.ollama_url=managed;
   found=await scan();
   if(!found.health.ollama_reachable)throw new Error('Ollama is not responding on its local endpoint.');
  }
  if(!hasChat(found)){
   go('Download Qwen3 1.7B');
   await call('download_model',{id:'qwen-small',config:{...draft}});
  }
  if(!found.health.whisper_file_exists){
   if(found.managed_whisper_path)draft.whisper_model=found.managed_whisper_path;
   else {
    go('Download multilingual Whisper Base');
    const whisper=await call<Download>('download_model',{id:'whisper',config:{...draft}});
    if(!whisper.path)throw new Error('Whisper installed path was not returned.');
    draft.whisper_model=whisper.path;
   }
  }
  go('Verify chat and microphone models');
  found=await scan();
  if(!found.health.ollama_reachable||!hasChat(found)||!found.health.whisper_file_exists)
   throw new Error('Qwen and Whisper must both be detected before setup can finish.');
 } catch(error) {
  const hint=stage==='Install portable Ollama'?' You can open the official Windows Ollama app and try again. Do not change Windows Script Policy.':'';
  throw new Error(stage+': '+String(error)+hint);
 }
 let warning='';
 if(spoken){
  try {
   go('Check Chatterbox speech runtime');
   let speech=await call<SpeechStatus>('managed_speech',{action:'status'});
   if(!speech.supported)throw new Error('The managed speech runtime is not available on this platform.');
   if(speech.partial&&!speech.installed)throw new Error('An incomplete speech installation is present. Review it in Models before using Retry.');
   if(!speech.python_available&&!speech.installed){
    go('Install private Python 3.11');
    speech=await call<SpeechStatus>('managed_speech',{action:'install_python'});
   }
   if(!speech.installed){
    go('Install Chatterbox Original');
    speech=await call<SpeechStatus>('managed_speech',{action:'install'});
   }
   if(!speech.weights_found){
    go('Download Chatterbox Original weights');
    await call('download_model',{id:'chatterbox',config:{...draft}});
   }
   if(!speech.running){
    go('Start local voice output');
    speech=await call<SpeechStatus>('managed_speech',{action:'start'});
   }
   if(!speech.running||speech.url!==voiceUrl)throw new Error('The managed speech endpoint was not verified.');
   draft.tts_provider='chatterbox';draft.tts_url=voiceUrl;draft.voice='default';draft.tts_enabled=true;
   go('Verify voice output');
   if(!(await scan()).health.tts_health_endpoint_ok)throw new Error('The speech service did not pass its local health check.');
  } catch(error) {
   draft.tts_enabled=false;
   warning=stage+': '+String(error)+' Chat and microphone models are ready; voice output remains off.';
  }
 }
 return {draft,warning};
}
