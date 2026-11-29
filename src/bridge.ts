import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import packageInfo from '../package.json';
import {defaultConfig,isReplyLanguage,SOURCE_PAGE_SIZE,splitKnowledgeChunks,RECENT_EXCHANGE_LIMIT,type RecentExchange,modelInstalled,type DiagnosticCode,type DiagnosticEntry,type SessionReport,type SessionProbe,type KnowledgeSearchReport,type Config,type VoiceEvent,type KnowledgeSource} from './contracts';
export const native=typeof window!=='undefined'&&'__TAURI_INTERNALS__' in window;
let config:Config=structuredClone(defaultConfig);
const pretendRecovery=typeof window!=='undefined'&&new URLSearchParams(window.location.search).has('demoRecovery');
let saved=false;
let backup:Config|null=pretendRecovery?{...structuredClone(defaultConfig),chat_model:'qwen3:1.7b'}:null;
let currentInvalid=pretendRecovery;
let demoLatency=typeof window!=='undefined'&&new URLSearchParams(window.location.search).has('demoPerformance');
let probe:SessionProbe|null=null;
let sequence=0;let discarded=0;
const started=performance.now();
let journal:DiagnosticEntry[]=[];
const log=(code:DiagnosticCode,turn=0)=>{if(journal.length>=256){journal.shift();discarded++;}journal.push({code,sequence:++sequence,elapsed_ms:Math.round(performance.now()-started),turn})};
log('session_started');log(pretendRecovery?'config_invalid':'config_missing');log('hotkey_unavailable');
function report():SessionReport{
 return {schema:1,version:packageInfo.version,platform:'UI preview',manual_uat:'PENDING',config:{current:currentInvalid?'invalid':saved?'valid':'missing',backup:backup?'valid':'missing'},talk_registered:false,dismiss_registered:false,restart_required:config.hotkey_profile!=='ctrl-alt-z-x',saved_probe:probe,elapsed_ms:Math.round(performance.now()-started),discarded_events:discarded,events:[...journal],latency_samples:demoLatency?[{turn:1,mode:'voice',outcome:'completed',release_to_transcript_ms:350,request_to_first_token_ms:800,chat_generation_ms:950,request_to_audio_ready_ms:1100,request_to_playback_ms:null,request_to_playback_finished_ms:null,request_to_backend_done_ms:1600,whisper_cache_hit:false,audio_chunks:2,speech_limited:false}]:[]};
}
let sources:KnowledgeSource[]=[];
const sourceText=new Map<string,string>();
const sourceChunks=new Map<string,string[]>();
let revision=0;
function checkSource(name:string,expected:unknown){
 const source=sources.find(s=>s.name===name);
 if((source?.revision??null)!==(expected??null))throw new Error('Source changed; refresh the list and confirm the latest revision');
 return source;
}
function storeSource(name:string,text:string){
 if(text.includes('\0')||new TextEncoder().encode(text).length>1000000)throw new Error('Invalid text or source exceeds limits');
 const chunks=splitKnowledgeChunks(text);
 if(!chunks.length||chunks.length>2048)throw new Error('Invalid text or source exceeds limits');
 if(sources.filter(s=>s.name!==name).reduce((sum,s)=>sum+s.chunks,0)+chunks.length>4096)throw new Error('Knowledge base exceeds 4096 chunks');
 const source={name,chunks:chunks.length,model:config.embedding_model,revision:++revision,model_digest:'a'.repeat(64),dimensions:2,indexed_bytes:chunks.reduce((sum,c)=>sum+new TextEncoder().encode(c).length,0)};
 sources=[...sources.filter(s=>s.name!==name),source];sourceText.set(name,text);sourceChunks.set(name,chunks);return source.chunks;
}
let id=0;
let previewHistory:RecentExchange[]=[];let previewUser='',previewAnswer='';
let emit:(event:VoiceEvent)=>void=()=>{};
let timer:ReturnType<typeof setTimeout>|undefined;
let recording=false;
let previewNonce=0;
let pendingApproval:{turn:number;nonce:number;tool:string}|null=null;
const previewEvent=(kind:string,data:unknown)=>{
 if(kind==='reset'){previewUser='';previewAnswer='';}
 if(kind==='user')previewUser=String(data);
 if(kind==='token')previewAnswer+=String(data);
 if(kind==='done'&&previewUser.trim()&&previewAnswer.trim()){
  previewHistory=[...previewHistory,{user:previewUser,assistant:previewAnswer}].slice(-RECENT_EXCHANGE_LIMIT);
  previewUser='';previewAnswer='';
 }
 const codes:Record<string,DiagnosticCode>={reset:'turn_reset',done:'turn_complete',error:'turn_error',warning:'turn_warning',tool:'tool_started',approval:'approval_requested',approval_closed:'approval_closed'};
 const states:Record<string,DiagnosticCode>={starting:'capture_starting',listening:'listening',processing:'processing',thinking:'thinking'};
 const code=kind==='state'?states[String(data)]:kind==='tool_result'?((data as {status:string}).status==='completed'?'tool_completed':'tool_not_completed'):codes[kind];
 if(code)log(code,id);
 emit({turn:id,kind,data});
};
function reset(){if(timer)clearTimeout(timer);recording=false;pendingApproval=null;id++;previewEvent('reset',null)}
function settlePreviewApproval(allow:boolean,expired=false){
 const pending=pendingApproval;if(!pending)return;
 if(timer)clearTimeout(timer);
 pendingApproval=null;
 previewEvent('approval_closed',pending.nonce);
 previewEvent('tool_result',{name:pending.tool,status:allow?'completed':'not_completed'});
 previewEvent('token',allow?'Simulated action approved. No real desktop data was accessed.':expired?'Simulated approval expired. No real desktop data was accessed.':'Simulated action declined. No real desktop data was accessed.');
 previewEvent('done',null);
}
function previewRespond(text:string){
 reset();previewEvent('user',text);previewEvent('state','thinking');
 const demo=new URLSearchParams(window.location.search).get('demoTool');
 if(demo==='knowledge'){
   previewEvent('tool','search_knowledge');previewEvent('knowledge_refs',[{source:'Demo shop notes',chunk:1,score:0.92}]);previewEvent('tool_result',{name:'search_knowledge',status:'completed'});
   previewEvent('token','Simulated answer from demo shop notes. No document or AI service was accessed.');previewEvent('done',null);return;
 }
 if(demo==='clipboard' ||demo==='url'||demo==='long-url'||demo==='expired'){
   const tool=demo==='url'||demo==='long-url'?'open_url':'read_clipboard';
   const description=tool==='open_url'?'Preview only — open website? Exact destination: https://example.org/'+(demo==='long-url'?'example-segment/'.repeat(32):''):'Preview only — read clipboard text into the local model?';
   pendingApproval={turn:id,nonce:++previewNonce,tool};
   previewEvent('tool',tool);previewEvent('approval',{nonce:previewNonce,tool,description});
   timer=setTimeout(()=>settlePreviewApproval(false,true),demo==='expired'?800:60000);
   return;
 }
 timer=setTimeout(()=>{previewEvent('token','This is a user interface preview. The installed desktop application uses your local AI models.');previewEvent('done',null)},500);
}
export async function command<T=void>(name:string,args:Record<string,unknown>={}):Promise<T>{
 if(native)return invoke<T>(name,args);
 let value:unknown;
 switch(name){
 case 'get_setup_required':value=new URLSearchParams(window.location.search).has('setup');break;
 case 'get_config':value=structuredClone(config);break;
 case 'set_config':if(!isReplyLanguage((args.config as Config).reply_language))throw new Error('Choose a supported reply language');if(saved&&!currentInvalid)backup=structuredClone(config);config=structuredClone(args.config as Config);saved=true;currentInvalid=false;probe=null;log('config_saved');break;
 case 'get_session_report':value=report();break;
 case 'report_playback_started':case 'report_playback_finished':break;
 case 'clear_diagnostic_journal':journal=[];discarded=0;probe=null;demoLatency=false;log('journal_cleared');break;
 case 'export_session_report':value='UI preview — no file was created';break;
 case 'restore_settings_backup':if(!backup)throw new Error('No valid settings backup');config=structuredClone(backup);saved=true;currentInvalid=false;probe=null;log('config_recovered');reset();value=structuredClone(config);break;
 case 'start_recording':if(!recording){reset();recording=true;previewEvent('state','listening');timer=setTimeout(()=>{recording=false;previewEvent('error','Recording reached the 60-second limit and was discarded; release and try again')},new URLSearchParams(window.location.search).has('demoTimeout')?800:60000);}break;
 case 'stop_recording':if(recording)previewRespond('Demo voice input');break;
 case 'cancel_recording':if(recording)reset();break;
 case 'list_input_devices':value={default_name:'Demo microphone',devices:[{name:'Demo microphone',ambiguous:false},{name:'Demo USB microphone',ambiguous:false},{name:'Duplicate name',ambiguous:true}]};break;
 case 'get_hotkey_status':value={profile:'ctrl-alt-z-x',talk:'Ctrl+Alt+Z',dismiss:'Ctrl+Alt+X',talk_registered:false,dismiss_registered:false};break;
 case 'send_text':previewRespond(String(args.text));break;
 case 'cancel_turn':case 'dismiss':reset();break;
 case 'clear_history':previewHistory=[];reset();break;
 case 'get_recent_conversation':value={turn:id,exchanges:structuredClone(previewHistory)};break;
 case 'settings':window.location.search='?settings=1';break;
 case 'diagnostics':case 'scan_local_setup':{
 const demo=new URLSearchParams(window.location.search).has('demoModels');
 const draft=name==='scan_local_setup'?args.config as Config:config;
 const path='C:/Users/Demo/AppData/Local/LocalVoiceAssistant/models/ggml-base.bin';
 const health={whisper_file_exists:demo&&draft.whisper_model===path,ollama_reachable:demo,available_models:demo?['qwen3:1.7b','qwen3:4b','nomic-embed-text:latest','example:cloud']:[],tts_health_endpoint_ok:false,version:packageInfo.version,platform:'UI preview',strict_loopback:true};
 if(name==='diagnostics'){probe={whisper_file_present:health.whisper_file_exists,ollama_api:health.ollama_reachable,chat_tag:demo?modelInstalled(draft.chat_model,health.available_models):null,embedding_tag:demo&&draft.tools.search_knowledge?modelInstalled(draft.embedding_model,health.available_models):null,vision_tag:demo&&draft.tools.take_screenshot?modelInstalled(draft.vision_model,health.available_models):null,tts_health:draft.tts_enabled?false:null};log('service_check');}
 value=name==='scan_local_setup'?{health,managed_whisper_path:demo?path:null}:health;
 break;
 }
 case 'launch_windows_model_setup':throw new Error('Model downloads are unavailable in UI preview.');
 case 'list_sources':value=[...sources];break;
 case 'inspect_source_chunks':{const n=String(args.name),s=checkSource(n,args.revision),offset=args.offset as number;if(!s||!Number.isSafeInteger(offset)||offset<0||offset%SOURCE_PAGE_SIZE!==0||offset>=s.chunks)throw new Error('Invalid source inspection page');value={source:n,revision:s.revision,offset,total:s.chunks,chunks:sourceChunks.get(n)!.slice(offset,offset+SOURCE_PAGE_SIZE).map((text,i)=>({chunk:offset+i+1,text}))};break;}
 case 'ingest_source':checkSource(String(args.name),args.expectedRevision);value=storeSource(String(args.name),String(args.text));break;
 case 'delete_source':{const n=String(args.name);value=checkSource(n,args.revision)?.chunks??0;sources=sources.filter(s=>s.name!==n);sourceText.delete(n);sourceChunks.delete(n);break;}
 case 'reindex_source':{const n=String(args.name);if(!checkSource(n,args.revision))throw new Error('Missing source');value=storeSource(n,sourceText.get(n)!);break;}
 case 'search_knowledge_preview':{
  const compatible=sources.filter(s=>modelInstalled(config.embedding_model,[s.model]));
  const q=String(args.query).toLowerCase();
  const report:KnowledgeSearchReport={model:config.embedding_model,hits:compatible.filter(s=>sourceText.get(s.name)?.toLowerCase().includes(q)).slice(0,5).map(s=>({source:s.name,chunk:1,text:sourceText.get(s.name)!.slice(0,512),score:1})),skipped_sources:sources.length-compatible.length,invalid_chunks:0};
  value=report;break;
 }
 case 'approve':if(!pendingApproval||args.turn!==pendingApproval.turn||args.nonce!==pendingApproval.nonce)throw new Error('Approval request is no longer active');settlePreviewApproval(args.allow===true);break;
 default:throw new Error('Unknown command');
 }
 return value as T;
}
export async function subscribe(cb:(event:VoiceEvent)=>void){
 if(native)return listen<VoiceEvent>('voice-event',e=>cb(e.payload));
 emit=cb;return()=>{if(emit===cb)emit=()=>{}};
}

export async function subscribeInspectionReset(cb:()=>void){
 if(native)return listen<void>('knowledge-inspection-reset',()=>cb());
 return ()=>{};
}
