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
const previewEvent=(kind:string,data:unknown)=>emit({turn:id,kind,data});
function reset(){if(timer)clearTimeout(timer);id++;previewEvent('reset',null)}
function previewRespond(text:string){
 reset();previewEvent('user',text);previewEvent('state','thinking');
 timer=setTimeout(()=>{previewEvent('token','This is a user interface preview. The installed desktop application uses your local AI models.');previewEvent('done',null)},500);
}
export async function command<T=void>(name:string,args:Record<string,unknown>={}):Promise<T>{
 if(native)return invoke<T>(name,args);
 let value:unknown;
 switch(name){
 case 'get_setup_required':value=new URLSearchParams(window.location.search).has('setup');break;
 case 'get_config':value=structuredClone(config);break;
 case 'set_config':config=structuredClone(args.config as Config);break;
 case 'start_recording':reset();previewEvent('state','listening');break;
 case 'stop_recording':previewRespond('Demo voice input');break;
 case 'send_text':previewRespond(String(args.text));break;
 case 'cancel_turn':case 'dismiss':case 'clear_history':reset();break;
 case 'settings':window.location.search='?settings=1';break;
 case 'diagnostics':value={whisper_file_exists:false,ollama_reachable:false,available_models:[],tts_health_endpoint_ok:false,version:packageInfo.version,platform:'UI preview',strict_loopback:true};break;
 case 'list_sources':value=[...sources];break;
 case 'ingest_source':sources=sources.filter(s=>s.name!==args.name);sources.push({name:String(args.name),chunks:Math.ceil(String(args.text).length/512),model:config.embedding_model});value=sources.at(-1)?.chunks;break;
 case 'delete_source':sources=sources.filter(s=>s.name!==args.name);value=1;break;
 case 'approve':break;
 default:throw new Error('Unknown command');
 }
 return value as T;
}
export async function subscribe(cb:(event:VoiceEvent)=>void){
 if(native)return listen<VoiceEvent>('voice-event',e=>cb(e.payload));
 emit=cb;return()=>{if(emit===cb)emit=()=>{}};
}
