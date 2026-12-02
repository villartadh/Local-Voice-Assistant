import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import packageInfo from '../package.json';
import {defaultConfig,modelInstalled,type KnowledgeSearchReport,type Config,type VoiceEvent,type KnowledgeSource} from './contracts';
export const native=typeof window!=='undefined'&&'__TAURI_INTERNALS__' in window;
let config:Config=structuredClone(defaultConfig);
let sources:KnowledgeSource[]=[];
const sourceText=new Map<string,string>();
let revision=0;
function checkSource(name:string,expected:unknown){
 const source=sources.find(s=>s.name===name);
 if((source?.revision??null)!==(expected??null))throw new Error('Source changed; refresh the list and confirm the latest revision');
 return source;
}
function storeSource(name:string,text:string){
 const source={name,chunks:Math.ceil(text.length/512),model:config.embedding_model,revision:++revision,model_digest:'a'.repeat(64),dimensions:2,indexed_bytes:new TextEncoder().encode(text).length};
 sources=[...sources.filter(s=>s.name!==name),source];sourceText.set(name,text);return source.chunks;
}
let id=0;
let emit:(event:VoiceEvent)=>void=()=>{};
let timer:ReturnType<typeof setTimeout>|undefined;
let recording=false;
let previewNonce=0;
let pendingApproval:{turn:number;nonce:number;tool:string}|null=null;
const previewEvent=(kind:string,data:unknown)=>emit({turn:id,kind,data});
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
 if(demo==='clipboard' ||demo==='url'||demo==='expired'){
   const tool=demo==='url'?'open_url':'read_clipboard';
   const description=demo==='url'?'Preview only — open website? Exact destination: https://example.org/':'Preview only — read clipboard text into the local model?';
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
 case 'set_config':config=structuredClone(args.config as Config);break;
 case 'start_recording':if(!recording){reset();recording=true;previewEvent('state','listening');timer=setTimeout(()=>{recording=false;previewEvent('error','Recording reached the 60-second limit and was discarded; release and try again')},new URLSearchParams(window.location.search).has('demoTimeout')?800:60000);}break;
 case 'stop_recording':if(recording)previewRespond('Demo voice input');break;
 case 'cancel_recording':if(recording)reset();break;
 case 'list_input_devices':value={default_name:'Demo microphone',devices:[{name:'Demo microphone',ambiguous:false},{name:'Demo USB microphone',ambiguous:false},{name:'Duplicate name',ambiguous:true}]};break;
 case 'get_hotkey_status':value={profile:'ctrl-alt-z-x',talk:'Ctrl+Alt+Z',dismiss:'Ctrl+Alt+X',talk_registered:false,dismiss_registered:false};break;
 case 'send_text':previewRespond(String(args.text));break;
 case 'cancel_turn':case 'dismiss':case 'clear_history':reset();break;
 case 'settings':window.location.search='?settings=1';break;
 case 'runtime_diagnostic_counts':value={resets:0,completed:0,errors:0,warnings:0,approvals:0,audio_chunks:0};break;
 case 'diagnostics':case 'scan_local_setup':{
 const demo=new URLSearchParams(window.location.search).has('demoModels');
 const draft=name==='scan_local_setup'?args.config as Config:config;
 const path='C:/Users/Demo/AppData/Local/LocalVoiceAssistant/models/ggml-base.bin';
 const health={whisper_file_exists:demo&&draft.whisper_model===path,ollama_reachable:demo,available_models:demo?['qwen3:1.7b','qwen3:4b','nomic-embed-text:latest','example:cloud']:[],inference_catalog_ok:demo&&draft.inference_provider==='openai-local',inference_models:demo&&draft.inference_provider==='openai-local'?['local-test']:[],tts_health_endpoint_ok:false,version:packageInfo.version,platform:'UI preview',strict_loopback:true};
 value=name==='scan_local_setup'?{health,managed_whisper_path:demo?path:null}:health;
 break;
 }
 case 'managed_speech':
 if(args.action==='status'&&new URLSearchParams(window.location.search).has('demoPythonMissing')){value={supported:true,python_available:false,installed:false,partial:false,weights_found:false,running:false,url:'http://127.0.0.1:18881'};break;}
 if(args.action==='status'&&new URLSearchParams(window.location.search).has('demoSpeechPartial')){value={supported:true,python_available:true,installed:false,partial:true,weights_found:false,running:false,url:'http://127.0.0.1:18881'};break;}
 throw new Error('Portable runtime installation is unavailable in UI preview.');
 case 'managed_ollama':throw new Error('Portable runtime installation is unavailable in UI preview.');
 case 'stop_model_wait':throw new Error('No active preview download.');
 case 'download_model':throw new Error('Model downloads are unavailable in UI preview.');
 case 'launch_windows_model_setup':throw new Error('Model downloads are unavailable in UI preview.');
 case 'list_sources':value=[...sources];break;
 case 'ingest_source':checkSource(String(args.name),args.expectedRevision);value=storeSource(String(args.name),String(args.text));break;
 case 'delete_source':{const n=String(args.name);value=checkSource(n,args.revision)?.chunks??0;sources=sources.filter(s=>s.name!==n);sourceText.delete(n);break;}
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

export async function subscribeDownloads(cb:(event:{id:string;completed:number;total:number})=>void){
 if(native)return listen<{id:string;completed:number;total:number}>('model-download-progress',e=>cb(e.payload));
 return ()=>{};
}
