import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {priorPin,verifyPriorIdentity,upgradeChecks} from '../scripts/prior-candidate-pin.mjs';
import {verifyPriorPackage} from '../scripts/prior-candidate.mjs';
import {seedSyntheticKnowledge,verifySyntheticKnowledge} from '../scripts/synthetic-knowledge.mjs';
import {requiredSmokeChecks,buildManifest,sha256} from '../scripts/candidate-manifest.mjs';
import {verifyCandidate} from '../scripts/verify-candidate.mjs';

function dir(t){
 const d=mkdtempSync(join(tmpdir(),'voice-upgrade-test-'));
 t.after(()=>rmSync(d,{recursive:true,force:true}));
 return d;
}
function manifestFixture(t){
 const version='0.10.0',directory=dir(t);
 const installerName='Local Voice Assistant_'+version+'_x64-setup.exe';
 const installerBytes=Buffer.from('synthetic binary, not executable');
 const smoke={schema:1,version,platform:'windows-x64',run_id:'321',result:'PASS',
  manual_uat:'PENDING',installer:installerName,installer_size_bytes:installerBytes.length,
  installer_sha256:sha256(installerBytes),application_sha256:'a'.repeat(64),
  runner_os:'Windows synthetic',tested_at_utc:'2026-11-28T23:00:00Z',
  prior_candidate:priorPin(version),engineering:Object.fromEntries(requiredSmokeChecks(version).map(key=>[key,'PASS']))};
 const args={version,source:{checkout_sha:'a'.repeat(40),tree_sha:'b'.repeat(40),
   pr_number:null,pr_head_sha:null,pr_base_sha:null},run:{id:'321',attempt:'1',event:'push'},
   environment:{platform:'win32',arch:'x64',node:'v24.0.0',rustc:'synthetic'},installerName,installerBytes};
 function build(s=smoke){return buildManifest({...args,smokeBytes:Buffer.from(JSON.stringify(s))});}
 const manifest=build();
 function write(m=manifest){
  const b=Buffer.from(JSON.stringify(m)+'\n'),manifestSha256=sha256(b);
  writeFileSync(join(directory,'windows-candidate-manifest.json'),b);
  writeFileSync(join(directory,'windows-candidate-manifest.sha256'),manifestSha256+'  windows-candidate-manifest.json\n');
  return {directory,manifestSha256,checkoutSha:args.source.checkout_sha,runId:args.run.id};
 }
 writeFileSync(join(directory,installerName),installerBytes);
 writeFileSync(join(directory,'windows-installer-smoke.json'),JSON.stringify(smoke));
 return {smoke,build,manifest,write};
}
function database(t){
 const path=join(dir(t),'knowledge.sqlite3'),db=new DatabaseSync(path);
 // Match schema and trigger behavior of core/src/rag.rs, without using a real database.
 db.exec(`
 CREATE TABLE chunks(source TEXT NOT NULL,ordinal INTEGER NOT NULL,model TEXT NOT NULL,
 text TEXT NOT NULL,embedding TEXT NOT NULL,PRIMARY KEY(source,ordinal));
 CREATE TABLE source_revisions(revision INTEGER PRIMARY KEY AUTOINCREMENT,source TEXT NOT NULL UNIQUE,model_digest TEXT NOT NULL DEFAULT '',dimensions INTEGER NOT NULL DEFAULT 0);
 CREATE TRIGGER rag_revision_insert AFTER INSERT ON chunks BEGIN DELETE FROM source_revisions WHERE source=NEW.source; END;
 CREATE TRIGGER rag_revision_update AFTER UPDATE ON chunks BEGIN DELETE FROM source_revisions WHERE source=OLD.source OR source=NEW.source; END;
 `);
 db.close();
 return path;
}

