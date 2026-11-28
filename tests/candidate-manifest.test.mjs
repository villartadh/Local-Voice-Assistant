import test from 'node:test';
import assert from 'node:assert/strict';
import {buildManifest,sha256,smokeChecks} from '../scripts/candidate-manifest.mjs';

function fixture() {
  const installerBytes=Buffer.from('synthetic setup executable');
  const installerName='Local Voice Assistant_0.7.0_x64-setup.exe';
  const smoke={schema:1,version:'0.7.0',platform:'windows-x64',run_id:'100',
    result:'PASS',manual_uat:'PENDING',installer:installerName,
    installer_size_bytes:installerBytes.length,installer_sha256:sha256(installerBytes),
    application_sha256:'a'.repeat(64),runner_os:'Windows synthetic',
    tested_at_utc:'2026-11-28T12:00:00Z',engineering:Object.fromEntries(smokeChecks.map(key=>[key,'PASS'])),
    ignored_private_data:'must not be forwarded'};
  return {version:'0.7.0',source:{checkout_sha:'a'.repeat(40),tree_sha:'b'.repeat(40),
      pr_number:'8',pr_head_sha:'c'.repeat(40),pr_base_sha:'d'.repeat(40)},
    run:{id:'100',attempt:'1',event:'pull_request'},
    environment:{platform:'win32',arch:'x64',node:'v24.0.0',rustc:'rustc synthetic'},
    installerName,installerBytes,smoke,smokeBytes:Buffer.from(JSON.stringify(smoke))};
}
const updateSmoke=(f,change)=>({...f,smokeBytes:Buffer.from(JSON.stringify({...f.smoke,...change}))});
test('candidate manifest binds installer, smoke, PR identities and distinct human UAT',()=>{
  const f=fixture(), m=buildManifest(f);
  assert.equal(m.source.pr_head_sha,f.source.pr_head_sha);
  assert.equal(m.source.checkout_sha,f.source.checkout_sha);
  assert.equal(m.installer.sha256,sha256(f.installerBytes));
  assert.equal(m.smoke.sha256,sha256(f.smokeBytes));
  assert.equal(m.manual_uat,'PENDING HUMAN');
  assert.equal(m.windows_packaging,'PASS');
  assert.equal(Object.keys(m.smoke.checks).length,9);
  assert.ok(!JSON.stringify(m).includes('ignored_private_data'));
});
test('manifest fails closed on installer modification or mismatched size/name',()=>{
  const f=fixture();
  assert.throws(()=>buildManifest({...f,installerBytes:Buffer.from('x')}),/does not match/);
  assert.throws(()=>buildManifest({...f,installerName:'different_x64-setup.exe'}),/does not match/);
  assert.throws(()=>buildManifest({...f,installerName:'../unsafe_x64-setup.exe'}),/Invalid installer/);
});
test('manifest rejects absent or negative required smoke checks, wrong version/run and premature UAT',()=>{
  const f=fixture();
  const {silent_uninstall,...incomplete}=f.smoke.engineering;
  for (const change of [{engineering:incomplete},{result:'FAIL'},{manual_uat:'PASS'},
    {engineering:{...f.smoke.engineering,silent_install:'FAIL'}}])
    assert.throws(()=>buildManifest(updateSmoke(f,change)),/Required smoke checks/);
  for (const change of [{version:'0.6.0'},{run_id:'101'}])
    assert.throws(()=>buildManifest(updateSmoke(f,change)),/identity mismatch/);
});
test('manifest distinguishes PR checkout from head and validates push/dispatch identity',()=>{
  const f=fixture();
  assert.throws(()=>buildManifest({...f,source:{...f.source,pr_base_sha:null}}),/Missing PR/);
  assert.throws(()=>buildManifest({...f,run:{...f.run,event:'push'}}),/Unexpected PR/);
  const source={...f.source,pr_number:null,pr_head_sha:null,pr_base_sha:null};
  assert.equal(buildManifest({...f,source,run:{...f.run,event:'push'}}).source.pr_head_sha,null);
  assert.throws(()=>buildManifest({...f,environment:{...f.environment,arch:'arm64'}}),/Windows x64/);
});
