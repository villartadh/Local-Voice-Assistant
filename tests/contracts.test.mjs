import test from 'node:test';
import assert from 'node:assert/strict';
import {applyEvent,emptyTurn,defaultConfig,setupReadiness,modelInstalled} from '../src/contracts.ts';
import {OrderedAudio} from '../src/player.ts';
test('secure permission defaults',()=>{assert.equal(defaultConfig.allow_browser,false);assert.equal(defaultConfig.tools.read_clipboard,false);assert.equal(defaultConfig.tools.take_screenshot,false)});
test('stale turn events cannot modify current response',()=>{let s=applyEvent(emptyTurn(4),{turn:4,kind:'token',data:'Hello'});assert.equal(applyEvent(s,{turn:3,kind:'token',data:'BAD'}),s);assert.equal(s.answer,'Hello')});
test('tokens append and error closes approval',()=>{let s=emptyTurn(2);for(const e of [{kind:'token',data:'Hi '},{kind:'token',data:'there'},{kind:'approval',data:{nonce:1,tool:'screenshot',description:'Allow?'}},{kind:'error',data:'Disconnected'}])s=applyEvent(s,{turn:2,...e});assert.equal(s.answer,'Hi there');assert.equal(s.phase,'error');assert.equal(s.approval,null);assert.equal(s.done,true)});
test('reset drops previous answer and permission',()=>{let s=applyEvent(emptyTurn(4),{turn:4,kind:'token',data:'old'});s=applyEvent(s,{turn:5,kind:'reset',data:null});assert.deepEqual(s,emptyTurn(5))});
test('audio plays exactly once in sequence, ignoring stale and duplicate chunks',async()=>{const plays=[];const resolutions=[];const p=new OrderedAudio(w=>{plays.push(w);return new Promise(r=>resolutions.push(r))},()=>{},()=>{});p.reset(5);p.enqueue(5,1,'second');p.enqueue(4,0,'stale');assert.deepEqual(plays,[]);p.enqueue(5,0,'first');p.enqueue(5,0,'duplicate');assert.deepEqual(plays,['first']);resolutions.shift()();await new Promise(r=>setImmediate(r));assert.deepEqual(plays,['first','second']);resolutions.shift()();await new Promise(r=>setImmediate(r));p.enqueue(5,1,'duplicate');assert.deepEqual(plays,['first','second'])});
test('cancel isolates previous playback completion',async()=>{const plays=[];const resolves=[];const p=new OrderedAudio(w=>{plays.push(w);return new Promise(r=>resolves.push(r))},()=>{},()=>{});p.reset(1);p.enqueue(1,0,'old');p.reset(2);p.enqueue(2,0,'new');resolves.shift()();await new Promise(r=>setImmediate(r));assert.deepEqual(plays,['old','new']);resolves.shift()();await new Promise(r=>setImmediate(r));p.enqueue(2,1,'next');assert.equal(plays.at(-1),'next')});
test('playback failure can be retried without losing chunk',async()=>{let tries=0;const states=[];const p=new OrderedAudio(async()=>{if(++tries===1)throw new Error('blocked')},()=>{},(active,error)=>states.push({active,error}));p.reset(1);p.enqueue(1,0,'audio');await new Promise(r=>setImmediate(r));assert.match(states.at(-1).error,/blocked/);p.retry();await new Promise(r=>setImmediate(r));assert.equal(tries,2);assert.equal(states.at(-1).active,false)});