test('versioned prior pin is exact and cannot be silently replaced or inherited',()=>{
 const p=priorPin('0.10.0');
 assert.equal(p.version,'0.9.0');
 assert.equal(p.run_id,'46195286181');
 for(const key of Object.keys(p))assert.throws(()=>verifyPriorIdentity('0.10.0',{...p,[key]:'different'}),/differs/);
 assert.throws(()=>verifyPriorIdentity('0.10.0',{...p,unreviewed:true}),/differs/);
 assert.equal(priorPin('0.11.0').version,'0.10.0');
 assert.equal(priorPin('0.12.0').version,'0.11.0');
 assert.equal(priorPin('0.12.0').run_id,'46204488500');
 assert.equal(priorPin('0.12.0').manifest_sha256,'ddf65bc6399aeaf7761ca8c779eba6acafc5cb47ec4f0ece5046ca58830368de');
 assert.equal(priorPin('0.13.0').version,'0.12.0');
 assert.equal(priorPin('0.13.0').run_id,'46206838307');
 assert.equal(priorPin('0.13.0').manifest_sha256,'0e0f716c8b5205029fbb40db749c0f5b0362eaeff90a6599b78f0b66cfe36d8f');
 assert.equal(priorPin('0.14.0').version,'0.13.0');
 assert.equal(priorPin('0.14.0').run_id,'46209213344');
 assert.equal(priorPin('0.14.0').manifest_sha256,'1959da99890d8206331bc6dca3ac2f7ec19e477fe7d82d9c4232758d67e5a16c');
 assert.throws(()=>priorPin('0.15.0'),/No reviewed/);
 assert.throws(()=>priorPin('__proto__'),/No reviewed/);
});
test('v0.10 manifest requires seven cross-version checks and exact prior identity',t=>{
 const f=manifestFixture(t);
 assert.equal(requiredSmokeChecks('0.8.0').length,9);
 assert.equal(requiredSmokeChecks('0.9.0').length,11);
 assert.equal(requiredSmokeChecks('0.10.0').length,18);
 for(const key of upgradeChecks){
  const engineering={...f.smoke.engineering};delete engineering[key];
  assert.throws(()=>f.build({...f.smoke,engineering}),/Required smoke checks/);
 }
 assert.throws(()=>f.build({...f.smoke,prior_candidate:null}),/Prior candidate identity/);
 assert.throws(()=>f.build({...f.smoke,prior_candidate:{...f.smoke.prior_candidate,run_id:'123'}}),/Prior candidate identity/);
 assert.deepEqual(verifyCandidate(f.write()).manifest.prior_candidate,priorPin('0.10.0'));
 assert.throws(()=>verifyCandidate(f.write({...f.manifest,prior_candidate:{...f.manifest.prior_candidate,version:'0.8.0'}})),/reconstructed/);
});
test('prior package cannot substitute a different manifest even if locally consistent',t=>{
 const f=manifestFixture(t);
 const args=f.write();
 assert.throws(()=>verifyPriorPackage('0.10.0',args.directory),/expected digest/);
});
test('synthetic SQLite fixture includes exact text, vector, revision and fingerprint',t=>{
 const path=database(t);
 assert.deepEqual(seedSyntheticKnowledge(path),{integrity:'ok',chunks:1,revision:1,dimensions:3});
 assert.deepEqual(verifySyntheticKnowledge(path),{integrity:'ok',chunks:1,revision:1,dimensions:3});
 const before=readFileSync(path);
 assert.throws(()=>seedSyntheticKnowledge(path),/nonempty/);
 assert.deepEqual(readFileSync(path),before);
 const db=new DatabaseSync(path);
 db.exec("UPDATE chunks SET text='changed synthetic content'");
 db.close();
 assert.throws(()=>verifySyntheticKnowledge(path));
});
test('fixture verifier refuses extra rows, missing metadata or uncheckpointed DB',t=>{
 const path=database(t);
 seedSyntheticKnowledge(path);
 writeFileSync(path+'-wal','not a real WAL');
 assert.throws(()=>verifySyntheticKnowledge(path),/checkpointed/);
 rmSync(path+'-wal');
 let db=new DatabaseSync(path);db.exec("UPDATE source_revisions SET dimensions=4");db.close();
 assert.throws(()=>verifySyntheticKnowledge(path),/changed/);
 db=new DatabaseSync(path);db.exec("UPDATE source_revisions SET dimensions=3; INSERT INTO chunks VALUES('extra',0,'test','extra','[1]')");db.close();
 assert.throws(()=>verifySyntheticKnowledge(path));
});
test('fixture CLI refuses local machine, even with a synthetic database',t=>{
 const path=database(t),before=readFileSync(path);
 assert.throws(()=>execFileSync(process.execPath,['scripts/synthetic-knowledge.mjs','seed',path],{
  env:{...process.env,GITHUB_ACTIONS:'false'},stdio:['ignore','pipe','pipe']
 }),/Only disposable hosted Windows runner/);
 assert.deepEqual(readFileSync(path),before);
});
