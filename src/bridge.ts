import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import packageInfo from '../package.json';
import {defaultConfig,type Config,type VoiceEvent,type KnowledgeSource} from './contracts';
export const native=typeof window!=='undefined'&&'__TAURI_INTERNALS__' in window;
let config:Config=structuredClone(defaultConfig);
let sources:KnowledgeSource[]=[];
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
 if(demo==='clipboard'||demo==='url'||demo==='expired'){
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
 case 'diagnostics':case 'scan_local_setup':{
 const demo=new URLSearchParams(window.location.search).has('demoModels');
 const draft=name==='scan_local_setup'?args.config as Config:config;
 const path='C:/Users/Demo/AppData/Local/LocalVoiceAssistant/models/ggml-base.bin';
 const health={whisper_file_exists:demo&&draft.whisper_model===path,ollama_reachable:demo,available_models:demo?['qwen3:1.7b','qwen3:4b','nomic-embed-text:latest','example:cloud']:[],tts_health_endpoint_ok:false,version:packageInfo.version,platform:'UI preview',strict_loopback:true};
 value=name==='scan_local_setup'?{health,managed_whisper_path:demo?path:null}:health;
 break;
 }
 case 'launch_windows_model_setup':throw new Error('Model downloads are unavailable in UI preview.');
 case 'list_sources':value=[...sources];break;
 case 'ingest_source':sources=sources.filter(s=>s.name!==args.name);sources.push({name:String(args.name),chunks:Math.ceil(String(args.text).length/512),model:config.embedding_model});value=sources.at(-1)?.chunks;break;
 case 'delete_source':sources=sources.filter(s=>s.name!==args.name);value=1;break;
 case 'approve':if(!pendingApproval||args.turn!==pendingApproval.turn||args.nonce!==pendingApproval.nonce)throw new Error('Approval request is no longer active');settlePreviewApproval(args.allow===true);break;
 default:throw new Error('Unknown command');
 }
 return value as T;
}
export async function subscribe(cb:(event:VoiceEvent)=>void){
 if(native)return listen<VoiceEvent>('voice-event',e=>cb(e.payload));
 emit=cb;return()=>{if(emit===cb)emit=()=>{}};
}