const health={whisper_file_exists:true,ollama_reachable:true,available_models:['qwen3:1.7b','nomic-embed-text:latest'],tts_health_endpoint_ok:true,version:'test',platform:'test',strict_loopback:true};
test('setup checks exact installed model tag and latest aliases',()=>{
 assert.equal(modelInstalled('nomic-embed-text',health.available_models),true);
 assert.equal(modelInstalled('qwen3:4b',health.available_models),false);
 assert.equal(modelInstalled('qwen3',health.available_models),false);
 assert.equal(modelInstalled('org/model', ['org/model:latest']),true);
 assert.equal(modelInstalled('',health.available_models),false);
});
test('setup readiness distinguishes known local model, optional disabled tools and missing speech',()=>{
 const c={...defaultConfig,chat_model:'qwen3:1.7b',whisper_model:'',tts_enabled:false};
 const r=setupReadiness(c,{...health,whisper_file_exists:false});
 assert.equal(r.textReady,true);assert.equal(r.voiceInputReady,false);assert.equal(r.voiceOutputConfirmed,false);
 assert.equal(r.checks.find(x=>x.name==='Vision model').status,'disabled');
 assert.equal(r.checks.find(x=>x.name==='Embedding model').status,'available');
 assert.equal(r.checks.find(x=>x.name==='Chatterbox health endpoint').status,'disabled');
});
test('setup never marks services ready without evidence',()=>{
 const r=setupReadiness({...defaultConfig,whisper_model:'/some/model.bin'},null);
 assert.equal(r.textReady,false);assert.equal(r.voiceInputReady,false);assert.equal(r.voiceOutputConfirmed,false);
 assert.equal(r.checks.find(x=>x.name==='Chat model').status,'unconfirmed');
});
test('installed model picker deduplicates and excludes cloud identifiers',async()=>{
 const {selectableLocalModels}=await import('../src/contracts.ts');
 assert.deepEqual(selectableLocalModels(['qwen3:1.7b','qwen3:1.7b','org/chat:latest','example:cloud','example-CLOUD','https://remote','bad model','']),['org/chat:latest','qwen3:1.7b']);
});


test('microphone status never silently substitutes another device',async()=>{
 const {microphoneStatus,hotkeyProfiles}=await import('../src/contracts.ts');
 const inputs={default_name:'Default',devices:[{name:'USB',ambiguous:false},{name:'Duplicate',ambiguous:true}]};
 assert.equal(microphoneStatus('',inputs),'Windows/system default: Default');
 assert.equal(microphoneStatus('USB',inputs),'Selected microphone found');
 assert.equal(microphoneStatus('Missing',inputs),'Selected microphone not found');
 assert.equal(microphoneStatus('Duplicate',inputs),'Selected microphone name is ambiguous');
 assert.equal(microphoneStatus('',null),'Not checked');
 assert.equal(hotkeyProfiles.length,2);
});
test('recording startup and timeout events preserve the latest turn',()=>{
 let state=applyEvent(emptyTurn(3),{turn:4,kind:'state',data:'starting'});
 assert.equal(state.phase,'starting');
 state=applyEvent(state,{turn:4,kind:'error',data:'Recording limit'});
 assert.equal(state.phase,'error');
 const fresh=applyEvent(state,{turn:5,kind:'reset',data:null});
 assert.equal(applyEvent(fresh,{turn:4,kind:'state',data:'listening'}),fresh);
});


test('approval close must match nonce and outcomes never cross turns',()=>{
 let s=applyEvent(emptyTurn(7),{turn:7,kind:'approval',data:{nonce:21,tool:'open_url',description:'Open?'}});
 s=applyEvent(s,{turn:7,kind:'approval_closed',data:20});
 assert.equal(s.approval.nonce,21);
 s=applyEvent(s,{turn:7,kind:'approval_closed',data:21});
 assert.equal(s.approval,null);
 s=applyEvent(s,{turn:7,kind:'tool_result',data:{name:'open_url',status:'not_completed'}});
 assert.equal(s.toolOutcome.status,'not_completed');
 const fresh=applyEvent(s,{turn:8,kind:'reset',data:null});
 assert.equal(applyEvent(fresh,{turn:7,kind:'tool_result',data:{name:'open_url',status:'completed'}}),fresh);
 assert.equal(fresh.toolOutcome,null);
});

test('knowledge references deduplicate and never cross turns',()=>{
 let state=emptyTurn(9);
 const ref={source:'Notes',chunk:1,score:0.8};
 state=applyEvent(state,{turn:9,kind:'knowledge_refs',data:[ref,ref]});
 assert.deepEqual(state.knowledgeRefs,[ref]);
 assert.equal(applyEvent(state,{turn:8,kind:'knowledge_refs',data:[{source:'Old',chunk:1,score:1}]}),state);
 assert.deepEqual(applyEvent(state,{turn:10,kind:'reset',data:null}).knowledgeRefs,[]);
});
test('knowledge compatibility identifies legacy and changed models without asserting live digest',async()=>{
 const {knowledgeCompatibility}=await import('../src/contracts.ts');
 const source={name:'Notes',chunks:1,model:'nomic-embed-text:latest',revision:1,model_digest:'a'.repeat(64),dimensions:768,indexed_bytes:10};
 assert.match(knowledgeCompatibility({...source,model_digest:''},'nomic-embed-text'),/Legacy/);
 assert.match(knowledgeCompatibility(source,'different-model'),/Different model/);
 assert.match(knowledgeCompatibility(source,'nomic-embed-text'),/checked during search/);
});

