export type Config = {
 whisper_model:string;language:string;microphone_name:string;hotkey_profile:string;ollama_url:string;inference_provider:"ollama"|"openai-local";inference_url:string;inference_model:string;chat_model:string;embedding_model:string;vision_model:string;
 tts_url:string;tts_provider:"chatterbox"|"kokoro";voice:string;tts_enabled:boolean;system_prompt:string;tools:Record<string,boolean>;allow_browser:boolean;
}
export type KnowledgeSource={name:string;chunks:number;model:string;revision:number;model_digest:string;dimensions:number;indexed_bytes:number};
export type KnowledgeRef={source:string;chunk:number;score:number};
export type KnowledgeHit=KnowledgeRef&{text:string};
export type KnowledgeSearchReport={model:string;hits:KnowledgeHit[];skipped_sources:number;invalid_chunks:number};
export function knowledgeCompatibility(source:KnowledgeSource,model:string):string {
 if(!source.model_digest||!source.dimensions)return 'Legacy index — re-index required';
 if(!modelInstalled(model,[source.model]))return 'Different model — re-index required';
 return 'Indexed · fingerprint checked during search';
}
export type Diagnostics={whisper_file_exists:boolean;ollama_reachable:boolean;available_models:string[];inference_catalog_ok?:boolean;inference_models?:string[];tts_health_endpoint_ok:boolean;version:string;platform:string;strict_loopback:boolean};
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
 whisper_model:'',language:'auto',microphone_name:'',hotkey_profile:'ctrl-alt-z-x',ollama_url:'http://127.0.0.1:11434',inference_provider:'ollama',inference_url:'http://127.0.0.1:8080',inference_model:'',chat_model:'qwen3:4b',embedding_model:'nomic-embed-text',
 vision_model:'llava',tts_url:'http://127.0.0.1:8000',tts_provider:'chatterbox',voice:'default',tts_enabled:true,
 system_prompt:'You are a helpful private local voice assistant. Give concise spoken answers.',
 tools:{current_time:true,search_knowledge:true,read_clipboard:false,take_screenshot:false,open_url:false,running_apps:false},allow_browser:false
};
// Draft only: preserve all fields outside the explicit performance selection.
export function lightweightPreset(config:Config):Config {
 return {...config,inference_provider:'ollama',chat_model:'qwen3:1.7b',tts_provider:'kokoro',tts_url:'http://127.0.0.1:8880',voice:'af_heart'};
}
export type Phase='idle'|'starting'|'listening'|'wake-listening'|'wake-extended'|'wake-continuous'|'wake-followup'|'processing'|'thinking'|'speaking'|'error';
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
 const optional=config.inference_provider==='openai-local';
 const optionalModel:Readiness=!health?.inference_catalog_ok?'unconfirmed':health.inference_models?.includes(config.inference_model)?'available':'missing';
 const checks:{name:string;status:Readiness;hint:string}[]=[
  {name:'Whisper model file',status:file,hint:'Needed for microphone input. Text chat can still work.'},
  {name:'Ollama API',status:optional?'disabled':!health?'unconfirmed':health.ollama_reachable?'available':'missing',hint:'Required for local conversation.'},
  {name:'Chat model',status:optional?optionalModel:model(config.chat_model),hint:optional?config.inference_model:config.chat_model},
  ...(optional?[{name:'Local inference catalog',status:(!health?'unconfirmed':health.inference_catalog_ok?'available':'unconfirmed') as Readiness,hint:'Model listing only; live conversation is not tested.'}]:[]),
  {name:'Embedding model',status:!optional&&config.tools.search_knowledge?model(config.embedding_model):'disabled',hint:'Required for knowledge search only.'},
  {name:'Vision model',status:!optional&&config.tools.take_screenshot?model(config.vision_model):'disabled',hint:'Required for approved screenshot analysis only.'},
  {name:config.tts_provider==='kokoro'?'Kokoro health endpoint':'Chatterbox health endpoint',status:!config.tts_enabled?'disabled':health?.tts_health_endpoint_ok?'available':'unconfirmed',hint:'Needed for voice output. Turn it off to use text-only replies.'}
 ];
 return {checks,textReady:optional?optionalModel==='available':health?.ollama_reachable===true&&model(config.chat_model)==='available',voiceInputReady:file==='available',voiceOutputConfirmed:config.tts_enabled&&health?.tts_health_endpoint_ok===true};
}

export type RuntimeDiagnosticCounts={resets:number;completed:number;errors:number;warnings:number;approvals:number;audio_chunks:number};
