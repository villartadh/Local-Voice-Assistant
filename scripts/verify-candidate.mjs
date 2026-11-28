// Offline byte and identity verifier. Never executes an installer or reads app data.
import {readFileSync,lstatSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildManifest,sha256} from './candidate-manifest.mjs';

const digest=/^[a-f0-9]{64}$/;
const commit=/^[a-f0-9]{40}$/;
const run=/^[1-9][0-9]*$/;
const installerName=/^[A-Za-z0-9._ -]+_x64-setup\.exe$/;
function need(ok,message){if(!ok)throw new Error(message);}
function json(bytes){try{return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));}catch{throw new Error('Invalid JSON evidence');}}
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value!==null&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
function same(a,b){return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));}
function bytesAt(dir,name,max){
  const path=join(dir,name),st=lstatSync(path);
  need(st.isFile()&&st.size>0&&st.size<=max,'Missing, non-regular or oversized candidate file');
  const bytes=readFileSync(path);
  need(bytes.length===st.size,'Candidate file changed during verification');
  return bytes;
}

/** Independently pin the expected manifest digest, checkout and run from the
 * approved GitHub checkpoint; an adjacent checksum alone is not a trust anchor. */
export function verifyCandidate({directory,manifestSha256,checkoutSha,runId}){
  need(typeof directory==='string'&&directory.length>0,'Candidate directory required');
  need(digest.test(manifestSha256??'')&&commit.test(checkoutSha??'')&&run.test(runId??''),'Expected manifest SHA-256, checkout SHA and run ID required');
  const dir=resolve(directory);
  const manifestBytes=bytesAt(dir,'windows-candidate-manifest.json',64*1024);
  need(sha256(manifestBytes)===manifestSha256,'Manifest differs from expected digest');
  const checksum=bytesAt(dir,'windows-candidate-manifest.sha256',256).toString('utf8').trim();
  need(checksum===manifestSha256+'  windows-candidate-manifest.json','Manifest checksum file mismatch');
  const manifest=json(manifestBytes);
  need(manifest?.schema===1&&manifest.source&&manifest.ci&&manifest.environment&&manifest.installer&&manifest.smoke,'Invalid candidate manifest');
  need(manifest.source.checkout_sha===checkoutSha&&manifest.ci.run_id===runId,'Expected checkout/run identity mismatch');
  const name=manifest.installer.filename;
  need(typeof name==='string'&&installerName.test(name),'Unsafe installer filename');
  need(manifest.smoke.filename==='windows-installer-smoke.json','Unsafe smoke filename');
  const exe=bytesAt(dir,name,256*1024*1024),smoke=bytesAt(dir,'windows-installer-smoke.json',128*1024);
  // Reconstruct all schema fields from the independently read bytes. Never
  // trust a manifest's PASS claim or accept extra/missing schema fields.
  const rebuilt=buildManifest({
    version:manifest.version,source:manifest.source,
    run:{event:manifest.ci.event,id:manifest.ci.run_id,attempt:manifest.ci.run_attempt},
    environment:manifest.environment,smokeBytes:smoke,installerName:name,installerBytes:exe
  });
  need(same(manifest,rebuilt),'Manifest does not match reconstructed installer and smoke evidence');
  return {manifest,manifestSha256};
}

export function parseFlags(argv,allowed){
  const out={};
  need(argv.length%2===0,'Expected named flag/value pairs');
  for(let i=0;i<argv.length;i+=2){
    const name=argv[i],value=argv[i+1];
    need(allowed.includes(name)&&!Object.hasOwn(out,name)&&value&&!value.startsWith('--'),'Unknown, repeated or missing flag');
    out[name]=value;
  }
  return out;
}
export const candidateFlags=['--directory','--manifest-sha256','--checkout-sha','--run-id'];
export function candidateArgs(flags){
  return {directory:flags['--directory'],manifestSha256:flags['--manifest-sha256'],checkoutSha:flags['--checkout-sha'],runId:flags['--run-id']};
}
function main(){
  try{
    const result=verifyCandidate(candidateArgs(parseFlags(process.argv.slice(2),candidateFlags)));
    console.log(JSON.stringify({result:'VERIFIED ENGINEERING CANDIDATE',version:result.manifest.version,
      checkout_sha:result.manifest.source.checkout_sha,run_id:result.manifest.ci.run_id,
      installer_sha256:result.manifest.installer.sha256,smoke_checks:Object.keys(result.manifest.smoke.checks).length,
      manual_uat:'PENDING HUMAN',note:'Byte integrity only; unsigned package, not release authorization.'},null,2));
  }catch(e){console.error('Candidate verification failed: '+(e instanceof Error?e.message:'unknown error'));process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) main();
