export type Config = {
 whisper_model:string;language:string;reply_language:string;microphone_name:string;hotkey_profile:string;performance_profile:string;ollama_url:string;chat_model:string;embedding_model:string;vision_model:string;
 tts_url:string;voice:string;tts_enabled:boolean;system_prompt:string;tools:Record<string,boolean>;allow_browser:boolean;
}
export const replyLanguages=[
 {id:'model_default',label:'Model default (unchanged)'},
 {id:'match_input',label:'Match my input language'},
 {id:'en',label:'English'},
 {id:'fil',label:'Filipino / Tagalog'},
 {id:'ceb',label:'Cebuano / Bisaya'}
] as const;
export function isReplyLanguage(value:unknown):boolean {
 return replyLanguages.some(language=>language.id===value);
}
export function recognitionHint(model:string):string {
 const englishOnly=/\.en(?:-[^/\\]+)?\.bin$/i.test(model);
 return englishOnly?'This filename suggests an English-only Whisper model. Choose a multilingual GGML model for Filipino; for Cebuano try multilingual Auto-detect or typed input.':'Use a multilingual GGML model for Filipino. Cebuano recognition is best effort with Auto-detect or typed input; no dedicated Cebuano recognition mode.';
}
export type KnowledgeSource={name:string;chunks:number;model:string;revision:number;model_digest:string;dimensions:number;indexed_bytes:number};
export const SOURCE_PAGE_SIZE=8;
export type StoredChunk={chunk:number;text:string};
export type SourceChunkPage={source:string;revision:number;offset:number;total:number;chunks:StoredChunk[]};
/** Only the expected revision/page and bounded text enter the settings view. */
export function sourceChunkPage(value:unknown,source:KnowledgeSource,offset:number):SourceChunkPage|null {
 if(!Number.isSafeInteger(source.revision)||source.revision<=0||!Number.isSafeInteger(source.chunks)||source.chunks<1||source.chunks>2048||!Number.isSafeInteger(offset)||offset<0||offset%SOURCE_PAGE_SIZE!==0||offset>=source.chunks||!value||typeof value!=='object')return null;
 const page=value as Partial<SourceChunkPage>;
 if(page.source!==source.name||page.revision!==source.revision||page.offset!==offset||page.total!==source.chunks||!Array.isArray(page.chunks)||page.chunks.length!==Math.min(SOURCE_PAGE_SIZE,source.chunks-offset))return null;
 const encoder=new TextEncoder();
 const chunks:StoredChunk[]=[];
 for(let i=0;i<page.chunks.length;i++){
  const c=page.chunks[i];
  if(!c||c.chunk!==offset+i+1||typeof c.text!=='string'||!c.text.trim()||c.text.includes('\0')||encoder.encode(c.text).length>2048||Array.from(c.text).length>512)return null;
  chunks.push({chunk:c.chunk,text:c.text});
 }
 return {source:source.name,revision:source.revision,offset,total:source.chunks,chunks};
}
/** Synthetic preview matches the core's Unicode/sentence-boundary chunking. */
export function splitKnowledgeChunks(text:string):string[]{
 const chars=Array.from(text),out:string[]=[];
 for(let start=0;start<chars.length;){
  const hard=Math.min(start+512,chars.length);
  let end=hard;
  if(hard<chars.length){
   for(let i=hard-1;i>=start+350;i--)if(['.','!','?','\n'].includes(chars[i])){end=i+1;break;}
  }
  const chunk=chars.slice(start,end).join('').trim();
  if(chunk)out.push(chunk);
  if(end===chars.length)break;
  start=end-64;
 }
 return out;
}
export type KnowledgeRef={source:string;chunk:number;score:number};
export type KnowledgeHit=KnowledgeRef&{text:string};
export type KnowledgeSearchReport={model:string;hits:KnowledgeHit[];skipped_sources:number;invalid_chunks:number};
export function knowledgeCompatibility(source:KnowledgeSource,model:string):string {
 if(!source.model_digest||!source.dimensions)return 'Legacy index — re-index required';
 if(!modelInstalled(model,[source.model]))return 'Different model — re-index required';
 return 'Indexed · fingerprint checked during search';
}
export type Diagnostics={whisper_file_exists:boolean;ollama_reachable:boolean;available_models:string[];tts_health_endpoint_ok:boolean;version:string;platform:string;strict_loopback:boolean};
export type InputDevices={default_name:string|null;devices:{name:string;ambiguous:boolean}[]};
export type HotkeyStatus={profile:string;talk:string;dismiss:string;talk_registered:boolean;dismiss_registered:boolean};
export const hotkeyProfiles=[
 {id:'ctrl-alt-z-x',talk:'Ctrl+Alt+Z',dismiss:'Ctrl+Alt+X'},
 {id:'ctrl-alt-f9-f10',talk:'Ctrl+Alt+F9',dismiss:'Ctrl+Alt+F10'}
];
export function microphoneStatus(name:string,inputs:InputDevices|null):string {
 if(!inputs)return 'Not checked';
 if(!name)return inputs.default_name?'Windows/system default: '+inputs.default_name:'No default microphone available';
 const device=inputs.devices.find(d=>d.name===name);
 return !device?'Selected microphone not found':device.ambiguous?'Selected microphone name is ambiguous':'Selected microphone found';
}
export type LocalSetup={health:Diagnostics;managed_whisper_path:string|null};
export function selectableLocalModels(models:string[]):string[] {
 return [...new Set(models.filter(name=>{
  const value=name.trim().toLowerCase();
  return value && !value.includes('://') && !value.endsWith(':cloud') && !value.endsWith('-cloud') && !/\s/.test(value);
 }))].sort();
}
export type VoiceEvent={turn:number;kind:string;data:unknown};
export type Approval={nonce:number;tool:string;description:string};
export type ToolOutcome={name:string;status:'completed'|'not_completed'};
export const defaultConfig:Config={
 whisper_model:'',language:'auto',reply_language:'model_default',microphone_name:'',hotkey_profile:'ctrl-alt-z-x',performance_profile:'balanced',ollama_url:'http://127.0.0.1:11434',chat_model:'qwen3:4b',embedding_model:'nomic-embed-text',
 vision_model:'llava',tts_url:'http://127.0.0.1:8000',voice:'default',tts_enabled:true,
 system_prompt:'You are a helpful private local voice assistant. Give concise spoken answers.',
 tools:{current_time:true,search_knowledge:true,read_clipboard:false,take_screenshot:false,open_url:false,running_apps:false},allow_browser:false
};
export const RECENT_EXCHANGE_LIMIT=6;
export type RecentExchange={user:string;assistant:string};
export type RecentConversation={turn:number;exchanges:RecentExchange[]};
// An explicit snapshot belongs only to the currently visible turn. Reject
// malformed/oversized or stale data rather than showing an old private reply.
export function recentConversationSnapshot(value:unknown,currentTurn:number):RecentConversation|null {
 if(typeof value!=='object'||value===null)return null;
 const candidate=value as Partial<RecentConversation>;
 if(!Number.isSafeInteger(candidate.turn)||candidate.turn!==currentTurn||!Array.isArray(candidate.exchanges)||candidate.exchanges.length>RECENT_EXCHANGE_LIMIT)return null;
 const encoder=new TextEncoder();
 const exchanges:RecentExchange[]=[];
 for(const pair of candidate.exchanges){
  if(!pair||typeof pair.user!=='string'||typeof pair.assistant!=='string'||!pair.user.trim()||!pair.assistant.trim()||encoder.encode(pair.user).length>12000||encoder.encode(pair.assistant).length>32000)return null;
  exchanges.push({user:pair.user,assistant:pair.assistant});
 }
 return {turn:currentTurn,exchanges};
}
export type Phase='idle'|'starting'|'listening'|'processing'|'thinking'|'speaking'|'error';
export type Turn={id:number;phase:Phase;user:string;answer:string;error:string;warning:string;tool:string;toolOutcome:ToolOutcome|null;knowledgeRefs:KnowledgeRef[];approval:Approval|null;done:boolean};
export const emptyTurn=(id=0):Turn=>({id,phase:'idle',user:'',answer:'',error:'',warning:'',tool:'',toolOutcome:null,knowledgeRefs:[],approval:null,done:false});
export function applyEvent(state:Turn,event:VoiceEvent):Turn{
 if(event.turn<state.id)return state;
 if(event.kind==='reset')return emptyTurn(event.turn);
 const next=event.turn>state.id?emptyTurn(event.turn):state;
 switch(event.kind){
 case 'state':return {...next,phase:event.data as Phase};
 case 'user':return {...next,user:String(event.data)};
 case 'token':return {...next,answer:next.answer+String(event.data)};
 case 'error':return {...next,error:String(event.data),phase:'error',done:true,tool:'',approval:null};
 case 'warning':return {...next,warning:String(event.data)};
 case 'tool':return {...next,tool:String(event.data),toolOutcome:null};
 case 'tool_result':return {...next,tool:'',toolOutcome:event.data as ToolOutcome};
 case 'knowledge_refs':{
  const refs=new Map(next.knowledgeRefs.map(r=>[JSON.stringify([r.source,r.chunk]),r]));
  for(const ref of event.data as KnowledgeRef[])refs.set(JSON.stringify([ref.source,ref.chunk]),ref);
  return {...next,knowledgeRefs:[...refs.values()].slice(0,15)};
 }
 case 'approval':return {...next,approval:event.data as Approval};
 case 'approval_closed':return next.approval?.nonce===event.data?{...next,approval:null}:next;
 case 'done':return {...next,done:true,tool:'',approval:null,phase:'idle'};
 default:return next;
 }
}

