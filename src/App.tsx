import {useEffect,useRef,useState,type FormEvent} from 'react';
import packageInfo from '../package.json';
import {native,command,subscribe,subscribeInspectionReset} from './bridge';
import {applyEvent,emptyTurn,defaultConfig,recentConversationSnapshot,type RecentConversation,replyLanguages,recognitionHint,setupReadiness,selectableLocalModels,hotkeyProfiles,microphoneStatus,knowledgeCompatibility,sourceChunkPage,SOURCE_PAGE_SIZE,type SourceChunkPage,diagnosticAdvice,diagnosticEventLabel,performanceProfiles,durationLabel,type SessionReport,type KnowledgeSearchReport,type InputDevices,type HotkeyStatus,type LocalSetup,type Config,type KnowledgeSource,type Diagnostics,type VoiceEvent} from './contracts';
import {OrderedAudio} from './player';
import {readKnowledgeFile} from './documentImport';
const labels={idle:'Ready to listen',starting:'Opening microphone…',listening:'Listening…',processing:'Transcribing…',thinking:'Thinking…',speaking:'Speaking…',error:'Needs attention'};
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
 const [recent,setRecent]=useState<RecentConversation|null>(null);
 const [recentBusy,setRecentBusy]=useState(false);
 const recentRequest=useRef(0);
 const closeRecent=()=>{recentRequest.current++;setRecent(null);setRecentBusy(false);};
 const showRecent=async()=>{
   if(recent){closeRecent();return;}
   const request=++recentRequest.current,turnId=current.current;
   setRecentBusy(true);setUiError('');
   try{
     const snapshot=recentConversationSnapshot(await command<unknown>('get_recent_conversation'),turnId);
     if(request!==recentRequest.current||turnId!==current.current)return;
     if(!snapshot)throw new Error('Recent conversation changed; try again.');
     setRecent(snapshot);setHistoryOpen(true);
   }catch(e){if(request===recentRequest.current&&turnId===current.current)setUiError(String(e));}
   finally{if(request===recentRequest.current)setRecentBusy(false);}
 };
 const [hotkeys,setHotkeys]=useState<HotkeyStatus|null>(null);
 const [approvalBusy,setApprovalBusy]=useState(false);
 const denyButton=useRef<HTMLButtonElement>(null);
 const messageInput=useRef<HTMLInputElement>(null);
 const previousFocus=useRef<HTMLElement|null>(null);
 const approvalNonce=turn.approval?.nonce;
 useEffect(()=>{
   if(approvalNonce!==undefined){
     previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
     denyButton.current?.focus();
   }else if(previousFocus.current){
     if(document.activeElement===document.body||document.activeElement===null){
       const target=previousFocus.current;
       if(target.isConnected&&!target.matches(':disabled')&&target!==document.body)target.focus();
       else messageInput.current?.focus();
     }
     previousFocus.current=null;
   }
 },[approvalNonce]);
 const submittedApproval=useRef<number|null>(null);
 const playbackReported=useRef<number|null>(null);
 const current=useRef(0);const audio=useRef<HTMLAudioElement|null>(null);const objectURL=useRef<string|null>(null);const settle=useRef<(()=>void)|null>(null);
 const held=useRef<'pointer'|'keyboard'|null>(null);const manualChain=useRef<Promise<void>>(Promise.resolve());const player=useRef<OrderedAudio|null>(null);
 const stop=()=>{audio.current?.pause();audio.current=null;if(objectURL.current)URL.revokeObjectURL(objectURL.current);objectURL.current=null;settle.current?.();settle.current=null;};
 if(!player.current){player.current=new OrderedAudio(async(wav)=>{
   const bytes=Uint8Array.from(atob(wav),c=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));objectURL.current=url;
   const a=new Audio(url);audio.current=a;
   const playTurn=current.current;
   a.onplaying=()=>{if(current.current===playTurn&&playbackReported.current!==playTurn){playbackReported.current=playTurn;void command('report_playback_started',{turn:playTurn}).catch(()=>{});}};
   try{await new Promise<void>((resolve,reject)=>{settle.current=resolve;a.onended=()=>resolve();a.onerror=()=>reject(new Error('Audio decode failed'));a.play().catch(reject);});}
   finally{if(objectURL.current===url){URL.revokeObjectURL(url);objectURL.current=null;audio.current=null;settle.current=null;}}
 },stop,(active,error)=>{setSpeaking(active);setAudioError(error||'');},id=>{void command('report_playback_finished',{turn:id}).catch(()=>{});});}
 useEffect(()=>{
   let cleanup:(()=>void)|undefined;let disposed=false;
   const onEvent=(e:VoiceEvent)=>{
      if(e.turn<current.current)return;
      if(e.turn>current.current||e.kind==='reset'){closeRecent();current.current=e.turn;player.current?.reset(e.turn);setUiError('');submittedApproval.current=null;setApprovalBusy(false);}
      if(e.kind==='approval'){submittedApproval.current=null;setApprovalBusy(false);}
      if(e.kind==='done'){const count=(e.data as {audio_chunks?:number}|null)?.audio_chunks??0;player.current?.finishInput(e.turn,count);}
      if(e.kind==='audio'){const data=e.data as {index:number;wav:string};if(player.current?.enqueue(e.turn,data.index,data.wav)==='limited')setUiError('Audio queue limit reached. Text remains available.');}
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
   <div className={'assistant-panel'+(turn.approval?' has-approval':'')+(recent&&historyOpen?' recent-open':'')}>
     <header className="topbar"><div className="brand"><span className="brand-dot"/><span>Local Assistant</span></div><span className="local-label"><Icon name="shield" size={13}/> {native?'ON DEVICE':'UI PREVIEW'}</span><button aria-label="Settings" className="icon-button" onClick={()=>call('settings')}><Icon name="settings"/></button><button aria-label="Dismiss" className="icon-button" onClick={()=>{closeRecent();void call('dismiss')}}><Icon name="close"/></button></header>
     {!native&&<div className="preview-label">Interface preview — no microphone or AI services connected.</div>}
     <section className="conversation" aria-label="Conversation" aria-live="polite">
       <div className="conversation-heading"><span>Conversation</span><div className="conversation-actions"><button className="subtle" aria-pressed={recent!==null} disabled={recentBusy||speaking||!['idle','error'].includes(turn.phase)||!!turn.approval} onClick={()=>void showRecent()}>{recent?'Current reply':recentBusy?'Loading…':'Recent replies'}</button><button className="subtle" aria-expanded={historyOpen} aria-controls="conversation-messages" onClick={()=>setHistoryOpen(x=>!x)}>{historyOpen?'Collapse':'Expand'}</button></div></div>
       <div id="conversation-messages" className="messages" hidden={!historyOpen} tabIndex={recent&&historyOpen?0:undefined} role={recent?"region":undefined} aria-label={recent?"Recent replies scroll area":undefined}>
         {recent?<div className="recent-conversation" aria-label="Recent completed exchanges"><p className="recent-hint">Up to six completed exchanges from this session. Text stays in memory until cleared or quit; answers may include sensitive details.</p>{recent.exchanges.length===0?<p className="recent-hint">No completed exchanges yet.</p>:recent.exchanges.map((exchange,i)=><div key={i} className="recent-exchange"><div className="message user-message"><span>You</span><p>{exchange.user}</p></div><div className="message assistant-message"><span>Assistant</span><p>{exchange.assistant}</p></div></div>)}</div>:<>
         {!turn.user&&!turn.answer&&<div className="empty-chat"><span className="small-wave"><Icon name="wave" size={24}/></span><h2>How can I help?</h2><p>Hold the microphone or your global shortcut and speak naturally.</p></div>}
         {turn.user&&<div className="message user-message"><span>You</span><p>{turn.user}</p></div>}
         {turn.answer&&<div className="message assistant-message"><span>Assistant</span><p>{turn.answer}</p></div>}
         {turn.tool&&<div className="tool-label">Using {turn.tool.replaceAll('_',' ')}…</div>}{turn.toolOutcome&&<div className="tool-label" aria-live="polite">{tools.find(t=>t[0]===turn.toolOutcome!.name)?.[1]||'Unknown tool'}: {turn.toolOutcome.status==='completed'?'Completed':'Not completed'}</div>}
         {turn.knowledgeRefs.length>0&&<div className="retrieved"><strong>Retrieved sources</strong><small>Search matches, not proof of answer accuracy.</small>{turn.knowledgeRefs.map(r=><div key={JSON.stringify([r.source,r.chunk])}>{r.source} · chunk {r.chunk} · {(r.score*100).toFixed(0)}% similarity</div>)}</div>}</>}
       </div>
     </section>
     {turn.approval&&<div role="dialog" aria-label="Approve local action" aria-describedby="approval-detail approval-expiry" className="approval" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();void vote(false)}}}><strong>Permission required</strong><div className="approval-body" role="region" tabIndex={0} aria-label="Action details"><p id="approval-detail">{turn.approval.description}</p><small id="approval-expiry">Approval applies to this action only. It expires after 60 seconds.</small></div><div className="actions"><button ref={denyButton} disabled={approvalBusy} onClick={()=>void vote(false)}>Deny</button><button disabled={approvalBusy} className="primary" onClick={()=>void vote(true)}>Allow once</button></div></div>}
     {(turn.error||uiError||turn.warning||audioError)&&<div className="notice" role="status">{turn.error||uiError||turn.warning||audioError}{audioError&&<button onClick={()=>player.current?.retry()}>Retry voice</button>}</div>}
     <div className={'orb-zone '+phase}>
       <div className="orb-halo"><div className="orbit first"/><div className="orbit second"/><button className="orb" aria-label="Hold to talk" onPointerDown={e=>{if(e.button===0&&e.isPrimary){e.currentTarget.setPointerCapture(e.pointerId);start('pointer');}}} onPointerUp={e=>{if(e.isPrimary)end('pointer')}} onPointerCancel={()=>end('pointer',true)} onLostPointerCapture={()=>end('pointer',true)} onBlur={()=>end('keyboard',true)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)start('keyboard');}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();end('keyboard');}}}><span className="wave">{[15,29,41,31,19].map((h,i)=><i key={i} style={{height:h+'px',animationDelay:i*110+'ms'}}/>)}</span></button></div>
       <strong className="phase-label" role="status">{labels[phase]}</strong><div className="hint">{hotkeys?.talk_registered?<><kbd>{hotkeys.talk}</kbd> to talk</>:native?'Hold the microphone to talk':'Hold the microphone (preview)'}</div>
       {phase!=='idle'&&<button className="stop-button" onClick={()=>call('cancel_turn')}><Icon name="stop" size={13}/> Stop</button>}
     </div>
     <form className="input-bar" onSubmit={submit}><input ref={messageInput} aria-label="Type a message" placeholder="Or type a message…" value={message} onChange={e=>setMessage(e.target.value)}/><button aria-label="Send message" disabled={!message.trim()} className="send-button"><Icon name="send"/></button></form>
     <div className="footer"><button className="subtle" onClick={()=>{closeRecent();void call('clear_history')}}>Clear conversation</button><span>v{packageInfo.version}</span></div>
   </div>
 </main>
}
function Settings(){
 const [tab,setTab]=useState('Config');
 const contentRef=useRef<HTMLElement>(null);
 useEffect(()=>{if(contentRef.current)contentRef.current.scrollTop=0;},[tab]);
 const [config,setConfig]=useState<Config>(defaultConfig);
 const [loaded,setLoaded]=useState(false);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');const [error,setError]=useState('');
 const [sources,setSources]=useState<KnowledgeSource[]>([]);
 const [inspection,setInspection]=useState<SourceChunkPage|null>(null);
 const inspectionHeading=useRef<HTMLHeadingElement>(null);
 const inspectionTrigger=useRef<HTMLButtonElement|null>(null);
 const inspectionGeneration=useRef(0);
 const resetInspection=()=>{inspectionGeneration.current++;setInspection(null);};
 useEffect(()=>{
   let disposed=false,unlisten:(()=>void)|undefined;
   const reset=()=>{resetInspection();inspectionTrigger.current=null;};
   const visibility=()=>{if(document.hidden)reset();};
   document.addEventListener('visibilitychange',visibility);
   subscribeInspectionReset(reset).then(fn=>{if(disposed)fn();else unlisten=fn;}).catch(()=>{});
   return()=>{disposed=true;document.removeEventListener('visibilitychange',visibility);unlisten?.();};
 },[]);
 useEffect(()=>{if(inspection){inspectionHeading.current?.scrollIntoView({block:'start',inline:'nearest'});inspectionHeading.current?.focus({preventScroll:true});}},[inspection]);
 const [name,setName]=useState('');const [text,setText]=useState('');const importing=useRef(false);
 const [savedModel,setSavedModel]=useState(defaultConfig.embedding_model);
 const [session,setSession]=useState<SessionReport|null>(null);
 const [supportFile,setSupportFile]=useState('');
 const [query,setQuery]=useState('');const [report,setReport]=useState<KnowledgeSearchReport|null>(null);
 const [health,setHealth]=useState<Diagnostics|null>(null);
 const [inventory,setInventory]=useState<LocalSetup|null>(null);
 const [inputs,setInputs]=useState<InputDevices|null>(null);
 const [hotkeys,setHotkeys]=useState<HotkeyStatus|null>(null);
 const [savedProfile,setSavedProfile]=useState(defaultConfig.hotkey_profile);
 useEffect(()=>{Promise.all([command<Config>('get_config'),command<boolean>('get_setup_required')]).then(([c,required])=>{setConfig(c);setSavedProfile(c.hotkey_profile);setSavedModel(c.embedding_model);setLoaded(true);if(required)setTab('Setup')}).catch(e=>setError(String(e)));command<HotkeyStatus>('get_hotkey_status').then(setHotkeys).catch(e=>setError(String(e)));refresh();},[]);
 const refresh=()=>{resetInspection();return command<KnowledgeSource[]>('list_sources').then(setSources).catch(e=>setError(String(e)));};
 const set=<K extends keyof Config>(key:K,value:Config[K])=>{setHealth(null);if(key==='ollama_url')setInventory(null);setConfig(c=>({...c,[key]:value}));};
 const task=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(String(e))}finally{setBusy(false)}};
 const scan=()=>task(async()=>{setHealth(null);setInventory(null);const result=await command<LocalSetup>('scan_local_setup',{config});setInventory(result);setHealth(result.health);setNotice(native?'Scanned draft settings. No changes saved or models downloaded.':'Simulated preview scan. No real services or files were accessed.');});
 const launch=()=>{if(!confirm('Open the packaged Windows model setup console? Model downloads require internet access and your separate confirmation in the console. No services or settings are changed automatically.'))return;void task(async()=>{await command('launch_windows_model_setup');setNotice('Setup console launched. Follow its prompts, then return here and scan again. If PowerShell blocks the script, use the manual instructions; do not disable your security policy.');})};
 const refreshInputs=()=>task(async()=>{setInputs(await command<InputDevices>('list_input_devices'));setNotice(native?'Microphone list refreshed. No recording started.':'Simulated microphone list; no device was accessed.');});
 const save=()=>task(async()=>{await command('set_config',{config});setSavedProfile(config.hotkey_profile);setSavedModel(config.embedding_model);setReport(null);setNotice('Settings saved. Changes apply to your next turn; shortcut changes require quitting and reopening.');});
 const refreshSession=async()=>{setSession(await command<SessionReport>('get_session_report'));};
 const check=()=>task(async()=>{setHealth(null);setHealth(await command<Diagnostics>('diagnostics'));await refreshSession();setNotice('Checked saved settings. AI services are not automatically downloaded.');});
 const clearJournal=()=>{if(confirm('Clear the in-memory diagnostic journal and last service check? Previously exported files are not deleted.'))void task(async()=>{await command('clear_diagnostic_journal');setHealth(null);await refreshSession();setNotice('Diagnostic journal cleared.');})};
 const exportReport=()=>task(async()=>{setSupportFile('');setSupportFile(await command<string>('export_session_report'));setNotice(native?'Created a local support ZIP containing only report.json and its SHA-256 checksum. Nothing was uploaded.':'Simulated export. No support ZIP was created.');});
 const restoreBackup=()=>{if(confirm('Restore the validated previous settings backup? Current settings will be preserved locally, unsaved changes discarded, and any current turn cancelled.'))void task(async()=>{const c=await command<Config>('restore_settings_backup');setConfig(c);setSavedProfile(c.hotkey_profile);setSavedModel(c.embedding_model);setHealth(null);setReport(null);await refreshSession();setNotice('Settings backup restored. Restart the assistant if the shortcut profile changed.');})};
 useEffect(()=>{if((tab==='Diagnostics'||tab==='Performance')&&loaded)void task(refreshSession);},[tab,loaded]);
 const saveAndCheck=()=>task(async()=>{setHealth(null);await command('set_config',{config});setSavedProfile(config.hotkey_profile);setSavedModel(config.embedding_model);setReport(null);setHealth(await command<Diagnostics>('diagnostics'));setNotice('Settings saved and checked. AI services are not automatically downloaded.');});
 const add=()=>{const existing=sources.find(s=>s.name===name.trim());if(existing&&!confirm('Replace the existing source with the same name?'))return;void task(async()=>{resetInspection();setReport(null);try{const count=await command<number>('ingest_source',{name:name.trim(),text,expectedRevision:existing?.revision??null});setNotice('Stored '+count+' chunks.');setName('');setText('');}finally{await refresh();}})};
 const remove=(source:KnowledgeSource)=>{if(confirm('Delete '+source.name+' and all its chunks?'))void task(async()=>{resetInspection();setReport(null);try{await command('delete_source',{name:source.name,revision:source.revision});setNotice('Source deleted.');}finally{await refresh();}})};
 const reindex=(source:KnowledgeSource)=>{if(confirm('Re-index '+source.name+' using the saved embedding model '+savedModel+'? Existing indexed text will be retained.'))void task(async()=>{resetInspection();setReport(null);try{const n=await command<number>('reindex_source',{name:source.name,revision:source.revision});setNotice('Re-indexed '+n+' chunks.');}finally{await refresh();}})};
 const inspect=(source:KnowledgeSource,offset:number)=>task(async()=>{
   const request=++inspectionGeneration.current;
   setInspection(null);
   try{
     const page=sourceChunkPage(await command<unknown>('inspect_source_chunks',{name:source.name,revision:source.revision,offset}),source,offset);
     if(request!==inspectionGeneration.current)return;
     if(!page)throw new Error('Source inspection changed or returned an invalid page; refresh sources and try again.');
     setInspection(page);
   }catch(e){if(request===inspectionGeneration.current){await refresh();throw e;}}
 });
 const changeInspectionPage=(offset:number)=>{
   if(!inspection)return;
   const source=sources.find(s=>s.name===inspection.source&&s.revision===inspection.revision);
   if(source)void inspect(source,offset);
   else {setInspection(null);setError('Source changed; refresh sources and try again.');}
 };
 const closeInspection=()=>{resetInspection();inspectionTrigger.current?.focus();inspectionTrigger.current=null;};
 const search=()=>task(async()=>{setReport(null);setReport(await command<KnowledgeSearchReport>('search_knowledge_preview',{query:query.trim()}));});
 const field=(key:keyof Config,label:string,help:string)=><label className="field" key={key}><span>{label}</span><input disabled={busy||!loaded} value={String(config[key])} onChange={e=>set(key,e.target.value as never)}/><small>{help}</small></label>;
 const readiness=setupReadiness(config,health);
 return <main className="settings-window"><aside className="sidebar"><a className="skip-link" href="#settings-content" onClick={e=>{e.preventDefault();contentRef.current?.focus()}}>Skip to settings content</a><div className="settings-brand"><div className="sidebar-logo"><Icon name="wave" size={25}/></div><div><strong>Local Assistant</strong><small>SETTINGS · v{packageInfo.version}</small></div></div><nav aria-label="Settings sections">{['Setup','Config','Voice & hotkeys','Tools','Knowledge','Performance','Diagnostics'].map(t=><button key={t} disabled={busy||!loaded} className={t===tab?'active':''} aria-current={t===tab?'page':undefined} onClick={()=>{resetInspection();inspectionTrigger.current=null;setTab(t);setHealth(null);setInventory(null);setNotice('');setError('')}}>{t}</button>)}</nav><div className="privacy-card"><Icon name="shield" size={22}/><strong>Local by design</strong><small>Models use loopback only. Sensitive tools require approval.</small></div>{!native&&<a href="/">Back to UI preview</a>}</aside>
 <div className="settings-body"><section id="settings-content" ref={contentRef} tabIndex={-1} aria-labelledby="settings-title" className="settings-content"><header className="settings-header"><div><span className="eyebrow">PERSONALIZE YOUR ASSISTANT</span><h1 id="settings-title">{tab}</h1></div><span className="local-label"><span className="brand-dot"/>{native?'LOCAL':'PREVIEW'}</span></header>
 {tab==='Setup'&&<>
 <div className="setup-intro"><div className="setup-icon"><Icon name="wave" size={30}/></div><div><h2>Get your local assistant ready</h2><p>Connect the models already installed on this computer. Nothing is downloaded or sent to the cloud by these checks.</p></div></div>
 <div className="section-box"><h2>Find models on this PC</h2><p className="description">Scan the current settings and the managed Windows model folder without saving changes, downloading models or launching services.</p><div className="actions"><button className="primary" disabled={busy||!loaded} onClick={scan}>Scan local models</button>{native&&inventory?.health.platform==='windows'&&<button disabled={busy||!loaded} onClick={launch}>Open Windows model setup</button>}</div>
 {inventory&&<><p className="description">{inventory.health.ollama_reachable?'Ollama API responded.':'Ollama API not confirmed. Install and start Ollama locally, then scan again.'}</p><p className="description">{inventory.managed_whisper_path?'Managed Whisper file found (presence only; recognition not tested).':'No managed Whisper file found.'}</p>{inventory.managed_whisper_path&&<><p className="detected-path">{inventory.managed_whisper_path}</p><button disabled={busy||!loaded} onClick={()=>set('whisper_model',inventory.managed_whisper_path!)}>Use detected Whisper file</button></>}</>}
 {!native&&<p className="description">Preview mode cannot launch a setup console or download models.</p>}<p className="description">The Windows console offers individually approved model downloads and checks the pinned Whisper checksum. Ollama and Chatterbox installation remain separate.</p></div>
 <div className="section-box"><h2>1 · Speech recognition</h2>{field('whisper_model','Whisper model path','Full path to a local GGML file. Leave empty if you only want to type.')}<p className="description">Select an existing GGML model or use the managed Windows setup console. A found file is not proof it can transcribe.</p></div>
 <div className="section-box"><h2>2 · Local chat</h2>{field('ollama_url','Ollama URL','Use a literal loopback address.')}<label className="field"><span>Chat model</span><input disabled={busy||!loaded} value={config.chat_model} onChange={e=>set('chat_model',e.target.value)}/><small>Recommended starting point for modest hardware: qwen3:1.7b.</small></label><button disabled={busy||!loaded} onClick={()=>set('chat_model','qwen3:1.7b')}>Use lightweight Qwen3 model</button>{inventory&&selectableLocalModels(inventory.health.available_models).length>0&&<label className="field"><span>Choose an installed model</span><select disabled={busy||!loaded} value={selectableLocalModels(inventory.health.available_models).includes(config.chat_model)?config.chat_model:''} onChange={e=>{if(e.target.value)set('chat_model',e.target.value)}}><option value="">Select a local model…</option>{selectableLocalModels(inventory.health.available_models).map(model=><option key={model} value={model}>{model}</option>)}</select><small>Model tags are detected, but chat compatibility and performance are not tested.</small></label>}<p className="description">Install the selected model using Ollama before checking. For example: <code>ollama pull qwen3:1.7b</code>.</p></div>
 <div className="section-box"><h2>3 · Spoken replies (optional)</h2><label className="toggle-row"><span>Enable spoken responses</span><input type="checkbox" disabled={busy||!loaded} checked={config.tts_enabled} onChange={e=>set('tts_enabled',e.target.checked)}/></label>{field('tts_url','Chatterbox URL','Local speech server; turn off voice output until installed.')}</div>
 <div className="section-box"><h2>4 · Readiness checklist</h2><div className="setup-rows">{readiness.checks.map(item=><div key={item.name} className="toggle-row"><div><strong>{item.name}</strong><small>{item.hint}</small></div><span className={'check-state '+(item.status==='available'?'pass':item.status==='disabled'?'description':'pending')}>{({available:'Available',missing:'Not found',unconfirmed:'Not confirmed',disabled:'Disabled'} as const)[item.status]}</span></div>)}</div>
 {health&&<div className={'notice '+(readiness.textReady?'success':'')}>{readiness.textReady?'Local text chat appears ready.':'Local text chat is not ready yet.'} {readiness.voiceInputReady?'Whisper file found.':'Microphone input still needs a Whisper model.'} {readiness.voiceOutputConfirmed?'TTS health endpoint responded.':'Voice output is not confirmed or is disabled.'} Real speech, playback and hotkey testing are still required.</div>}
 <button className="primary" disabled={busy||!loaded} onClick={saveAndCheck}>{busy?'Checking…':'Save and check services'}</button><button disabled={busy||!loaded} onClick={save}>Save without checking</button><p className="description">You can return to Setup any time. Close Settings to keep the assistant in the system tray. Use your active shortcut to talk, or Show assistant to type.</p></div></>}
 {tab==='Config'&&<><div className="section-box"><h2>Speech recognition</h2>{field('whisper_model','Whisper model path','Full location of ggml-base.bin (or another GGML model).')}<label className="field"><span id="recognition-language-label">Recognition language</span><select aria-labelledby="recognition-language-label" disabled={busy||!loaded} value={config.language} onChange={e=>set('language',e.target.value)}><option value="auto">Auto-detect</option><option value="en">English</option><option value="tl">Filipino / Tagalog</option>{!['auto','en','tl'].includes(config.language)&&<option value={config.language}>Previously configured language</option>}</select></label><p className="description">{recognitionHint(config.whisper_model)}</p><label className="field"><span id="reply-language-label">Reply language</span><select aria-labelledby="reply-language-label" disabled={busy||!loaded} value={config.reply_language} onChange={e=>set('reply_language',e.target.value)}>{replyLanguages.map(language=><option key={language.id} value={language.id}>{language.label}</option>)}</select></label><p className="description">Applies to typed and spoken questions on the next turn after saving. The local chat model may not follow the preference perfectly. Voice output depends on the local TTS model; turn spoken responses off for text-only replies if needed.</p></div><div className="section-box"><h2>Local intelligence</h2>{field('ollama_url','Ollama URL','Literal loopback address only. No cloud model endpoints.')}{field('chat_model','Chat model','Start with qwen3:1.7b or qwen3:4b.')}{field('embedding_model','Embedding model','Re-index sources in Knowledge after switching or updating this model.')}{field('vision_model','Vision model','Only used for explicitly approved screen capture.')}</div><div className="section-box"><h2>Voice output</h2><label className="toggle-row"><span>Enable spoken responses</span><input type="checkbox" disabled={busy||!loaded} checked={config.tts_enabled} onChange={e=>set('tts_enabled',e.target.checked)}/></label>{field('tts_url','Chatterbox URL','Local OpenAI-style speech endpoint.')}{field('voice','Voice','Voice identifier configured on your local server.')}</div><div className="section-box"><h2>Personality</h2><textarea aria-label="System prompt" rows={4} value={config.system_prompt} onChange={e=>set('system_prompt',e.target.value)}/></div></>}
 {tab==='Voice & hotkeys'&&<><div className="section-box"><h2>Microphone</h2><p className="description">Choose the system default or scan and select a named microphone. Nothing is recorded by scanning.</p><button disabled={busy||!loaded} onClick={refreshInputs}>Refresh microphones</button><label className="field"><span>Input device</span><select disabled={busy||!loaded} value={config.microphone_name} onChange={e=>set('microphone_name',e.target.value)}><option value="">System default</option>{config.microphone_name&&!inputs?.devices.some(d=>d.name===config.microphone_name)&&<option value={config.microphone_name} disabled>{config.microphone_name} (not confirmed)</option>}{inputs?.devices.map(d=><option key={d.name} value={d.name} disabled={d.ambiguous}>{d.name}{d.ambiguous?' (ambiguous)':''}</option>)}</select><small>{microphoneStatus(config.microphone_name,inputs)}</small></label><p className="description">A missing or ambiguous named device will stop recording rather than switch microphones. Capture is limited to 60 seconds; lost release or interrupted capture is discarded.</p></div><div className="section-box"><h2>Global shortcuts</h2><label className="field"><span>Shortcut profile</span><select disabled={busy||!loaded} value={config.hotkey_profile} onChange={e=>set('hotkey_profile',e.target.value)}>{hotkeyProfiles.map(p=><option key={p.id} value={p.id}>{p.talk} / {p.dismiss}</option>)}</select><small>Save, quit from the tray, then reopen to register the new profile.</small></label>{hotkeys&&<><p>Active push-to-talk: <kbd>{hotkeys.talk}</kbd> — {hotkeys.talk_registered?'registered':native?'not registered':'preview only'}</p><p>Active dismiss: <kbd>{hotkeys.dismiss}</kbd> — {hotkeys.dismiss_registered?'registered':native?'not registered':'preview only'}</p>{savedProfile!==hotkeys.profile&&<p className="notice">Restart required for saved shortcut profile.</p>}{config.hotkey_profile!==savedProfile&&<p className="description">Shortcut changes are not yet saved.</p>}</>}<p className="description">If registration conflicts with another application, use the on-screen microphone or choose the other profile. Text chat remains available.</p></div><button className="primary" disabled={busy||!loaded} onClick={save}>Save voice settings</button></>}
 {tab==='Tools'&&<><p className="description">Choose what the model may request. Sensitive desktop actions always ask for one-time permission. Disabling and saving a tool revokes permission for subsequent execution and discards pending output.</p><div className="section-box">{tools.map(([key,title,desc])=><label key={key} className="toggle-row"><div><strong>{title}</strong><small>{desc}</small></div><input type="checkbox" checked={!!config.tools[key]} onChange={e=>set('tools',{...config.tools,[key]:e.target.checked})}/></label>)}</div><div className="section-box"><h2>External browsing</h2><label className="toggle-row"><div><strong>Allow browser tool</strong><small>External sites are disabled by default. Opening them can send data outside your PC.</small></div><input type="checkbox" checked={config.allow_browser} onChange={e=>set('allow_browser',e.target.checked)}/></label></div><button className="primary" disabled={busy||!loaded} onClick={save}>Save permissions</button></>}
 {tab==='Knowledge'&&<>
 <p className="description">Your text is embedded locally and indexed in SQLite. Saved embedding model: <strong>{savedModel}</strong>. Search skips sources with mismatched or unverified model fingerprints. Indexed text is stored in plaintext on this PC.</p>
 <div className="section-box"><h2>Add knowledge</h2><label className="field"><span>Source name</span><input disabled={busy} value={name} onChange={e=>setName(e.target.value)} placeholder="Shop price list"/></label><label className="field"><span id="knowledge-text-label">Text</span><textarea aria-labelledby="knowledge-text-label" disabled={busy} rows={5} value={text} onChange={e=>setText(e.target.value)} placeholder="Paste your notes here…"/></label>
 <label className="file-button">Choose text or Word file<input disabled={busy} type="file" accept=".txt,.md,.csv,.json,.docx,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(!f||busy||importing.current)return;if((name.trim()||text.trim())&&!confirm('Replace the current unsaved knowledge draft?'))return;importing.current=true;void task(async()=>{try{const result=await readKnowledgeFile(f);setName(result.name);setText(result.text);setNotice(result.kind==='docx'?'Word body text extracted locally. Review and edit before adding to knowledge; layout, images, headers and other document parts are not imported.':'Text loaded locally. Review and edit before adding to knowledge.');}finally{importing.current=false;}})}}/></label>
 <p className="description">UTF-8 text up to 1 MB or Word DOCX up to 10 MB. Extracted text is limited to 1 MB and 2,048 chunks per source; entire index: 4,096 chunks. No document is indexed until you select Add to knowledge. Replacing a name requires confirmation.</p><button className="primary" disabled={busy||!name.trim()||!text.trim()} onClick={add}>Add to knowledge</button></div>
 <div className="section-box"><h2>Sources <span className="count">{sources.length}</span></h2><button disabled={busy} onClick={()=>void task(async()=>{setReport(null);await refresh()})}>Refresh sources</button>{!sources.length&&<p className="description">No sources yet.</p>}{sources.map(s=><div key={s.name} className="source"><div><strong>{s.name}</strong><small>{s.chunks} chunks · {s.model} · {Math.ceil(s.indexed_bytes/1024)} KB indexed text</small><small>{knowledgeCompatibility(s,savedModel)}</small></div><div className="source-actions"><button disabled={busy} aria-label={'Inspect chunks for '+s.name} onClick={e=>{inspectionTrigger.current=e.currentTarget;void inspect(s,0)}}>Inspect chunks</button><button disabled={busy} onClick={()=>reindex(s)}>Re-index</button><button disabled={busy} className="danger" onClick={()=>remove(s)}>Delete</button></div></div>)}</div>
 {inspection&&<section className="section-box source-inspection" aria-labelledby="source-inspection-title"><div className="inspection-heading"><h2 ref={inspectionHeading} tabIndex={-1} id="source-inspection-title">Stored chunks · {inspection.source}</h2><button disabled={busy} onClick={closeInspection}>Close inspection</button></div><p className="description">Read-only index snapshot. Text can overlap between chunks and is not the original document. No model request or index change. Inspect private text only when appropriate.</p><div className="inspection-pager"><button disabled={busy||inspection.offset===0} onClick={()=>changeInspectionPage(inspection.offset-SOURCE_PAGE_SIZE)}>Previous chunks</button><span role="status" aria-live="polite">Chunks {inspection.offset+1}–{inspection.offset+inspection.chunks.length} of {inspection.total}</span><button disabled={busy||inspection.offset+inspection.chunks.length>=inspection.total} onClick={()=>changeInspectionPage(inspection.offset+SOURCE_PAGE_SIZE)}>Next chunks</button></div>{inspection.chunks.map(c=><article className="stored-chunk" key={c.chunk}><strong>Chunk {c.chunk}</strong><p>{c.text}</p></article>)}</section>}
 <div className="section-box"><h2>Test knowledge search</h2><p className="description">Inspect matches directly without asking the chat model. Uses saved settings.{!native?' Simulated substring search in UI preview.':''}</p><label className="field"><span>Search query</span><input disabled={busy} value={query} onChange={e=>{setQuery(e.target.value);setReport(null)}} placeholder="What is in my notes?"/></label><button className="primary" disabled={busy||!query.trim()} onClick={search}>Search knowledge</button>
 {report&&<div className="search-results"><p className="description">Model: {report.model} · {report.skipped_sources} skipped sources · {report.invalid_chunks} invalid chunks</p>{!report.hits.length&&<p>No matching indexed sources.</p>}{report.hits.map(h=><div className="knowledge-hit" key={JSON.stringify([h.source,h.chunk])}><strong>{h.source} · chunk {h.chunk}</strong><small>{(h.score*100).toFixed(0)}% similarity (not confidence)</small><p>{h.text}</p></div>)}</div>}</div></>}
 {tab==='Performance'&&<>
 <p className="description">Tune local memory and responsiveness without changing your selected AI models. Results depend on your real hardware and services.</p>
 <div className="section-box"><h2>Hardware profile</h2>
 {performanceProfiles.map(p=><label className="performance-option" key={p.id}><input type="radio" name="performance-profile" checked={config.performance_profile===p.id} disabled={busy||!loaded} onChange={()=>set('performance_profile',p.id)}/><div><strong>{p.label}</strong><p>{p.description}</p><small>{p.context.toLocaleString()} context tokens · {p.response} reply tokens · up to {p.threads} Whisper threads · {p.cache?'One cached Whisper model':'No Whisper cache'} · Ollama: {p.keepAlive}</small></div></label>)}
 <button className="primary" disabled={busy||!loaded} onClick={save}>Save performance profile</button><p className="description">Applies to the next turn. Speech is capped by the profile's chunk and encoded-audio budgets; text remains available if speech reaches its limit.</p></div>
 <div className="section-box"><h2>Recent latency measurements</h2><button disabled={busy} onClick={()=>void task(refreshSession)}>Refresh measurements</button>
 <p className="description">{native?'Monotonic timings from real turns in this running session.':'UI preview only — measurements, if displayed, are simulated.'} Voice timings start on release; typed timings start on submission. Audio-ready is not playback-started. Backend completion excludes the remaining playback time; emitted audio completion measures only the audio actually queued.</p>
 {!session?.latency_samples.length&&<p>No measurements yet. Speak or type a message, then refresh.</p>}
 {session&&[...session.latency_samples].reverse().map(m=><div className="latency-card" key={m.turn}><div className="toggle-row"><strong>Turn {m.turn} · {m.mode}</strong><small>Backend: {m.outcome}</small></div>
 {([['Release to transcript',m.release_to_transcript_ms],['First response token',m.request_to_first_token_ms],['Chat generation incl. tools',m.chat_generation_ms],['First audio ready',m.request_to_audio_ready_ms],['First playback started',m.request_to_playback_ms],['Emitted audio finished',m.request_to_playback_finished_ms],['Backend complete',m.request_to_backend_done_ms]] as const).map(([label,value])=><div className="latency-row" key={label}><span>{label}</span><strong>{durationLabel(value)}</strong></div>)}
 <p className="description">Whisper cache: {m.whisper_cache_hit===null?'not measured':m.whisper_cache_hit?'hit':'miss'} · {m.audio_chunks} audio chunks ready{m.speech_limited?' · Speech limited':''}</p></div>)}
 <p className="description">No measured RAM/VRAM benchmark on this PC is implied. These figures are included in sanitized support exports.</p></div></>}
 {tab==='Diagnostics'&&<>
 <p className="description">Check saved local services and inspect the current application session. No microphone activation, inference, downloads, or external upload.</p>
 <div className="section-box"><h2>Service checks</h2><button className="primary" disabled={busy||!loaded} onClick={check}>{busy?'Checking…':'Check services'}</button>
 {health&&<div className="diagnostic-list">{[['Whisper model file',health.whisper_file_exists],['Ollama API',health.ollama_reachable],['TTS health endpoint',health.tts_health_endpoint_ok],['Loopback policy',health.strict_loopback]].map(([k,v])=><div className="toggle-row" key={String(k)}><span>{k}</span><span className={v?'pass':'pending'}>{v?'Available':'Not confirmed'}</span></div>)}<p>Installed models: {health.available_models.join(', ')||'None confirmed'}</p><small>Version {health.version} · {health.platform}. A reachable service is not full interactive UAT.</small></div>}
 {session&&<><h3>Suggested next steps</h3><ul className="diagnostic-advice">{diagnosticAdvice(session).map(a=><li key={a}>{a}</li>)}</ul></>}</div>
 <div className="section-box"><h2>Settings recovery</h2>{session?<><div className="toggle-row"><span>Current settings</span><strong>{session.config.current}</strong></div><div className="toggle-row"><span>Previous settings backup</span><strong>{session.config.backup}</strong></div><button disabled={busy||session.config.backup!=='valid'} onClick={restoreBackup}>Restore settings backup</button><p className="description">Backups are validated before use. Restoring preserves the prior settings file, never modifies your knowledge database, and does not automatically start services.</p></>:<p className="description">Recovery state not checked.</p>}</div>
 <div className="section-box"><h2>Hotkeys</h2>{hotkeys?<><p><kbd>{hotkeys.talk}</kbd> — {hotkeys.talk_registered?'registered':'not confirmed'}</p><p><kbd>{hotkeys.dismiss}</kbd> — {hotkeys.dismiss_registered?'registered':'not confirmed'}</p></>:<p>Registration not confirmed.</p>}</div>
 <div className="section-box"><h2>Local diagnostic journal</h2><p className="description">Up to 256 structural events in memory. No prompts, transcripts, audio, screenshots, paths, document names, model names or raw errors are recorded. Restart clears the session. Manual device acceptance: <strong>PENDING</strong>.</p>
 <div className="actions"><button disabled={busy} onClick={()=>void task(refreshSession)}>Refresh journal</button><button disabled={busy} onClick={clearJournal}>Clear journal</button><button className="primary" disabled={busy||!session} onClick={exportReport}>Export support ZIP</button></div>
 {supportFile&&<p className="detected-path">{supportFile}</p>}
 {session&&<><p className="description">{session.events.length} events · {session.discarded_events} older events discarded · {Math.round(session.elapsed_ms/1000)}s since start</p><div className="journal-list">{[...session.events].reverse().map(e=><div className="journal-row" key={e.sequence}><span>{diagnosticEventLabel(e.code)}</span><small>+{(e.elapsed_ms/1000).toFixed(1)}s{e.turn?' · turn '+e.turn:''}</small></div>)}</div></>}
 <p className="description">Archive contains a JSON summary and SHA-256 checksum. Review before sharing. No files are sent automatically.</p></div></>}
 </section><div className="settings-footer">{(notice||error)&&<div role="status" className={'settings-status notice '+(error?'error':'success')}>{error||notice}</div>}{tab==='Config'&&<div className="save-actions"><button className="primary" disabled={!loaded||busy} onClick={save}>Save settings</button></div>}</div></div></main>
}
export default function App(){return new URLSearchParams(window.location.search).has('settings')?<Settings/>:<Orb/>}
