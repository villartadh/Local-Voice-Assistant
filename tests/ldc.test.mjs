import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSession, verifySession, classify, selectGates } from '../scripts/ldc.mjs';
test('gate profiles are fixed and unknown operations rejected', () => {
  assert.deepEqual(selectGates('targeted'), ['frontend_unit']);
  assert.equal(selectGates('full').length, 5);
  assert.throws(() => selectGates('constructor'));
});
test('missing tools, signals, timeouts and nonzero exits fail closed', () => {
  for (const result of [{status:1},{status:null,signal:'SIGTERM'},{status:null,error:{code:'ENOENT'}},{status:0,error:{code:'ETIMEDOUT'}}]) assert.equal(classify(result).status,'FAIL');
  assert.equal(classify({status:0}).status,'PASS');
});
test('isolated privacy-safe evidence, checksums, and independent UAT gate', () => {
  const parent = mkdtempSync(join(tmpdir(),'voice-ldc-'));
  try {
    const execute = () => ({status:0,stdout:'private transcript and credential',stderr:'secret device path'});
    const a = runSession('targeted',{parent,execute});
    const b = runSession('targeted',{parent,execute});
    assert.notEqual(a.directory,b.directory);
    assert.equal(a.report.manual_uat,'PENDING');
    assert.equal(a.report.release_promotion,'NOT_PROMOTED');
    assert.equal(a.report.engineering_status,'PASS');
    assert.equal(verifySession(a.directory),true);
    assert.doesNotMatch(readFileSync(join(a.directory,'manifest.json'),'utf8'),/private transcript|credential|secret device/);
    writeFileSync(join(a.directory,'manifest.json'),'tampered');
    assert.equal(verifySession(a.directory),false);
    writeFileSync(join(b.directory,'extra.txt'),'private');
    assert.equal(verifySession(b.directory),false);
    const c = runSession('targeted',{parent,execute:()=>({status:1})});
    assert.equal(c.report.engineering_status,'FAIL');
  } finally { rmSync(parent,{recursive:true,force:true}); }
});

import { createHash } from 'node:crypto';
import { archiveSession, listSessions, makeSupportZip, validateManifest } from '../scripts/ldc-archive.mjs';
test('support archive exports only canonical verified evidence and never overwrites', () => {
  const parent = mkdtempSync(join(tmpdir(),'voice-ldc-archive-'));
  try {
    const a = runSession('targeted',{parent,execute:()=>({status:0,stdout:'do not export'})});
    assert.equal(validateManifest(a.report),true);
    assert.equal(listSessions(parent)[0].status,'PASS');
    const archive = archiveSession(a.directory,join(parent,'support'));
    const bytes = readFileSync(archive.output);
    assert.equal(bytes.readUInt32LE(0),0x04034b50);
    assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
    assert.equal(bytes.readUInt16LE(bytes.length-12),2);
    assert.equal(archive.sha256,createHash('sha256').update(bytes).digest('hex'));
    assert.doesNotMatch(bytes.toString(),/do not export/);
    assert.throws(()=>archiveSession(a.directory,join(parent,'support')), {code:'EEXIST'});
    assert.throws(()=>makeSupportZip({...a.report, transcript:'private'}),/UNSAFE_MANIFEST/);
    const forged = JSON.stringify({...a.report,transcript:'private'});
    writeFileSync(join(a.directory,'manifest.json'),forged);
    writeFileSync(join(a.directory,'manifest.sha256'),createHash('sha256').update(forged).digest('hex')+'  manifest.json\n');
    assert.equal(verifySession(a.directory),false);
    assert.equal(listSessions(parent)[0].status,'INVALID_OR_INCOMPLETE');
    assert.throws(()=>archiveSession(a.directory,join(parent,'other')),/UNSAFE_MANIFEST/);
  } finally { rmSync(parent,{recursive:true,force:true}); }
});

test('rehashed false acceptance, extra private fields, wrong session and missing files fail closed', async () => {
  const { createHash } = await import('node:crypto');
  const parent = mkdtempSync(join(tmpdir(),'voice-ldc-'));
  try {
    const { directory, report } = runSession('targeted',{parent,execute:()=>({status:0})});
    const replace = value => {
      const body = JSON.stringify(value);
      writeFileSync(join(directory,'manifest.json'),body);
      writeFileSync(join(directory,'manifest.sha256'),createHash('sha256').update(body).digest('hex')+'  manifest.json\n');
    };
    for (const forged of [
      {...report, manual_uat:'PASS'},
      {...report, release_promotion:'PROMOTED'},
      {...report, transcript:'private text'},
      {...report, session:'00000000-0000-4000-8000-000000000000'},
      {...report, engineering:[]},
      {...report, engineering_status:'FAIL'},
      {...report, engineering:[{...report.engineering[0], exit_code:1}]},
    ]) {
      replace(forged);
      assert.equal(verifySession(directory),false);
    }
    replace(report);
    assert.equal(verifySession(directory),true);
    rmSync(join(directory,'manifest.sha256'));
    assert.equal(verifySession(directory),false);
  } finally { rmSync(parent,{recursive:true,force:true}); }
});

import { renderReport, writeReport } from '../scripts/ldc-report.mjs';
test('offline diagnostic report shows verified results and excludes invalid content',()=>{
  const parent=mkdtempSync(join(tmpdir(),'voice-ldc-report-'));
  try {
    assert.match(renderReport(join(parent,'missing')),/No sessions found/);
    const pass=runSession('targeted',{parent,execute:()=>({status:0,stdout:'SECRET_AUDIO'})});
    runSession('targeted',{parent,execute:()=>({status:1})});
    const invalid=runSession('targeted',{parent,execute:()=>({status:0})});
    writeFileSync(join(invalid.directory,'manifest.json'),'<script>SECRET_PAYLOAD</script>');
    const html=renderReport(parent);
    assert.match(html,/Interface regression tests/);
    assert.match(html,/Test failed/);
    assert.match(html,/Invalid or incomplete/);
    assert.match(html,/Physical UAT<strong>Pending/);
    assert.doesNotMatch(html,/SECRET_AUDIO|SECRET_PAYLOAD|<script/i);
    const a=writeReport(parent,join(parent,'reports'));
    const b=writeReport(parent,join(parent,'reports'));
    assert.notEqual(a,b);
    assert.match(readFileSync(a,'utf8'),/Diagnostic monitor/);
  } finally {rmSync(parent,{recursive:true,force:true});}
});
