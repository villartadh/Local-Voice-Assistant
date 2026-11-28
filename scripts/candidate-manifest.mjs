// Hosted packaging evidence only. Never reads settings, model data or user logs.
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {upgradeChecks,verifyPriorIdentity} from './prior-candidate-pin.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const smokeChecks = Object.freeze([
  'bundle','silent_install','installed_x64','version','provisioning_resource',
  'provisioning_offline_probe','native_settings_window','startup_liveness','silent_uninstall'
]);
export const reinstallChecks = Object.freeze(['reinstall_state_preserved','reinstall_startup_liveness']);
export function requiredSmokeChecks(version) {
  const [major,minor]=String(version).split('.').map(Number);
  return major>0 || minor>=10 ? [...smokeChecks,...reinstallChecks,...upgradeChecks]
    : minor>=9 ? [...smokeChecks,...reinstallChecks] : [...smokeChecks];
}
const shaPattern = /^[a-f0-9]{40}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const runPattern = /^[1-9][0-9]*$/;
const versionPattern = /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/;
const installerPattern = /^[A-Za-z0-9._ -]+_x64-setup\.exe$/;
function need(condition, message) { if (!condition) throw new Error(message); }
const json = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));

export function buildManifest({version,source,run,environment,smokeBytes,installerName,installerBytes}) {
  need(versionPattern.test(version), 'Invalid candidate version');
  need(shaPattern.test(source.checkout_sha) && shaPattern.test(source.tree_sha), 'Invalid checkout identity');
  need(['push','pull_request','workflow_dispatch'].includes(run.event) &&
    runPattern.test(run.id) && runPattern.test(run.attempt), 'Invalid run identity');
  if (run.event === 'pull_request') {
    need(shaPattern.test(source.pr_head_sha) && shaPattern.test(source.pr_base_sha)
      && runPattern.test(source.pr_number), 'Missing PR head/base identity');
  } else {
    need(source.pr_head_sha === null && source.pr_base_sha === null && source.pr_number === null,
      'Unexpected PR metadata for non-PR run');
  }
  need(environment.platform === 'win32' && environment.arch === 'x64', 'Windows x64 runner required');
  need(installerPattern.test(installerName) && installerBytes.length > 0, 'Invalid installer');
  const smoke = json(smokeBytes);
  const checks = requiredSmokeChecks(version);
  need(smoke.schema === 1 && smoke.version === version && smoke.platform === 'windows-x64'
    && String(smoke.run_id) === run.id, 'Smoke report identity mismatch');
  need(smoke.result === 'PASS' && smoke.manual_uat === 'PENDING' &&
    checks.every(key => smoke.engineering?.[key] === 'PASS'), 'Required smoke checks not all passed');
  need(smoke.installer === installerName && smoke.installer_size_bytes === installerBytes.length
    && digestPattern.test(smoke.installer_sha256) && smoke.installer_sha256 === sha256(installerBytes),
    'Installer does not match smoke report');
  need(digestPattern.test(smoke.application_sha256), 'Missing installed executable digest');
  const prior=checks.includes('prior_candidate_verified') ? verifyPriorIdentity(version,smoke.prior_candidate) : null;
  return {
    schema:1, version, platform:'windows-x64', classification:'ENGINEERING CANDIDATE — NOT PROMOTED',
    source:{checkout_sha:source.checkout_sha,tree_sha:source.tree_sha,
      pr_number:source.pr_number,pr_head_sha:source.pr_head_sha,pr_base_sha:source.pr_base_sha},
    ci:{event:run.event,run_id:run.id,run_attempt:run.attempt},
    environment:{node:environment.node,rustc:environment.rustc,platform:environment.platform,arch:environment.arch,
      runner_os:smoke.runner_os},
    installer:{filename:installerName,bytes:installerBytes.length,sha256:smoke.installer_sha256,
      installed_application_sha256:smoke.application_sha256},
    smoke:{filename:'windows-installer-smoke.json',bytes:smokeBytes.length,sha256:sha256(smokeBytes),
      tested_at_utc:smoke.tested_at_utc,checks:Object.fromEntries(checks.map(key=>[key,'PASS']))},
    ...(prior?{prior_candidate:prior}:{}),
    windows_packaging:'PASS',manual_uat:'PENDING HUMAN',
    limitations:['Other CI jobs must be checked independently','No physical Windows 11 acceptance','Unsigned installer; hashes are not signatures']
  };
}

function run() {
  const env = process.env;
  need(env.GITHUB_ACTIONS === 'true' && process.platform === 'win32' && env.RUNNER_TEMP,
    'Run only on disposable Windows Actions runner');
  const git = (...args) => execFileSync('git',args,{encoding:'utf8',timeout:5000}).trim();
  const checkout = git('rev-parse','HEAD');
  need(checkout === env.GITHUB_SHA, 'Checked-out commit differs from workflow SHA');
  const event = env.GITHUB_EVENT_NAME;
  const pr = event === 'pull_request' ? json(readFileSync(env.GITHUB_EVENT_PATH)).pull_request : null;
  const installerDirectory = 'src-tauri/target/release/bundle/nsis';
  const candidates = readdirSync(installerDirectory).filter(name=>installerPattern.test(name));
  need(candidates.length === 1, 'Expected exactly one x64 setup executable');
  const installerPath = join(installerDirectory,candidates[0]);
  need(statSync(installerPath).isFile(), 'Installer is not a file');
  const version = json(readFileSync('src-tauri/tauri.conf.json')).version;
  need(version === json(readFileSync('package.json')).version, 'Frontend/package version mismatch');
  const result = buildManifest({
    version,source:{checkout_sha:checkout,tree_sha:git('rev-parse','HEAD^{tree}'),
      pr_number:pr ? String(pr.number) : null,pr_head_sha:pr?.head?.sha??null,pr_base_sha:pr?.base?.sha??null},
    run:{id:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,event},
    environment:{node:process.version,rustc:execFileSync('rustc',['--version'],{encoding:'utf8',timeout:5000}).trim(),
      platform:process.platform,arch:process.arch},
    smokeBytes:readFileSync('evidence/windows-installer-smoke.json'),
    installerName:candidates[0],installerBytes:readFileSync(installerPath)
  });
  const bytes = Buffer.from(JSON.stringify(result,null,2)+'\n');
  writeFileSync('evidence/windows-candidate-manifest.json',bytes,{flag:'wx'});
  writeFileSync('evidence/windows-candidate-manifest.sha256',
    sha256(bytes)+'  windows-candidate-manifest.json\n',{flag:'wx'});
  console.log('Windows candidate identity and smoke evidence verified; manual UAT PENDING HUMAN.');
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) run();
