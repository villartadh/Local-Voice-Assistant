import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {buildManifest,requiredSmokeChecks,sha256,smokeChecks,reinstallChecks} from '../scripts/candidate-manifest.mjs';
import {verifyCandidate} from '../scripts/verify-candidate.mjs';
import {createLedger,validateLedger,scenarios} from '../scripts/pilot-ledger.mjs';

function fixture(t,version='0.9.0'){
  const directory=mkdtempSync(join(tmpdir(),'voice-pilot-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const installerName='Local Voice Assistant_'+version+'_x64-setup.exe';
  const installerBytes=Buffer.from('synthetic candidate - never executable');
  const smoke={schema:1,version,platform:'windows-x64',run_id:'123',
    result:'PASS',manual_uat:'PENDING',installer:installerName,
    installer_size_bytes:installerBytes.length,installer_sha256:sha256(installerBytes),
    application_sha256:'a'.repeat(64),runner_os:'Windows synthetic',
    tested_at_utc:'2026-11-28T12:00:00Z',engineering:Object.fromEntries(requiredSmokeChecks(version).map(k=>[k,'PASS']))};
  const args={version,source:{checkout_sha:'a'.repeat(40),tree_sha:'b'.repeat(40),
      pr_number:null,pr_head_sha:null,pr_base_sha:null},run:{id:'123',attempt:'1',event:'push'},
      environment:{platform:'win32',arch:'x64',node:'v24.0.0',rustc:'rustc synthetic'},
      installerName,installerBytes,smokeBytes:Buffer.from(JSON.stringify(smoke))};
  const manifest=buildManifest(args);
  function writeManifest(m){
    const bytes=Buffer.from(JSON.stringify(m,null,2)+'\n');
    const manifestSha256=sha256(bytes);
    writeFileSync(join(directory,'windows-candidate-manifest.json'),bytes);
    writeFileSync(join(directory,'windows-candidate-manifest.sha256'),manifestSha256+'  windows-candidate-manifest.json\n');
    return manifestSha256;
  }
  const manifestSha256=writeManifest(manifest);
  writeFileSync(join(directory,installerName),installerBytes);
  writeFileSync(join(directory,'windows-installer-smoke.json'),args.smokeBytes);
  return {directory,manifestSha256,checkoutSha:args.source.checkout_sha,runId:'123',args,smoke,manifest,writeManifest,installerName};
}
const observation=overrides=>({status:'PASS',operator:'Synthetic operator',recorded_at:'2026-11-29T06:00:00+08:00',device:'Synthetic test device',
  os:'Windows test fixture',dpi_percent:100,model_ids:'not applicable',expected:'Synthetic expectation',observed:'Synthetic observation',
  evidence:'fixture-reference',issue:'',retest_of:[],...overrides});

test('v0.9 manifest requires both reinstall checks; historical packages retain 9',t=>{
  const f=fixture(t);
  assert.equal(requiredSmokeChecks('0.8.0').length,smokeChecks.length);
  assert.equal(requiredSmokeChecks('0.9.0').length,11);
  for(const key of reinstallChecks){
    const engineering={...f.smoke.engineering};delete engineering[key];
    assert.throws(()=>buildManifest({...f.args,smokeBytes:Buffer.from(JSON.stringify({...f.smoke,engineering}))}),/Required smoke checks/);
  }
  assert.equal(Object.keys(verifyCandidate(f).manifest.smoke.checks).length,11);
});
test('offline verifier supports historical manifest and requires external identity pin',t=>{
  const f=fixture(t,'0.8.0');
  assert.equal(verifyCandidate(f).manifest.version,'0.8.0');
  assert.throws(()=>verifyCandidate({...f,manifestSha256:'c'.repeat(64)}),/expected digest/);
  assert.throws(()=>verifyCandidate({...f,checkoutSha:'c'.repeat(40)}),/identity mismatch/);
  assert.throws(()=>verifyCandidate({...f,runId:'124'}),/identity mismatch/);
  assert.throws(()=>verifyCandidate({...f,manifestSha256:undefined}),/required/);
});
test('verifier rejects tampered installer and smoke report',t=>{
  const f=fixture(t);
  writeFileSync(join(f.directory,f.installerName),Buffer.from('tampered'));
  assert.throws(()=>verifyCandidate(f),/does not match/);
  writeFileSync(join(f.directory,f.installerName),f.args.installerBytes);
  writeFileSync(join(f.directory,'windows-installer-smoke.json'),Buffer.from(JSON.stringify({...f.smoke,result:'FAIL'})));
  assert.throws(()=>verifyCandidate(f),/Required smoke checks/);
});
test('verifier rejects forged status even if adjacent and expected checksums are replaced',t=>{
  const f=fixture(t);
  let manifestSha256=f.writeManifest({...f.manifest,manual_uat:'PASS'});
  assert.throws(()=>verifyCandidate({...f,manifestSha256}),/reconstructed/);
  manifestSha256=f.writeManifest({...f.manifest,installer:{...f.manifest.installer,filename:'../malicious_x64-setup.exe'}});
  assert.throws(()=>verifyCandidate({...f,manifestSha256}),/Unsafe installer/);
});
test('verifier rejects incorrect adjacent checksum and inconsistent evidence fields',t=>{
  const f=fixture(t);
  writeFileSync(join(f.directory,'windows-candidate-manifest.sha256'),'wrong');
  assert.throws(()=>verifyCandidate(f),/checksum file mismatch/);
  const manifestSha256=f.writeManifest({...f.manifest,smoke:{...f.manifest.smoke,sha256:'d'.repeat(64)}});
  assert.throws(()=>verifyCandidate({...f,manifestSha256}),/reconstructed/);
});
test('ledger starts entirely pending and cannot inherit CI pass',t=>{
  const verified=verifyCandidate(fixture(t)),ledger=createLedger(verified);
  assert.equal(scenarios.length,37);
  assert.equal(new Set(scenarios.map(x=>x[0])).size,scenarios.length);
  assert.deepEqual(validateLedger(ledger,verified),{total:37,pending:37,pass:0,fail:0,blocked:0,observations:0,
    note:'Counts are operator-entered records only. No automated UAT signoff or release authorization.'});
  assert.ok(!JSON.stringify(ledger).includes('"status":"PASS"'));
});
test('ledger rejects wrong hash, missing scenarios, fabricated incomplete result and wrong DPI',t=>{
  const v=verifyCandidate(fixture(t)),fresh=()=>createLedger(v);
  let l=fresh();l.candidate.installer_sha256='0'.repeat(64);assert.throws(()=>validateLedger(l,v),/candidate differs/);
  l=fresh();l.cases.pop();assert.throws(()=>validateLedger(l,v),/Missing or extra/);
  l=fresh();l.cases[1].id=l.cases[0].id;assert.throws(()=>validateLedger(l,v),/duplicate/);
  l=fresh();l.cases[0].observations.push({status:'PASS'});assert.throws(()=>validateLedger(l,v),/required actual-device details/);
  l=fresh();l.cases.find(c=>c.id==='WIN-026B').observations.push(observation({dpi_percent:100}));assert.throws(()=>validateLedger(l,v),/125%/);
});
test('ledger keeps unresolved failures until a referenced passing retest',t=>{
  const v=verifyCandidate(fixture(t)),l=createLedger(v),rows=l.cases[0].observations;
  rows.push(observation({status:'FAIL',issue:'Synthetic issue'}));
  rows.push(observation({status:'BLOCKED',issue:'Synthetic blocker'}));
  rows.push(observation({}));
  assert.equal(validateLedger(l,v).fail,1);
  rows.push(observation({retest_of:[1]}));
  assert.equal(validateLedger(l,v).blocked,1);
  rows.push(observation({retest_of:[2]}));
  const report=validateLedger(l,v);assert.equal(report.pass,1);assert.equal(report.pending,36);assert.equal(report.observations,5);
  rows.push(observation({retest_of:[1]}));assert.throws(()=>validateLedger(l,v),/unresolved/);
});
test('CLI initializes ledger once, validates pending only and never overwrites',t=>{
  const f=fixture(t),path=join(f.directory,'pilot.json');
  const flags=['--directory',f.directory,'--manifest-sha256',f.manifestSha256,'--checkout-sha',f.checkoutSha,'--run-id',f.runId,'--ledger',path];
  const call=action=>execFileSync(process.execPath,['scripts/pilot-ledger.mjs',action,...flags],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  assert.match(call('init'),/pending manual scenarios/);
  const before=readFileSync(path);
  assert.equal(JSON.parse(call('validate')).pending,37);
  assert.throws(()=>call('init'));
  assert.deepEqual(readFileSync(path),before);
});