// Ollama reports untagged model names with the default :latest suffix. Never
// accept a different installed tag as evidence that the configured model exists.
export function modelInstalled(name:string,models:string[]):boolean {
 const normalize=(value:string)=>{const v=value.trim();return v && !v.slice(v.lastIndexOf('/')+1).includes(':')?v+':latest':v};
 const wanted=normalize(name);
 return !!wanted && models.some(model=>normalize(model)===wanted);
}
export type Readiness='available'|'missing'|'unconfirmed'|'disabled';
export function setupReadiness(config:Config,health:Diagnostics|null) {
 const model=(name:string):Readiness=>!health?.ollama_reachable?'unconfirmed':modelInstalled(name,health.available_models)?'available':'missing';
 const file:Readiness=!config.whisper_model.trim()?'missing':!health?'unconfirmed':health.whisper_file_exists?'available':'missing';
 const checks:{name:string;status:Readiness;hint:string}[]=[
  {name:'Whisper model file',status:file,hint:'Needed for microphone input. Text chat can still work.'},
  {name:'Ollama API',status:!health?'unconfirmed':health.ollama_reachable?'available':'missing',hint:'Required for local conversation.'},
  {name:'Chat model',status:model(config.chat_model),hint:config.chat_model},
  {name:'Embedding model',status:config.tools.search_knowledge?model(config.embedding_model):'disabled',hint:'Required for knowledge search only.'},
  {name:'Vision model',status:config.tools.take_screenshot?model(config.vision_model):'disabled',hint:'Required for approved screenshot analysis only.'},
  {name:'Chatterbox health endpoint',status:!config.tts_enabled?'disabled':health?.tts_health_endpoint_ok?'available':'unconfirmed',hint:'Needed for voice output. Turn it off to use text-only replies.'}
 ];
 return {checks,textReady:health?.ollama_reachable===true&&model(config.chat_model)==='available',voiceInputReady:file==='available',voiceOutputConfirmed:config.tts_enabled&&health?.tts_health_endpoint_ok===true};
}

