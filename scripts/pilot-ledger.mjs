// Manual UAT preparation only. Never launches, installs or modifies the app.
import {readFileSync,lstatSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {verifyCandidate,parseFlags,candidateFlags,candidateArgs} from './verify-candidate.mjs';

// Stable, explicit scenarios. Repeat observations for each actual device,
// model, monitor or failure/retest; retain old observations instead of editing.
export const scenarios = Object.freeze([
 ['WIN-001','Install / uninstall and exact installed version'],
 ['WIN-002','First-run setup, saved settings, text fallback and corrupt config'],
 ['WIN-003','Model discovery, explicit selection and saved-state isolation'],
 ['WIN-004','Provisioning consent, verified download/reuse and interrupted/invalid model'],
 ['WIN-005','Missing/stopped local services and restricted PowerShell'],
 ['WIN-006','Tray, no main taskbar window, Settings and Show assistant'],
 ['WIN-007','Default/alternate hotkeys, restart, conflicts and fallback'],
 ['WIN-008','Matched hold/release, repeats, mixed sources, blur and lost-release timeout'],
 ['WIN-009','Microphone list, explicit selection, conflicts, permission and unplug'],
 ['WIN-010','Cancel during Whisper inference and serialize blocking inference'],
 ['WIN-011','On-screen capture, no persistent audio and microphone permission recovery'],
 ['WIN-012','Real speech recognition: English, Filipino and Cebuano attempts'],
 ['WIN-013','Real Ollama chat, missing model, service restart'],
 ['WIN-014','Real streamed TTS first sentence, order and no duplicates'],
 ['WIN-015','Cancel during every turn phase and recover'],
 ['WIN-016','TTS failure and truthful text-only fallback'],
 ['WIN-017','Sensitive tool consent, expiration, denial, stale/duplicate, four-prompt limit'],
 ['WIN-018','Clipboard, apps, OS permissions and bounded/cancelled subprocesses'],
 ['WIN-019','Screen consent, primary display/multi-monitor, dimensions and vision failure'],
 ['WIN-020','Tool outcome reflects actual result and resets'],
 ['WIN-021','External browser disabled; exact approved HTTP(S), reject file/shell'],
 ['WIN-022','Knowledge ingest, search, model fingerprint, re-index, replace/delete and migration'],
 ['WIN-023','Settings persistence, validated backup recovery and corruption, DB preserved'],
 ['WIN-024','Diagnostics, bounded structural journal, local support ZIP and checksum/privacy'],
 ['WIN-025','Loopback enforcement, proxies/redirects, no cloud model tags'],
 ['WIN-026A','Native 100% scaling, taskbar, compact work area, Settings and orb'],
 ['WIN-026B','Native 125% scaling, taskbar, compact work area, Settings and orb'],
 ['WIN-026C','Native 150% scaling, taskbar, compact work area, Settings and orb'],
 ['WIN-026D','Native mixed DPI, multiple displays, negative origins and disconnect/reopen'],
 ['WIN-027','Keyboard-only and Narrator, consent focus, Escape, high contrast/reduced motion'],
 ['WIN-028','Offline after cached models; no unexpected outbound traffic'],
 ['WIN-029A','Low-memory cold/warm short/long performance and memory; timings'],
 ['WIN-029B','Balanced cold/warm short/long performance and memory; timings'],
 ['WIN-029C','Fast cold/warm short/long performance and memory; timings'],
 ['WIN-030','Long response TTS and queue limits, full text and stale/cancelled audio'],
 ['WIN-031','Isolated synthetic backup with checksums and verified restore'],
 ['WIN-032','Isolated prior/new installer upgrade, rollback and data compatibility']
].map(Object.freeze));
function need(ok,message){if(!ok)throw new Error(message);}
function identity(v){
  const m=v.manifest;
  return {version:m.version,checkout_sha:m.source.checkout_sha,tree_sha:m.source.tree_sha,
    run_id:m.ci.run_id,manifest_sha256:v.manifestSha256,installer_filename:m.installer.filename,
    installer_sha256:m.installer.sha256};
}
export function createLedger(verified){
  return {schema:1,classification:'MANUAL UAT RECORD — NOT RELEASE AUTHORIZATION',
    candidate:identity(verified),cases:scenarios.map(([id,scenario])=>({id,scenario,observations:[]}))};
}
const observationKeys=['status','operator','recorded_at','device','os','dpi_percent','model_ids','expected','observed','evidence','issue','retest_of'];
const nonempty=x=>typeof x==='string'&&x.trim().length>0&&x.length<=4096;
const timestamp=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&Number.isFinite(Date.parse(x));
export function validateLedger(ledger,verified){
  const expected=createLedger(verified);
  need(ledger?.schema===1&&ledger.classification===expected.classification,'Invalid manual ledger schema');
  need(ledger.candidate&&Object.keys(ledger.candidate).length===Object.keys(expected.candidate).length&&
    Object.entries(expected.candidate).every(([k,v])=>ledger.candidate[k]===v),'Ledger candidate differs from verified installer');
  need(Array.isArray(ledger.cases)&&ledger.cases.length===scenarios.length,'Missing or extra UAT scenarios');
  let pending=0,pass=0,fail=0,blocked=0,observations=0;
  for(let i=0;i<expected.cases.length;i++){
    const c=ledger.cases[i],e=expected.cases[i];
    need(c?.id===e.id&&c.scenario===e.scenario&&Array.isArray(c.observations)&&c.observations.length<=100,'Unknown, duplicate or malformed UAT scenario');
    if(!c.observations.length){pending++;continue;}
    const activeIssues=new Set();
    for(let j=0;j<c.observations.length;j++){
      const o=c.observations[j];
      need(o&&typeof o==='object'&&Object.keys(o).every(k=>observationKeys.includes(k)),'Invalid observation fields');
      need(['PASS','FAIL','BLOCKED'].includes(o.status),'Observation must be manually recorded PASS, FAIL or BLOCKED');
      need(nonempty(o.operator)&&timestamp(o.recorded_at)&&nonempty(o.device)&&nonempty(o.os)&&
        [100,125,150,175,200,225,250,300,350,400,450,500].includes(o.dpi_percent)&&
        nonempty(o.model_ids)&&nonempty(o.expected)&&nonempty(o.observed)&&nonempty(o.evidence),'Observation lacks required actual-device details');
      if(c.id==='WIN-026A')need(o.dpi_percent===100,'100% scenario requires 100% DPI');
      if(c.id==='WIN-026B')need(o.dpi_percent===125,'125% scenario requires 125% DPI');
      if(c.id==='WIN-026C')need(o.dpi_percent===150,'150% scenario requires 150% DPI');
      need(Array.isArray(o.retest_of)&&new Set(o.retest_of).size===o.retest_of.length&&
        o.retest_of.every(n=>Number.isInteger(n)&&n>=1&&n<=j&&activeIssues.has(n)),'Retest must reference an earlier unresolved observation (1-based)');
      if(o.status!=='PASS'){need(nonempty(o.issue),'FAIL or BLOCKED requires issue/retest details');activeIssues.add(j+1);}
      else for(const n of o.retest_of)activeIssues.delete(n);
      observations++;
    }
    if(activeIssues.size){if([...activeIssues].some(n=>c.observations[n-1].status==='FAIL'))fail++;else blocked++;}
    else if(c.observations.at(-1).status==='PASS')pass++;
  }
  return {total:scenarios.length,pending,pass,fail,blocked,observations,
    note:'Counts are operator-entered records only. No automated UAT signoff or release authorization.'};
}
function main(){
  try{
    const [action,...argv]=process.argv.slice(2);
    need(['init','validate'].includes(action),'Use init or validate');
    const f=parseFlags(argv,[...candidateFlags,'--ledger']);need(f['--ledger'],'Ledger path required');
    const verified=verifyCandidate(candidateArgs(f)),path=resolve(f['--ledger']);
    if(action==='init'){
      // Refuse to replace any existing ledger or file.
      writeFileSync(path,JSON.stringify(createLedger(verified),null,2)+'\n',{flag:'wx',mode:0o600});
      console.log('Initialized '+scenarios.length+' pending manual scenarios. No tests executed.');
    }else{
      const st=lstatSync(path);need(st.isFile()&&st.size<=16*1024*1024,'Invalid ledger file');
      console.log(JSON.stringify(validateLedger(JSON.parse(readFileSync(path,'utf8')),verified),null,2));
    }
  }catch(e){console.error('Pilot ledger failed: '+(e instanceof Error?e.message:'unknown error'));process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) main();
