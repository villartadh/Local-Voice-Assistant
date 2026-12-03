import {useEffect,useRef,useState,type FormEvent} from 'react';
import packageInfo from '../package.json';
import {native,command,subscribe,subscribeDownloads} from './bridge';
import {lightweightPreset,applyEvent,emptyTurn,defaultConfig,setupReadiness,modelInstalled,selectableLocalModels,hotkeyProfiles,microphoneStatus,knowledgeCompatibility,type KnowledgeSearchReport,type InputDevices,type HotkeyStatus,type LocalSetup,type Config,type KnowledgeSource,type Diagnostics,type RuntimeDiagnosticCounts,type VoiceEvent} from './contracts';
import {setupStarter} from './starter-setup';
import {OrderedAudio} from './player';
import {decodeKnowledgeText,MAX_KNOWLEDGE_BYTES} from './knowledge-import';
import {decodeDocx,MAX_DOCX_BYTES} from './docx-import';
const MAX_PDF_BYTES=5_000_000;
const labels={idle:'Ready to listen',starting:'Opening microphone…',listening:'Listening…','wake-listening':'Listening for Hey Jarvis (up to 8s)…','wake-extended':'Listening for Hey Jarvis (up to 30s)…','wake-continuous':'Listening for Hey Jarvis (up to 5 min)…','wake-followup':'Wake phrase recognized — say your command…',processing:'Transcribing…',thinking:'Thinking…',speaking:'Speaking…',error:'Needs attention'};
const tools=[
 ['current_time','Current time','Get today’s date and time.'],
 ['search_knowledge','Knowledge search','Search the documents you added on this device.'],
 ['read_clipboard','Read clipboard','Ask permission before reading copied text.'],
 ['take_screenshot','Screen analysis','Ask permission before capturing the primary display.'],
 ['running_apps','Running apps','Ask permission before listing visible apps.'],
 ['open_url','Open website','Ask permission before opening an external website.']
];
function Icon({name,size=18}:{name:string;size?:number}){
 const paths:Record<string,React.ReactNode>={mic:<><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0014 0v-2M12 19v3m-4 0h8"/></>,settings:<><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10l2 2M19 5l-2 2M7 17l-2 2"/><circle cx="12" cy="12" r="8"/></>,close:<path d="M6 6l12 12M18 6L6 18"/>,send:<path d="M3 3l18 9-18 9 4-9-4-9zm4 9h14"/>,shield:<><path d="M12 2l8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/></>,stop:<rect x="6" y="6" width="12" height="12" rx="2"/>,wave:<path d="M2 12h3l3-7 4 14 4-14 3 7h3"/>};
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]||paths.wave}</svg>
}
function Orb(){
 const [turn,setTurn]=useState(emptyTurn);
 const [speaking,setSpeaking]=useState(false);
 const [audioError,setAudioError]=useState('');
 const [message,setMessage]=useState('');
 const [uiError,setUiError]=useState('');
 const [historyOpen,setHistoryOpen]=useState(true);
 const [hotkeys,setHotkeys]=useState<HotkeyStatus|null>(null);
 const [approvalBusy,setApprovalBusy]=useState(false);
 const submittedApproval=useRef<number|null>(null);
 const current=useRef(0);const audio=useRef<HTMLAudioElement|null>(null);const objectURL=useRef<string|null>(null);const settle=useRef<(()=>void)|null>(null);
 const held=useRef<'pointer'|'keyboard'|null>(null);const manualChain=useRef<Promise<void>>(Promise.resolve());const player=useRef<OrderedAudio|null>(null);
 const stop=()=>{audio.current?.pause();audio.current=null;if(objectURL.current)URL.revokeObjectURL(objectURL.current);objectURL.current=null;settle.current?.();settle.current=null;};
 if(!player.current){player.current=new OrderedAudio(async(wav)=>{
   const bytes=Uint8Array.from(atob(wav),c=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));objectURL.current=url;
   const a=new Audio(url);audio.current=a;
   try{await new Promise<void>((resolve,reject)=>{settle.current=resolve;a.onended=()=>resolve();a.onerror=()=>reject(new Error('Audio decode failed'));a.play().catch(reject);});}
   finally{if(objectURL.current===url){URL.revokeObjectURL(url);objectURL.current=null;audio.current=null;settle.current=null;}}
 },stop,(active,error)=>{setSpeaking(active);setAudioError(error||'');});}
 useEffect(()=>{
   let cleanup:(()=>void)|undefined;let disposed=false;
   const onEvent=(e:VoiceEvent)=>{
      if(e.turn<current.current)return;
      if(e.turn>current.current||e.kind==='reset'){current.current=e.turn;player.current?.reset(e.turn);setUiError('');submittedApproval.current=null;setApprovalBusy(false);}
      if(e.kind==='approval'){submittedApproval.current=null;setApprovalBusy(false);}
      if(e.kind==='audio'){const data=e.data as {index:number;wav:string};player.current?.enqueue(e.turn,data.index,data.wav);}
      if(e.kind==='error')player.current?.reset(e.turn);
      setTurn(state=>applyEvent(state,e));
   };
   subscribe(onEvent).then(unlisten=>{if(disposed)unlisten();else cleanup=unlisten;});
   command<HotkeyStatus>('get_hotkey_status').then(value=>{if(!disposed)setHotkeys(value)}).catch(()=>{});
   const blur=()=>{if(held.current){held.current=null;manualChain.current=manualChain.current.then(()=>command('cancel_recording')).catch(e=>{if(!disposed)setUiError(String(e))})}};
   const hidden=()=>{if(document.hidden)blur();};
   window.addEventListener('blur',blur);document.addEventListener('visibilitychange',hidden);
   return()=>{disposed=true;window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',hidden);blur();cleanup?.();stop()};
 },[]);
 const call=async(name:string,args?:Record<string,unknown>)=>{try{await command(name,args);}catch(e){setUiError(String(e));}};
 const manual=(name:string)=>{manualChain.current=manualChain.current.then(()=>call(name));};
 const vote=async(allow:boolean)=>{
   const approval=turn.approval;if(!approval||submittedApproval.current===approval.nonce)return;
   const turnId=turn.id;submittedApproval.current=approval.nonce;setApprovalBusy(true);
   try{await command('approve',{turn:turnId,nonce:approval.nonce,allow});}
   catch(e){if(current.current===turnId){setUiError(String(e));submittedApproval.current=null;setApprovalBusy(false);}}
 };
 const start=(source:'pointer'|'keyboard')=>{if(!held.current){held.current=source;manual('start_recording');}};
 const end=(source:'pointer'|'keyboard',cancel=false)=>{if(held.current===source){held.current=null;manual(cancel?'cancel_recording':'stop_recording');}};
 const submit=(e:FormEvent)=>{e.preventDefault();const text=message.trim();if(text){setMessage('');void call('send_text',{text});}};
 const phase=speaking?'speaking':turn.phase;
 return <main className={'orb-shell '+(!native?'preview-shell':'')}>
   <div className="assistant-panel">
     <header className="topbar"><div className="brand"><span className="brand-dot"/><span>Local Assistant</span></div><span className="local-label"><Icon name="shield" size={13}/> {native?'ON DEVICE':'UI PREVIEW'}</span><button aria-label="Settings" className="icon-button" onClick={()=>call('settings')}><Icon name="settings"/></button><button aria-label="Dismiss" className="icon-button" onClick={()=>call('dismiss')}><Icon name="close"/></button></header>
     {!native&&<div className="preview-label">Interface preview — no microphone or AI services connected.</div>}
     <section className="conversation" aria-live="polite">
       <div className="conversation-heading"><span>Conversation</span><button className="subtle" onClick={()=>setHistoryOpen(x=>!x)}>{historyOpen?'Collapse':'Expand'}</button></div>
       {historyOpen&&<div className="messages">
         {!turn.user&&!turn.answer&&<div className="empty-chat"><span className="small-wave"><Icon name="wave" size={24}/></span><h2>How can I help?</h2><p>Hold the microphone or your global shortcut and speak naturally.</p></div>}
         {turn.user&&<div className="message user-message"><span>You</span><p>{turn.user}</p></div>}
         {turn.answer&&<div className="message assistant-message"><span>Assistant</span><p>{turn.answer}</p></div>}
         {turn.tool&&<div className="tool-label">Using {turn.tool.replaceAll('_',' ')}…</div>}{turn.toolOutcome&&<div className="tool-label" aria-live="polite">{tools.find(t=>t[0]===turn.toolOutcome!.name)?.[1]||'Unknown tool'}: {turn.toolOutcome.status==='completed'?'Completed':'Not completed'}</div>}
         {turn.knowledgeRefs.length>0&&<div className="retrieved"><strong>Retrieved sources</strong><small>Search matches, not proof of answer accuracy.</small>{turn.knowledgeRefs.map(r=><div key={JSON.stringify([r.source,r.chunk])}>{r.source} · chunk {r.chunk} · {(r.score*100).toFixed(0)}% similarity</div>)}</div>}
       </div>}
     </section>
     {turn.approval&&<div role="dialog" aria-label="Approve local action" className="approval"><strong>Permission required</strong><p>{turn.approval.description}</p><small>Approval applies to this action only. It expires after 60 seconds.</small><div className="actions"><button disabled={approvalBusy} onClick={()=>void vote(false)}>Deny</button><button disabled={approvalBusy} className="primary" onClick={()=>void vote(true)}>Allow once</button></div></div>}
     {(turn.error||uiError||turn.warning||audioError)&&<div className="notice" role="status">{turn.error||uiError||turn.warning||audioError}{audioError&&<button onClick={()=>player.current?.retry()}>Retry voice</button>}</div>}
     <div className={'orb-zone '+phase}>
       <div className="orb-halo"><div className="orbit first"/><div className="orbit second"/><button className="orb" aria-label="Hold to talk" onPointerDown={e=>{if(e.button===0&&e.isPrimary){e.currentTarget.setPointerCapture(e.pointerId);start('pointer');}}} onPointerUp={e=>{if(e.isPrimary)end('pointer')}} onPointerCancel={()=>end('pointer',true)} onLostPointerCapture={()=>end('pointer',true)} onBlur={()=>end('keyboard',true)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)start('keyboard');}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();end('keyboard');}}}><span className="wave">{[15,29,41,31,19].map((h,i)=><i key={i} style={{height:h+'px',animationDelay:i*110+'ms'}}/>)}</span></button></div>
       <strong className="phase-label">{labels[phase]}</strong><div className="hint">{hotkeys?.talk_registered?<><kbd>{hotkeys.talk}</kbd> to talk</>:native?'Hold the microphone to talk':'Hold the microphone (preview)'}</div>
       {phase==='idle'&&<button className="stop-button" disabled={!native} onClick={()=>call('arm_wake_once',{extended:false})} title="Opens the microphone for up to eight seconds; say Hey Jarvis followed by a command.">Hey Jarvis · listen once (up to 8s)</button>}
       {phase==='idle'&&native&&<button className="stop-button" onClick={()=>call('arm_wake_once',{extended:true})} title="One explicit session, microphone open for up to 30 seconds; stops after first speech candidate.">Hands-free wait (30s)</button>}
       {phase==='idle'&&native&&<button className="stop-button" onClick={()=>call('arm_wake_once',{continuous:true})} title="Experimental Windows only. Say Hey Jarvis alone, then wait for the command prompt. Waits up to five minutes for the phrase, then allows one eight-second command.">Wake session (5 min · beta)</button>}
       {phase!=='idle'&&<button className="stop-button" onClick={()=>call('cancel_turn')}><Icon name="stop" size={13}/> Stop</button>}
     </div>
     <form className="input-bar" onSubmit={submit}><input aria-label="Type a message" placeholder="Or type a message…" value={message} onChange={e=>setMessage(e.target.value)}/><button aria-label="Send message" disabled={!message.trim()} className="send-button"><Icon name="send"/></button></form>
     <div className="footer"><button className="subtle" onClick={()=>call('clear_history')}>Clear conversation</button><span>v{packageInfo.version}</span></div>
   </div>
 </main>
}
function Settings(){
 const [tab,setTab]=useState('Config');
 const content=useRef<HTMLElement>(null);
 const [downloading,setDownloading]=useState('');
 const [progress,setProgress]=useState({completed:0,total:0});
 const [downloaded,setDownloaded]=useState<Record<string,string>>({});
 const [stopping,setStopping]=useState(false);
 const [speechStatus,setSpeechStatus]=useState<{supported:boolean;python_available:boolean;installed:boolean;partial:boolean;weights_found:boolean;running:boolean;url:string}|null>(null);
 const [runtimeStatus,setRuntimeStatus]=useState<{supported:boolean;installed:boolean;running:boolean;url:string;version?:string}|null>(null);
 useEffect(()=>{content.current?.scrollTo(0,0)},[tab]);
 useEffect(()=>{let dispose=false;let off:(()=>void)|undefined;subscribeDownloads(p=>setProgress(p)).then(f=>{if(dispose)f();else off=f});return()=>{dispose=true;off?.()}},[]);

 const [config,setConfig]=useState<Config>(defaultConfig);
 const [loaded,setLoaded]=useState(false);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');const [error,setError]=useState('');
 const [sources,setSources]=useState<KnowledgeSource[]>([]);
 const [name,setName]=useState('');const [text,setText]=useState('');
 const [savedModel,setSavedModel]=useState(defaultConfig.embedding_model);
 const [query,setQuery]=useState('');const [report,setReport]=useState<KnowledgeSearchReport|null>(null);
 const [health,setHealth]=useState<Diagnostics|null>(null);
 const [counts,setCounts]=useState<RuntimeDiagnosticCounts|null>(null);
 const [inventory,setInventory]=useState<LocalSetup|null>(null);
 const [inputs,setInputs]=useState<InputDevices|null>(null);
 const [hotkeys,setHotkeys]=useState<HotkeyStatus|null>(null);
 const [savedProfile,setSavedProfile]=useState(defaultConfig.hotkey_profile);
 useEffect(()=>{Promise.all([command<Config>('get_config'),command<boolean>('get_setup_required')]).then(([c,required])=>{setConfig(c);setSavedProfile(c.hotkey_profile);setSavedModel(c.embedding_model);setLoaded(true);if(required)setTab('Setup')}).catch(e=>setError(String(e)));command<HotkeyStatus>('get_hotkey_status').then(setHotkeys).catch(e=>setError(String(e)));refresh();},[]);
 const refresh=()=>command<KnowledgeSource[]>('list_sources').then(setSources).catch(e=>setError(String(e)));
 const set=<K extends keyof Config>(key:K,value:Config[K])=>{setHealth(null);if(key==='ollama_url')setInventory(null);setConfig(c=>({...c,[key]:value}));};
 const lightweight=()=>{if(!confirm('Apply the lightweight draft? This selects Qwen3 1.7B, Ollama and Kokoro at http://127.0.0.1:8880 with voice af_heart. Install and start the services separately. Other settings are retained. Nothing is saved until you choose Save.'))return;setHealth(null);setInventory(null);setNotice('Lightweight draft applied. Check the local speech URL and installed models before saving.');setConfig(lightweightPreset);};
 const task=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(String(e))}finally{setBusy(false)}};
 const [starterVoice,setStarterVoice]=useState(false);
 const starter=()=>{if(!native||busy||!loaded)return;
  const speech=starterVoice?' Include one voice output: Chatterbox Original and, if needed, a private Python 3.11 environment.':' Spoken output stays off; replies are text.';
  if(!confirm('Set up Qwen3 1.7B, multilingual Whisper Base and portable Ollama if no local Ollama is reachable? Existing models are reused. This can use several GB of storage and Internet data.'+speech+' Keep Ollama cloud features disabled. No settings are saved until you choose Save and check services.'))return;
  void task(async()=>{const result=await setupStarter(config,starterVoice,command,step=>setNotice(step+'…'));
   setConfig(result.draft);setHealth(null);setInventory(null);setTab('Setup');
   setNotice('Review the selected models, then choose Save and check services.');
   if(result.warning)setError(result.warning);
  });
 };
 const scan=()=>task(async()=>{setHealth(null);setInventory(null);const result=await command<LocalSetup>('scan_local_setup',{config});setInventory(result);setHealth(result.health);setNotice(native?'Scanned draft settings. No changes saved or models downloaded.':'Simulated preview scan. No real services or files were accessed.');});
 const catalog=[
  ['whisper','Whisper Base','Speech recognition · ~148 MB','Hugging Face · pinned checksum'],
  ['qwen-small','Qwen3 1.7B','Lightweight chat','Ollama · running local service required'],
  ['qwen-large','Qwen3 4B','Higher-capacity chat','Ollama · running local service required'],
  ['embedding','Nomic Embed Text','Knowledge search','Ollama · running local service required'],
  ['vision','LLaVA','Optional screen analysis','Ollama · several GB'],
  ['chatterbox-nano','Chatterbox Nano','Lightweight CPU voice · ~2 GB','Native weight download · Python runtime for playback'],
  ['chatterbox-turbo','Chatterbox Turbo','Faster voice · ~3.2 GB','Native weight download · Python runtime for playback'],
  ['chatterbox','Chatterbox Original','Voice output weights · Windows','Native weight download · Python runtime for playback'],
  ['kokoro','Kokoro CPU','Voice output container · Windows','Docker Desktop required'],
 ];
 const download=async(id:string,title:string)=>{
  if(!confirm('Download '+title+'? This uses internet bandwidth and disk space. No conversation, recording or document data is included. If using Ollama, confirm its cloud features are disabled. Services are not installed or started automatically.'))return;
  setDownloading(id);setStopping(false);setProgress({completed:0,total:0});
  await task(async()=>{const result=await command<{message:string;path?:string}>('download_model',{id,config});
    setDownloaded(d=>({...d,[id]:result.message}));
    setInventory(null);
    if(id==='whisper'&&result.path)set('whisper_model',result.path);
    setNotice(result.message+(id==='whisper'?' Path selected in draft; save settings to use it.':''));
  });
  setDownloading('');setStopping(false);
  content.current?.scrollTo(0,0);
 };
 const ollamaModels:Record<string,{tag:string;key:'chat_model'|'embedding_model'|'vision_model'}>={
  'qwen-small':{tag:'qwen3:1.7b',key:'chat_model'},'qwen-large':{tag:'qwen3:4b',key:'chat_model'},
  embedding:{tag:'nomic-embed-text',key:'embedding_model'},vision:{tag:'llava',key:'vision_model'}
 };
 const installed=(id:string)=>!!inventory&&!!ollamaModels[id]&&modelInstalled(ollamaModels[id].tag,inventory.health.available_models);
 const useModel=(id:string)=>{
  const model=ollamaModels[id];
  if(model){set(model.key,model.tag);setNotice('Selected '+model.tag+' in draft settings. Save to apply.');}
  else if(id==='whisper'&&inventory?.managed_whisper_path){set('whisper_model',inventory.managed_whisper_path);setNotice('Whisper path selected in draft settings. Save to apply.');}
 };
 const stopWaiting=async()=>{setStopping(true);try{await command('stop_model_wait')}catch(e){setError(String(e));setStopping(false)}};
 const runtimeAction=(action:string)=>{
  if(action==='install'&&!confirm('Download and install the pinned portable Ollama runtime in your local app-data folder? This may require several GB of storage. No administrator access or startup changes.'))return;
  if(action==='start'&&!confirm('Start Jarvis-managed Ollama on loopback port 11435? Cloud features are disabled. The local endpoint will be selected in draft settings.'))return;
  void task(async()=>{const status=await command<{supported:boolean;installed:boolean;running:boolean;url:string;version?:string}>('managed_ollama',{action});setRuntimeStatus(status);
   if(!status.supported){setNotice('Portable Ollama is Windows-only.');return;}
   if(action==='start'&&status.running){set('ollama_url',status.url);setNotice('Portable Ollama is ready. The local endpoint is selected in draft settings; save to apply.');}
   else setNotice(action==='install'?'Portable runtime installed. Start it to download chat models.':action==='stop'?'Jarvis-managed runtime stopped.':'Runtime status refreshed.');
  });
 };
 const speechAction=(action:string)=>{
  if(action==='install_python'&&!confirm('Install the official Python Install Manager if needed and download a private 64-bit Python 3.11 runtime? No system-wide Python replacement or PATH changes are requested. Incomplete files are retained on retry.'))return;
  if(action==='install'&&!confirm('Install the pinned CPU Chatterbox Original speech environment? Requires Python 3.11, internet access and several GB of disk space. This does not start speech services.'))return;
  if(action==='retry'&&!confirm('Retry speech installation? The incomplete environment will be renamed and retained, and a fresh copy will be downloaded. This requires additional disk space.'))return;
  if(action==='start'&&!confirm('Start local Chatterbox Original with its built-in voice? The endpoint will be selected in draft settings. No internet model downloads are permitted while running.'))return;
  void task(async()=>{const status=await command<{supported:boolean;python_available:boolean;installed:boolean;partial:boolean;weights_found:boolean;running:boolean;url:string}>('managed_speech',{action});setSpeechStatus(status);
   if(action==='start'&&status.running){set('tts_url',status.url);set('tts_provider','chatterbox');set('voice','default');set('tts_enabled',true);setNotice('Speech server ready; model loads on first request. Save settings to use the local endpoint.');return;}
   if(action==='stop'){setNotice('Managed speech stopped. Saved settings are unchanged.');return;}
   setNotice(!status.supported?'Speech setup is Windows-only.':status.installed?'Speech environment installed. Service launch and voice generation are separate.':status.partial?'Incomplete installation; retry preserves existing files.':status.python_available?'Python 3.11 found. You can install the speech environment.':'Python 3.11 not found. Install it here first.');
  });
 };
 const refreshInputs=()=>task(async()=>{setInputs(await command<InputDevices>('list_input_devices'));setNotice(native?'Microphone list refreshed. No recording started.':'Simulated microphone list; no device was accessed.');});
 const save=()=>task(async()=>{await command('set_config',{config});setSavedProfile(config.hotkey_profile);setSavedModel(config.embedding_model);setReport(null);setNotice('Settings saved. Changes apply to your next turn; shortcut changes require quitting and reopening.');});
 const check=()=>task(async()=>{setHealth(null);setHealth(await command<Diagnostics>('diagnostics'));setNotice('Checked saved settings. AI services are not automatically downloaded.');});
 const saveAndCheck=()=>task(async()=>{setHealth(null);await command('set_config',{config});setSavedProfile(config.hotkey_profile);setSavedModel(config.embedding_model);setReport(null);setHealth(await command<Diagnostics>('diagnostics'));setNotice('Settings saved and checked. AI services are not automatically downloaded.');});
 const add=()=>{const existing=sources.find(s=>s.name===name.trim());if(existing&&!confirm('Replace the existing source with the same name?'))return;void task(async()=>{setReport(null);try{const count=await command<number>('ingest_source',{name:name.trim(),text,expectedRevision:existing?.revision??null});setNotice('Stored '+count+' chunks.');setName('');setText('');}finally{await refresh();}})};
 const remove=(source:KnowledgeSource)=>{if(confirm('Delete '+source.name+' and all its chunks?'))void task(async()=>{setReport(null);try{await command('delete_source',{name:source.name,revision:source.revision});setNotice('Source deleted.');}finally{await refresh();}})};
 const reindex=(source:KnowledgeSource)=>{if(confirm('Re-index '+source.name+' using the saved embedding model '+savedModel+'? Existing indexed text will be retained.'))void task(async()=>{setReport(null);try{const n=await command<number>('reindex_source',{name:source.name,revision:source.revision});setNotice('Re-indexed '+n+' chunks.');}finally{await refresh();}})};
 const search=()=>task(async()=>{setReport(null);setReport(await command<KnowledgeSearchReport>('search_knowledge_preview',{query:query.trim()}));});
 const field=(key:keyof Config,label:string,help:string)=><label className="field" key={key}><span>{label}</span><input disabled={busy||!loaded} value={String(config[key])} onChange={e=>set(key,e.target.value as never)}/><small>{help}</small></label>;
 const readiness=setupReadiness(config,health);
 return <main className="settings-window"><aside className="sidebar"><div className="settings-brand"><div className="sidebar-logo"><Icon name="wave" size={25}/></div><div><strong>Local Assistant</strong><small>SETTINGS · v{packageInfo.version}</small></div></div><nav>{['Setup','Models','Config','Voice & hotkeys','Tools','Knowledge','Diagnostics'].map(t=><button key={t} disabled={busy||!loaded} className={t===tab?'active':''} onClick={()=>{setTab(t);setHealth(null);setInventory(null);setNotice('');setError('')}}>{t}</button>)}</nav><div className="privacy-card"><Icon name="shield" size={22}/><strong>Local by design</strong><small>AI runs locally. Model downloads use the internet. Sensitive tools require approval.</small></div>{!native&&<a href="/">Back to UI preview</a>}</aside>
 <section ref={content} className="settings-content"><header className="settings-header"><div><span className="eyebrow">PERSONALIZE YOUR ASSISTANT</span><h1>{tab}</h1></div><span className="local-label"><span className="brand-dot"/>{native?'LOCAL':'PREVIEW'}</span></header>
 {(notice||error)&&<div role="status" className={error?'notice error':'notice success'}>{error||notice}</div>}
 {tab==='Setup'&&<>
 <div className="setup-intro"><div className="setup-icon"><Icon name="wave" size={30}/></div><div><h2>Get your local assistant ready</h2><p>Connect the models already installed on this computer. Nothing is downloaded or sent to the cloud by these checks.</p></div></div>
 {native&&<div className="section-box"><h2>Recommended Windows setup</h2><p className="description">Set up just the models needed for local chat and microphone input. Existing models are reused.</p><label><input type="checkbox" checked={starterVoice} disabled={busy||!loaded} onChange={e=>setStarterVoice(e.target.checked)}/> Include spoken replies (Chatterbox Original)</label><div className="actions"><button className="primary" disabled={busy||!loaded} onClick={starter}>Set up recommended models</button></div></div>}
 <div className="section-box"><h2>Find models on this PC</h2><p className="description">Scan the current settings and the managed Windows model folder without saving changes, downloading models or launching services.</p><div className="actions"><button className="primary" disabled={busy||!loaded} onClick={scan}>Scan local models</button><button disabled={busy||!loaded} onClick={()=>setTab('Models')}>Download models</button></div>
 {inventory&&<><p className="description">{inventory.health.ollama_reachable?'Ollama API responded.':'Ollama API not confirmed. Install and start Ollama locally, then scan again.'}</p><p className="description">{inventory.managed_whisper_path?'Managed Whisper file found (presence only; recognition not tested).':'No managed Whisper file found.'}</p>{inventory.managed_whisper_path&&<><p className="detected-path">{inventory.managed_whisper_path}</p><button disabled={busy||!loaded} onClick={()=>set('whisper_model',inventory.managed_whisper_path!)}>Use detected Whisper file</button></>}</>}
 {!native&&<p className="description">Preview mode cannot download models.</p>}<p className="description">Download models in the Models tab. Ollama and speech runtime installation remain separate.</p></div>
 <div className="section-box"><h2>Performance preset</h2><p className="description">Lightweight local chat and speech for modest hardware. Requires a running Ollama service and separately installed Kokoro-compatible server. Existing microphone, Whisper, knowledge and privacy settings are retained. Actual latency depends on your hardware.</p><button disabled={busy||!loaded} onClick={lightweight}>Apply lightweight preset</button><small>Draft only. Spoken response enablement remains unchanged.</small></div>
 <div className="section-box"><h2>1 · Speech recognition</h2>{field('whisper_model','Whisper model path','Full path to a local GGML file. Leave empty if you only want to type.')}<p className="description">Select an existing GGML model or download Whisper from Models. A found file is not proof it can transcribe.</p></div>
 <div className="section-box"><h2>2 · Local chat</h2>{config.inference_provider==='openai-local'&&<p className="description">Optional text-only inference is selected in Config. Ollama settings below are retained for switching back; the checklist checks its local model catalog, not live conversation.</p>}{field('ollama_url','Ollama URL','Use a literal loopback address.')}<label className="field"><span>Chat model</span><input disabled={busy||!loaded} value={config.chat_model} onChange={e=>set('chat_model',e.target.value)}/><small>Recommended starting point for modest hardware: qwen3:1.7b.</small></label><button disabled={busy||!loaded} onClick={()=>set('chat_model','qwen3:1.7b')}>Use lightweight Qwen3 model</button>{inventory&&selectableLocalModels(inventory.health.available_models).length>0&&<label className="field"><span>Choose an installed model</span><select disabled={busy||!loaded} value={selectableLocalModels(inventory.health.available_models).includes(config.chat_model)?config.chat_model:''} onChange={e=>{if(e.target.value)set('chat_model',e.target.value)}}><option value="">Select a local model…</option>{selectableLocalModels(inventory.health.available_models).map(model=><option key={model} value={model}>{model}</option>)}</select><small>Model tags are detected, but chat compatibility and performance are not tested.</small></label>}<p className="description">Install the selected model using Ollama before checking. For example: <code>ollama pull qwen3:1.7b</code>.</p></div>
 <div className="section-box"><h2>3 · Spoken replies (optional)</h2><label className="toggle-row"><span>Enable spoken responses</span><input type="checkbox" disabled={busy||!loaded} checked={config.tts_enabled} onChange={e=>set('tts_enabled',e.target.checked)}/></label><label className="field"><span>Speech provider</span><select value={config.tts_provider} disabled={busy||!loaded} onChange={e=>set('tts_provider',e.target.value as Config['tts_provider'])}><option value="chatterbox">Chatterbox (default)</option><option value="kokoro">Kokoro-compatible (optional)</option></select></label>{field('tts_url','Speech server URL','Local speech server; turn off voice output until installed.')}{field('voice','Voice','Voice identifier configured on your local server.')}</div>
 <div className="section-box"><h2>4 · Readiness checklist</h2><div className="setup-rows">{readiness.checks.map(item=><div key={item.name} className="toggle-row"><div><strong>{item.name}</strong><small>{item.hint}</small></div><span className={'check-state '+(item.status==='available'?'pass':item.status==='disabled'?'description':'pending')}>{({available:'Available',missing:'Not found',unconfirmed:'Not confirmed',disabled:'Disabled'} as const)[item.status]}</span></div>)}</div>
 {health&&<div className={'notice '+(readiness.textReady?'success':'')}>{readiness.textReady?'Local text chat appears ready.':'Local text chat is not ready yet.'} {readiness.voiceInputReady?'Whisper file found.':'Microphone input still needs a Whisper model.'} {readiness.voiceOutputConfirmed?'TTS health endpoint responded.':'Voice output is not confirmed or is disabled.'} Real speech, playback and hotkey testing are still required.</div>}
 <button className="primary" disabled={busy||!loaded} onClick={saveAndCheck}>{busy?'Checking…':'Save and check services'}</button><button disabled={busy||!loaded} onClick={save}>Save without checking</button><p className="description">You can return to Setup any time. Close Settings to keep the assistant in the system tray. Use your active shortcut to talk, or Show assistant to type.</p></div></>}
 {tab==='Models'&&<>
 <div className="section-box"><h2>Model downloads</h2><p className="description">Download individual models without opening a console. Internet access and enough free storage are required. Ollama must be running; keep cloud features disabled. Speech weights can be downloaded before the runtime is installed. Downloads never start automatically.</p>
 {!native&&<p className="description">UI preview — downloads are not performed.</p>}
 <button disabled={busy||!loaded} onClick={scan}>Refresh installed models</button>
 <div className="section-box"><h2>Portable Ollama runtime (Windows)</h2><p className="description">Optional app-managed installation, separate from existing Ollama. Starts only on request; uses loopback port 11435 and disables cloud features.</p>
 <button disabled={busy||!loaded} onClick={()=>runtimeAction('status')}>Check runtime</button>
 {runtimeStatus&&<p className="description">{!runtimeStatus.supported?'Not supported on this platform.':runtimeStatus.running?'Managed process running':runtimeStatus.installed?'Portable runtime installed':'Portable runtime not installed'}</p>}
 <div className="actions"><button disabled={busy||!loaded||runtimeStatus?.supported===false} onClick={()=>runtimeAction('install')}>Install portable Ollama</button><button disabled={busy||!loaded||!runtimeStatus?.installed||runtimeStatus.running} onClick={()=>runtimeAction('start')}>Start</button><button disabled={busy||!loaded||!runtimeStatus?.running} onClick={()=>runtimeAction('stop')}>Stop</button></div>
 </div>
 <div className="section-box"><h2>Chatterbox Original runtime (Windows)</h2><p className="description">Optional CPU environment using an existing 64-bit Python 3.11 installation. This installs the speech dependencies, not the model weights or a running service.</p>
 <button disabled={busy||!loaded} onClick={()=>speechAction('status')}>Check speech runtime</button>
 {speechStatus&&<p className="description">{!speechStatus.supported?'Not supported on this platform.':speechStatus.running?'Managed speech process running':speechStatus.installed?'Speech environment installed':speechStatus.partial?'Incomplete installation; retry preserves existing files':speechStatus.python_available?'Python 3.11 found':'Python 3.11 not found'}</p>}
 {speechStatus?.supported&&speechStatus.python_available===false&&<button disabled={busy||!loaded} onClick={()=>speechAction('install_python')}>Install Python 3.11 runtime</button>}
 <button disabled={busy||!loaded||speechStatus?.supported===false||speechStatus?.installed||speechStatus?.python_available===false} onClick={()=>speechAction(speechStatus?.partial?'retry':'install')}>{speechStatus?.partial?'Retry Chatterbox installation':'Install Chatterbox Original runtime'}</button>
 <p className="description">{speechStatus?.weights_found?'Original weight files found (inference not verified).':'Download Chatterbox Original weights, then check speech runtime.'}</p>
 <div className="actions"><button disabled={busy||!loaded||!speechStatus?.installed||!speechStatus.weights_found||speechStatus.running} onClick={()=>speechAction('start')}>Start speech</button><button disabled={busy||!loaded||!speechStatus?.running} onClick={()=>speechAction('stop')}>Stop speech</button></div></div>
 {inventory&&<p className="description">Ollama: {inventory.health.ollama_reachable?'reachable':'not confirmed'} · Whisper: {inventory.managed_whisper_path?'file found (not verified)':'not found'}</p>}</div>
 {catalog.map(([id,title,description,requirement],index)=><div className="section-box model-card" key={id}>{[0,1,5].includes(index)&&<div className="eyebrow model-group">{index===0?'Speech recognition':index===1?'Local intelligence':'Voice output'}</div>}<div className="model-heading"><div><h2>{title} {(id==='qwen-small'||id==='chatterbox-nano')&&<span className="model-recommended">Recommended</span>}</h2><p>{description}</p><small>{requirement}</small></div><button className="primary" disabled={busy||!loaded} onClick={()=>void download(id,title)}>{downloading===id?'Downloading…':downloaded[id]?'Download again':'Download'}</button></div>
 {downloading===id&&<div role="status"><progress aria-label={title+' download progress'} max={progress.total||undefined} value={progress.total?progress.completed:undefined}/><small>{progress.total?Math.round(progress.completed/progress.total*100)+'% of current file or layer':'Downloading or verifying…'}</small>{id!=='kokoro'&&<button disabled={stopping} onClick={()=>void stopWaiting()}>{stopping?'Stopping…':ollamaModels[id]?'Stop waiting':'Cancel download'}</button>}</div>}
 {downloaded[id]&&<p className="pass">{downloaded[id]}</p>}
 {installed(id)&&<p className="pass">Installed tag detected</p>}
 {(installed(id)||(downloaded[id]&&ollamaModels[id])||(id==='whisper'&&inventory?.managed_whisper_path))&&<button disabled={busy||!loaded} onClick={()=>useModel(id)}>Use {title}</button>}

 </div>)}
 <div className="sticky-actions model-actions"><button disabled={busy||!loaded} onClick={()=>setTab('Config')}>Configure models</button><button className="primary" disabled={busy||!loaded} onClick={save}>Save settings</button></div>
 </>}
 {tab==='Config'&&<><div className="section-box"><h2>Speech recognition</h2>{field('whisper_model','Whisper model path','Full location of ggml-base.bin (or another GGML model).')}<label className="field"><span>Language</span><select value={config.language} onChange={e=>set('language',e.target.value)}><option value="auto">Auto-detect</option><option value="en">English</option><option value="tl">Filipino / Tagalog</option></select></label></div><div className="section-box"><h2>Local intelligence</h2><label className="field"><span>Inference provider</span><select disabled={busy||!loaded} value={config.inference_provider} onChange={e=>set('inference_provider',e.target.value as Config['inference_provider'])}><option value="ollama">Ollama (default)</option><option value="openai-local">Local OpenAI-compatible (text only)</option></select></label>{config.inference_provider==='openai-local'&&<>{field('inference_url','Local inference URL','Literal loopback HTTP address only.')}{field('inference_model','Local inference model','Exact server model identifier. Tool, vision and knowledge actions are disabled in this mode.')}<p className="description">No automatic fallback. The readiness check lists models only; live conversation is not verified.</p></>}{field('ollama_url','Ollama URL','Literal loopback address only. No cloud model endpoints.')}{field('chat_model','Chat model','Start with qwen3:1.7b or qwen3:4b.')}{field('embedding_model','Embedding model','Re-index sources in Knowledge after switching or updating this model.')}{field('vision_model','Vision model','Only used for explicitly approved screen capture.')}</div><div className="section-box"><h2>Voice output</h2><label className="toggle-row"><span>Enable spoken responses</span><input type="checkbox" disabled={busy||!loaded} checked={config.tts_enabled} onChange={e=>set('tts_enabled',e.target.checked)}/></label><label className="field"><span>Speech provider</span><select value={config.tts_provider} disabled={busy||!loaded} onChange={e=>set('tts_provider',e.target.value as Config['tts_provider'])}><option value="chatterbox">Chatterbox (default)</option><option value="kokoro">Kokoro-compatible (optional)</option></select></label>{field('tts_url','Speech server URL','Local OpenAI-style speech endpoint.')}{field('voice','Voice','Voice identifier configured on your local server.')}</div><div className="section-box"><h2>Personality</h2><textarea aria-label="System prompt" rows={4} value={config.system_prompt} onChange={e=>set('system_prompt',e.target.value)}/></div><div className="sticky-actions"><button className="primary" disabled={!loaded||busy} onClick={save}>Save settings</button></div></>}
 {tab==='Voice & hotkeys'&&<><div className="section-box"><h2>Microphone</h2><p className="description">Choose the system default or scan and select a named microphone. Nothing is recorded by scanning.</p><button disabled={busy||!loaded} onClick={refreshInputs}>Refresh microphones</button><label className="field"><span>Input device</span><select disabled={busy||!loaded} value={config.microphone_name} onChange={e=>set('microphone_name',e.target.value)}><option value="">System default</option>{config.microphone_name&&!inputs?.devices.some(d=>d.name===config.microphone_name)&&<option value={config.microphone_name} disabled>{config.microphone_name} (not confirmed)</option>}{inputs?.devices.map(d=><option key={d.name} value={d.name} disabled={d.ambiguous}>{d.name}{d.ambiguous?' (ambiguous)':''}</option>)}</select><small>{microphoneStatus(config.microphone_name,inputs)}</small></label><p className="description">A missing or ambiguous named device will stop recording rather than switch microphones. Capture is limited to 60 seconds; lost release or interrupted capture is discarded.</p></div><div className="section-box"><h2>Global shortcuts</h2><label className="field"><span>Shortcut profile</span><select disabled={busy||!loaded} value={config.hotkey_profile} onChange={e=>set('hotkey_profile',e.target.value)}>{hotkeyProfiles.map(p=><option key={p.id} value={p.id}>{p.talk} / {p.dismiss}</option>)}</select><small>Save, quit from the tray, then reopen to register the new profile.</small></label>{hotkeys&&<><p>Active push-to-talk: <kbd>{hotkeys.talk}</kbd> — {hotkeys.talk_registered?'registered':native?'not registered':'preview only'}</p><p>Active dismiss: <kbd>{hotkeys.dismiss}</kbd> — {hotkeys.dismiss_registered?'registered':native?'not registered':'preview only'}</p>{savedProfile!==hotkeys.profile&&<p className="notice">Restart required for saved shortcut profile.</p>}{config.hotkey_profile!==savedProfile&&<p className="description">Shortcut changes are not yet saved.</p>}</>}<p className="description">If registration conflicts with another application, use the on-screen microphone or choose the other profile. Text chat remains available.</p></div><button className="primary" disabled={busy||!loaded} onClick={save}>Save voice settings</button></>}
 {tab==='Tools'&&<><p className="description">Choose what the model may request. Sensitive desktop actions always ask for one-time permission. Disabling and saving a tool revokes permission for subsequent execution and discards pending output.</p><div className="section-box">{tools.map(([key,title,desc])=><label key={key} className="toggle-row"><div><strong>{title}</strong><small>{desc}</small></div><input type="checkbox" checked={!!config.tools[key]} onChange={e=>set('tools',{...config.tools,[key]:e.target.checked})}/></label>)}</div><div className="section-box"><h2>External browsing</h2><label className="toggle-row"><div><strong>Allow browser tool</strong><small>External sites are disabled by default. Opening them can send data outside your PC.</small></div><input type="checkbox" checked={config.allow_browser} onChange={e=>set('allow_browser',e.target.checked)}/></label></div><button className="primary" disabled={busy||!loaded} onClick={save}>Save permissions</button></>}
 {tab==='Knowledge'&&<>
 <p className="description">Your text is embedded locally and indexed in SQLite. Saved embedding model: <strong>{savedModel}</strong>. Search skips sources with mismatched or unverified model fingerprints. Indexed text is stored in plaintext on this PC.</p>
 <div className="section-box"><h2>Add knowledge</h2><label className="field"><span>Source name</span><input disabled={busy} value={name} onChange={e=>setName(e.target.value)} placeholder="Shop price list"/></label><label className="field"><span>Text</span><textarea disabled={busy} rows={5} value={text} onChange={e=>setText(e.target.value)} placeholder="Paste your notes here…"/></label>
 <label className="file-button">Choose a text, Word or PDF file<input disabled={busy||!loaded} type="file" accept=".txt,.md,.csv,.json,.docx,.pdf,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;e.target.value='';void task(async()=>{const word=f.name.toLowerCase().endsWith('.docx'),pdf=f.name.toLowerCase().endsWith('.pdf');if(f.size>(pdf?MAX_PDF_BYTES:word?MAX_DOCX_BYTES:MAX_KNOWLEDGE_BYTES))throw new Error('File exceeds supported size limit');const bytes=new Uint8Array(await f.arrayBuffer());const content=pdf?await (await import('./pdf-import')).decodePdf(bytes):word?decodeDocx(bytes):decodeKnowledgeText(bytes);setName(f.name);setText(content);setNotice('Text loaded for review. Select Add to knowledge to index it.');});}}/></label><p className="description">UTF-8 or BOM-marked UTF-16 text up to 1 MB, or DOCX/PDF up to 5 MB (text only; PDFs up to 100 pages, no OCR). Review before adding.</p>
 <p className="description">UTF-8 text only, up to 1 MB and 2,048 chunks per source. Entire index: 4,096 chunks. Replacing a name requires confirmation.</p><button className="primary" disabled={busy||!name.trim()||!text.trim()} onClick={add}>Add to knowledge</button></div>
 <div className="section-box"><h2>Sources <span className="count">{sources.length}</span></h2><button disabled={busy} onClick={()=>void task(async()=>{setReport(null);await refresh()})}>Refresh sources</button>{!sources.length&&<p className="description">No sources yet.</p>}{sources.map(s=><div key={s.name} className="source"><div><strong>{s.name}</strong><small>{s.chunks} chunks · {s.model} · {Math.ceil(s.indexed_bytes/1024)} KB indexed text</small><small>{knowledgeCompatibility(s,savedModel)}</small></div><div className="source-actions"><button disabled={busy} onClick={()=>reindex(s)}>Re-index</button><button disabled={busy} className="danger" onClick={()=>remove(s)}>Delete</button></div></div>)}</div>
 <div className="section-box"><h2>Test knowledge search</h2><p className="description">Inspect matches directly without asking the chat model. Uses saved settings.{!native?' Simulated substring search in UI preview.':''}</p><label className="field"><span>Search query</span><input disabled={busy} value={query} onChange={e=>{setQuery(e.target.value);setReport(null)}} placeholder="What is in my notes?"/></label><button className="primary" disabled={busy||!query.trim()} onClick={search}>Search knowledge</button>
 {report&&<div className="search-results"><p className="description">Model: {report.model} · {report.skipped_sources} skipped sources · {report.invalid_chunks} invalid chunks</p>{!report.hits.length&&<p>No matching indexed sources.</p>}{report.hits.map(h=><div className="knowledge-hit" key={JSON.stringify([h.source,h.chunk])}><strong>{h.source} · chunk {h.chunk}</strong><small>{(h.score*100).toFixed(0)}% similarity (not confidence)</small><p>{h.text}</p></div>)}</div>}</div></>}
 {tab==='Diagnostics'&&<><div className="section-box"><h2>Runtime event counts</h2><p className="description">{native?'Current app process only.':'Simulated preview — no native runtime connected.'} No recordings, transcripts, document text or tool details are retained. Event counts are not unique turns or physical test results.</p><button disabled={busy||!loaded} onClick={()=>void task(async()=>{setCounts(null);setCounts(await command<RuntimeDiagnosticCounts>('runtime_diagnostic_counts'));})}>Refresh runtime counts</button>{counts&&<div className="diagnostic-list">{([['Reset events',counts.resets],['Completed events',counts.completed],['Error events',counts.errors],['Warning events',counts.warnings],['Approval requests',counts.approvals],['Audio chunks produced',counts.audio_chunks]]).map(([label,value])=><div className="toggle-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>}</div><p className="description">Check your configured local services before recording. Results contain no audio, transcripts, clipboard contents or document text.</p><button className="primary" disabled={busy||!loaded} onClick={check}>{busy?'Checking…':'Check services'}</button>{health&&<div className="section-box diagnostic-list"><h2>Service checks</h2>{[['Whisper model file',health.whisper_file_exists],['Ollama API',health.ollama_reachable],...(config.inference_provider==='openai-local'?[['Local inference catalog',health.inference_catalog_ok]]:[]),['TTS health endpoint',health.tts_health_endpoint_ok],['Loopback policy',health.strict_loopback]].map(([k,v])=><div className="toggle-row" key={String(k)}><span>{k}</span><span className={v?'pass':'pending'}>{v?'Available':'Not confirmed'}</span></div>)}<p>Installed Ollama models: {health.available_models.join(', ')||'None confirmed'}</p>{config.inference_provider==='openai-local'&&<p>Optional provider models: {health.inference_models?.join(', ')||'None confirmed'}</p>}<small>Version {health.version} · {health.platform}. A reachable service is not full interactive UAT.</small></div>}<div className="section-box"><h2>Hotkeys</h2>{hotkeys?<><p><kbd>{hotkeys.talk}</kbd> — {hotkeys.talk_registered?'registered':'not confirmed'}</p><p><kbd>{hotkeys.dismiss}</kbd> — {hotkeys.dismiss_registered?'registered':'not confirmed'}</p></>:<p>Registration not confirmed.</p>}</div></>}

 </section></main>
}
export default function App(){return new URLSearchParams(window.location.search).has('settings')?<Settings/>:<Orb/>}