export type SettingsFileState='missing'|'valid'|'invalid'|'unreadable';
export type SessionProbe={
 whisper_file_present:boolean;ollama_api:boolean;chat_tag:boolean|null;embedding_tag:boolean|null;vision_tag:boolean|null;tts_health:boolean|null;
};
export const diagnosticLabels={
 session_started:'Session started',config_missing:'Settings not found',config_loaded:'Settings loaded',config_invalid:'Settings invalid or unreadable',
 config_saved:'Settings saved',config_recovered:'Settings backup restored',hotkeys_ready:'Global shortcuts registered',hotkey_unavailable:'A global shortcut could not register',
 turn_reset:'Turn reset or cancelled',capture_starting:'Opening microphone',listening:'Listening',processing:'Processing speech',thinking:'Local model processing',
 turn_complete:'Turn completed',turn_error:'Turn failed',turn_warning:'Turn warning',tool_started:'Tool requested',tool_completed:'Tool completed',tool_not_completed:'Tool not completed',
 approval_requested:'Permission requested',approval_closed:'Permission closed',service_check:'Saved services checked',journal_cleared:'Journal cleared'
} as const;
export type DiagnosticCode=keyof typeof diagnosticLabels;
export type DiagnosticEntry={sequence:number;elapsed_ms:number;turn:number;code:DiagnosticCode};
export type SessionReport={schema:1;version:string;platform:string;manual_uat:'PENDING';config:{current:SettingsFileState;backup:SettingsFileState};
 talk_registered:boolean;dismiss_registered:boolean;restart_required:boolean;saved_probe:SessionProbe|null;elapsed_ms:number;discarded_events:number;events:DiagnosticEntry[];latency_samples:LatencySample[]};
