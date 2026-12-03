import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultConfig} from '../src/contracts.ts';
import {setupStarter} from '../src/starter-setup.ts';
const standard='http://127.0.0.1:11434', managed='http://127.0.0.1:11435';
const voice='http://127.0.0.1:18881';
const model='qwen3:1.7b', whisper='C:/local/ggml-base.bin';
function rig(options={}){
 const calls=[];
 let running=options.running??standard, installed=options.managedInstalled??false;
 let qwen=options.qwen??true, foundWhisper=options.whisper??true;
 let python=options.python??false, speech=options.speech??false, weights=options.weights??false, speaking=options.speaking??false;
 const command=async (name,args={})=>{
  calls.push([name,args.action??args.id??args.config?.ollama_url]);
  if(name==='scan_local_setup'){
   const live=running===args.config.ollama_url;
   return {health:{ollama_reachable:live,available_models:live&&qwen?[model]:[],whisper_file_exists:foundWhisper&&args.config.whisper_model===whisper,tts_health_endpoint_ok:speaking&&args.config.tts_url===voice&&!options.unhealthy},managed_whisper_path:foundWhisper?whisper:null};
  }
  if(name==='managed_ollama'){
   if(args.action==='install'){if(options.installError)throw new Error('install failed');installed=true}
   if(args.action==='start'&&installed)running=managed;
   return {supported:true,installed,running:running===managed,url:managed};
  }
  if(name==='managed_speech'){
   if(args.action==='install_python')python=true;
   if(args.action==='install')speech=python;
   if(args.action==='start'){
    if(options.speechError)throw new Error('speech failed');
    speaking=speech&&weights;
   }
   return {supported:true,python_available:python,installed:speech,partial:false,weights_found:weights,running:speaking,url:voice};
  }
  if(name==='download_model'){
   if(args.id==='qwen-small'){assert.equal(args.config.ollama_url,running);qwen=true;}
   if(args.id==='whisper'){foundWhisper=true;return {path:whisper}}
   if(args.id==='chatterbox'){weights=true}
   return {message:'done'};
  }
  assert.fail('Unexpected command '+name);
 };
 return {command,calls,changes:()=>calls.filter(([n,a])=>n!=='scan_local_setup'&&a!=='status')};
}
test('reuses installed service and both existing models, without saving config',async()=>{
 const r=rig(), input={...defaultConfig,language:'tl',ollama_url:standard};
 const d=await setupStarter(input,false,r.command,()=>{});
 assert.deepEqual(r.changes(),[]);assert.equal(d.draft.chat_model,model);assert.equal(d.draft.whisper_model,whisper);
 assert.equal(d.draft.language,'tl');assert.equal(input.whisper_model,'');assert.equal(d.draft.tts_enabled,false);
});
test('finds the official service after a stale portable address',async()=>{
 const r=rig();const d=await setupStarter({...defaultConfig,ollama_url:managed},false,r.command,()=>{});
 assert.deepEqual(r.changes(),[]);assert.equal(d.draft.ollama_url,standard);
});
test('fresh setup installs and starts before downloading only the two base models',async()=>{
 const r=rig({running:'',qwen:false,whisper:false});const d=await setupStarter(defaultConfig,false,r.command,()=>{});
 assert.deepEqual(r.changes(),[['managed_ollama','install'],['managed_ollama','start'],['download_model','qwen-small'],['download_model','whisper']]);
 assert.equal(d.draft.ollama_url,managed);
});
test('portable failures stop before downloads and give the official fallback',async()=>{
 const r=rig({running:'',installError:true});await assert.rejects(setupStarter(defaultConfig,true,r.command,()=>{}),/official Windows Ollama app/);
 assert.deepEqual(r.changes(),[['managed_ollama','install']]);
});
test('spoken replies only install one optional speech provider when opted in',async()=>{
 const r=rig();const d=await setupStarter(defaultConfig,true,r.command,()=>{});
 assert.deepEqual(r.changes(),[['managed_speech','install_python'],['managed_speech','install'],['download_model','chatterbox'],['managed_speech','start']]);
 assert.equal(d.draft.tts_url,voice);assert.equal(d.draft.tts_enabled,true);assert.equal(d.warning,'');
});
test('speech start or health failure keeps chat and microphone models ready',async()=>{
 for(const options of [{speechError:true},{unhealthy:true}]){
  const r=rig(options);const d=await setupStarter(defaultConfig,true,r.command,()=>{});
  assert.equal(d.draft.tts_enabled,false);assert.equal(d.draft.whisper_model,whisper);
  assert.match(d.warning,/Chat and microphone models are ready/);
 }
});