test('diagnostic advice distinguishes unavailable and unchecked services',async()=>{
 const {diagnosticAdvice,diagnosticEventLabel}=await import('../src/contracts.ts');
 const report={schema:1,version:'test',platform:'windows',manual_uat:'PENDING',config:{current:'invalid',backup:'valid'},talk_registered:false,dismiss_registered:true,restart_required:true,saved_probe:null,elapsed_ms:0,discarded_events:0,events:[]};
 const advice=diagnosticAdvice(report);
 assert.ok(advice.some(a=>a.includes('valid settings backup')));
 assert.ok(advice.some(a=>a.includes('No live check')));
 assert.ok(advice.some(a=>a.includes('Quit from the tray')));
 const checked=diagnosticAdvice({...report,saved_probe:{whisper_file_present:false,ollama_api:true,chat_tag:false,embedding_tag:null,vision_tag:null,tts_health:null}});
 assert.ok(checked.some(a=>a.includes('exact saved chat model')));
 assert.ok(!checked.some(a=>a.includes('Chatterbox')));
 assert.equal(diagnosticEventLabel('turn_error'),'Turn failed');
});
test('gate plan only expands fixed named checks',async()=>{
 const {gatePlan}=await import('../scripts/gate-plan.mjs');
 assert.deepEqual(gatePlan(['--profile','frontend']).steps,['frontend_unit','frontend_build']);
 assert.deepEqual(gatePlan(['--profile','full']).steps,['frontend_unit','frontend_build','rust_core','browser_preview','native_desktop']);
 assert.deepEqual(gatePlan(['--browser','--native-check']).steps,['frontend_unit','frontend_build','rust_core','browser_preview','native_typecheck']);
 assert.throws(()=>gatePlan(['--profile','constructor']));
 assert.throws(()=>gatePlan(['--browser','--browser']));
 assert.throws(()=>gatePlan(['--unknown']));
});

test('performance profiles are bounded and missing timings are not zero measurements',async()=>{
 const {performanceProfiles,durationLabel}=await import('../src/contracts.ts');
 assert.equal(defaultConfig.performance_profile,'balanced');
 const low=performanceProfiles.find(p=>p.id==='low_memory'),balanced=performanceProfiles.find(p=>p.id==='balanced');
 assert.ok(low.context<balanced.context);assert.ok(low.response<balanced.response);
 assert.equal(low.cache,false);assert.ok(low.speechMiB<balanced.speechMiB);
 assert.equal(durationLabel(null),'Not measured');assert.equal(durationLabel(0),'0 ms');assert.equal(durationLabel(1500),'1.50 s');
});
test('audio queue rejects over-budget index and bytes without damaging current playback',async()=>{
 const plays=[];const p=new OrderedAudio(async w=>{plays.push(w)},()=>{},()=>{});
 p.reset(8);
 assert.equal(p.enqueue(8,16,'unexpected'),'limited');
 assert.equal(p.enqueue(8,0,'x'.repeat(32*1024*1024+1)),'limited');
 assert.equal(p.enqueue(8,0,'normal'),'queued');
 await new Promise(r=>setImmediate(r));assert.deepEqual(plays,['normal']);
 p.reset(9);assert.equal(p.enqueue(8,1,'stale'),'ignored');
 assert.equal(p.enqueue(9,0,'new'),'queued');
 await new Promise(r=>setImmediate(r));assert.deepEqual(plays,['normal','new']);
});

test('playback completion is reported only after backend done and all emitted chunks finish',async()=>{
 const completed=[],resolves=[];
 const p=new OrderedAudio(()=>new Promise(r=>resolves.push(r)),()=>{},()=>{},id=>completed.push(id));
 p.reset(2);p.enqueue(2,0,'first');p.enqueue(2,1,'second');
 p.finishInput(2,2);assert.deepEqual(completed,[]);
 resolves.shift()();await new Promise(r=>setImmediate(r));assert.deepEqual(completed,[]);
 resolves.shift()();await new Promise(r=>setImmediate(r));assert.deepEqual(completed,[2]);
 p.finishInput(2,2);assert.deepEqual(completed,[2]);
 p.reset(3);p.finishInput(3,0);assert.deepEqual(completed,[2]);
 p.reset(4);p.enqueue(4,0,'later');p.finishInput(4,1);p.reset(5);
 resolves.shift()();await new Promise(r=>setImmediate(r));assert.deepEqual(completed,[2]);
});