export function diagnosticAdvice(report:SessionReport):string[]{
 const advice:string[]=[];
 if(report.config.current==='invalid'||report.config.current==='unreadable'||report.config.current==='missing'){
  advice.push(report.config.backup==='valid'?'A valid settings backup is available. Restore it explicitly or configure the assistant in Setup.':'Open Setup and save valid settings. No valid backup is confirmed.');
 }
 if(report.restart_required)advice.push('Quit from the tray and reopen to register the saved shortcut profile.');
 if(!report.talk_registered||!report.dismiss_registered)advice.push('A global shortcut is not registered. Use on-screen controls or choose another shortcut profile.');
 const probe=report.saved_probe;
 if(!probe)advice.push('Run Check services to inspect the saved configuration. No live check is recorded.');
 else {
  if(!probe.whisper_file_present)advice.push('Select an existing Whisper model in Setup. Text chat is still possible.');
  if(!probe.ollama_api)advice.push('Start Ollama locally and verify the loopback URL, then check services again.');
  if(probe.chat_tag===false)advice.push('Install or select the exact saved chat model in Setup.');
  if(probe.embedding_tag===false)advice.push('Install the saved embedding model or disable knowledge search.');
  if(probe.vision_tag===false)advice.push('Install the saved vision model or disable screen analysis.');
  if(probe.tts_health===false)advice.push('Check the local Chatterbox server, or turn off spoken replies to continue with text.');
 }
 return advice.length?advice:['No issue detected by these limited checks. Actual voice and model behavior still require testing.'];
}
export function diagnosticEventLabel(code:DiagnosticCode):string {return diagnosticLabels[code]??'Unknown diagnostic event'}

export const performanceProfiles=[
 {id:'balanced',label:'Balanced',context:4096,response:768,threads:6,cache:true,keepAlive:'5 minutes',speechChunks:16,speechMiB:32,description:'Preserves the previous text budget; caches one Whisper model after first use.'},
 {id:'responsive',label:'Responsive',context:3072,response:384,threads:6,cache:true,keepAlive:'5 minutes',speechChunks:12,speechMiB:24,description:'Shorter replies and context, with model reuse. Try this for interactive use.'},
 {id:'low_memory',label:'Low memory',context:2048,response:256,threads:4,cache:false,keepAlive:'Unload after request',speechChunks:8,speechMiB:16,description:'Requests lower Ollama memory use and drops Whisper after each recognition. Repeated loading may increase latency.'}
] as const;
export type LatencySample={turn:number;mode:'voice'|'text';outcome:'active'|'completed'|'error'|'cancelled';
 release_to_transcript_ms:number|null;request_to_first_token_ms:number|null;chat_generation_ms:number|null;
 request_to_audio_ready_ms:number|null;request_to_playback_ms:number|null;request_to_playback_finished_ms:number|null;request_to_backend_done_ms:number|null;
 whisper_cache_hit:boolean|null;audio_chunks:number;speech_limited:boolean};
export function durationLabel(ms:number|null):string {return ms===null?'Not measured':ms<1000?ms+' ms':(ms/1000).toFixed(2)+' s'}
