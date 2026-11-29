import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, lstatSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const evidence = join(root, 'evidence', 'sessions');
const digest = data => createHash('sha256').update(data).digest('hex');
export const gates = Object.freeze({
  frontend_unit: ['npm', ['test']],
  frontend_build: ['npm', ['run', 'build']],
  rust_core: ['cargo', ['test', '--locked', '--manifest-path', 'core/Cargo.toml']],
  browser_preview: ['npx', ['--no-install', 'playwright', 'test']],
  native_desktop: ['cargo', ['test', '--locked', '--manifest-path', 'src-tauri/Cargo.toml']]
});
const profiles = { targeted: ['frontend_unit'], core: ['frontend_unit', 'frontend_build', 'rust_core'], full: Object.keys(gates) };
export function selectGates(profile) {
  if (!Object.hasOwn(profiles, profile)) throw new Error('Unknown gate profile');
  return [...profiles[profile]];
}
export function classify(result) {
  return { status: result.status === 0 && !result.error && !result.signal ? 'PASS' : 'FAIL',
    exit_code: Number.isInteger(result.status) ? result.status : null,
    reason: result.error?.code === 'ETIMEDOUT' ? 'TIMEOUT' : result.error?.code === 'ENOENT' ? 'UNAVAILABLE' :
      result.error ? 'EXECUTION_ERROR' : result.signal ? 'INTERRUPTED' : result.status === 0 ? 'OK' : 'NONZERO_EXIT' };
}
function command(name, args, options = {}) {
  const win = process.platform === 'win32' && ['npm','npx'].includes(name);
  return spawnSync(win ? name + '.cmd' : name, args, { cwd: root, encoding: 'utf8',
    shell: win, timeout: 900000, maxBuffer: 10_000_000, ...options });
}
export function runSession(profile, { parent = evidence, execute = command } = {}) {
  const selected = selectGates(profile);
  const id = randomUUID();
  mkdirSync(parent, { recursive: true });
  const directory = join(parent, id);
  mkdirSync(directory);
  const started = new Date().toISOString();
  const revision = command('git', ['rev-parse','HEAD']).stdout?.trim();
  const clean = command('git', ['status','--porcelain']);
  const engineering = selected.map(name => {
    const before = Date.now();
    const result = execute(...gates[name]);
    // Strict allowlist: never export stdout/stderr, environment, device names or paths.
    const record = { name, ...classify(result), duration_ms: Math.max(0, Date.now() - before) };
    console.log(name, record.status, record.reason);
    return record;
  });
  const report = { schema: 1, session: id, started, finished: new Date().toISOString(),
    version: JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version,
    revision: /^[a-f0-9]{40}$/.test(revision ?? '') ? revision : null,
    clean_source: clean.status === 0 ? !clean.stdout.trim() : null,
    platform: process.platform, architecture: process.arch, profile, engineering,
    engineering_status: engineering.every(x => x.status === 'PASS') ? 'PASS' : 'FAIL',
    manual_uat: 'PENDING', release_promotion: 'NOT_PROMOTED', privacy: 'ALLOWLIST_ONLY' };
  const body = JSON.stringify(report, null, 2) + '\n';
  writeFileSync(join(directory,'manifest.json'), body, { flag: 'wx' });
  writeFileSync(join(directory,'manifest.sha256'), digest(body) + '  manifest.json\n', { flag: 'wx' });
  return { directory, report };
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const exactKeys = (value, keys) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).sort().join(',') === keys.split(',').sort().join(',');
const isoDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value;
export function validateManifest(report, session) {
  if (!exactKeys(report, 'schema,session,started,finished,version,revision,clean_source,platform,architecture,profile,engineering,engineering_status,manual_uat,release_promotion,privacy')) return false;
  if (report.schema !== 1 || !uuid.test(report.session) || report.session !== session ||
      !isoDate(report.started) || !isoDate(report.finished) || report.finished < report.started ||
      typeof report.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(report.version) ||
      !(report.revision === null || /^[a-f0-9]{40}$/.test(report.revision)) ||
      ![null,true,false].includes(report.clean_source) ||
      !['win32','linux','darwin','aix','freebsd','openbsd','sunos','android'].includes(report.platform) ||
      !['x64','arm64','ia32','arm','ppc64','s390x','riscv64','loong64'].includes(report.architecture) ||
      report.manual_uat !== 'PENDING' || report.release_promotion !== 'NOT_PROMOTED' ||
      report.privacy !== 'ALLOWLIST_ONLY' || !Object.hasOwn(profiles, report.profile) ||
      !Array.isArray(report.engineering)) return false;
  const expected = selectGates(report.profile);
  if (report.engineering.length !== expected.length) return false;
  const valid = report.engineering.every((gate, i) =>
    exactKeys(gate, 'name,status,exit_code,reason,duration_ms') &&
    gate.name === expected[i] && Number.isSafeInteger(gate.duration_ms) && gate.duration_ms >= 0 &&
    (gate.exit_code === null || Number.isSafeInteger(gate.exit_code)) &&
    (gate.status === 'PASS' ? gate.exit_code === 0 && gate.reason === 'OK' :
      gate.status === 'FAIL' && ['TIMEOUT','UNAVAILABLE','EXECUTION_ERROR','INTERRUPTED','NONZERO_EXIT'].includes(gate.reason) &&
      (gate.reason !== 'NONZERO_EXIT' || gate.exit_code !== 0)));
  return valid && report.engineering_status === (report.engineering.every(gate => gate.status === 'PASS') ? 'PASS' : 'FAIL');
}
export function verifySession(directory) {
  try {
    if (!lstatSync(directory).isDirectory()) return false;
    const files = readdirSync(directory).sort();
    if (files.join(',') !== 'manifest.json,manifest.sha256') return false;
    if (files.some(name => !lstatSync(join(directory,name)).isFile())) return false;
    if (lstatSync(join(directory,'manifest.json')).size > 65536 ||
        lstatSync(join(directory,'manifest.sha256')).size !== 80) return false;
    const body = readFileSync(join(directory,'manifest.json'));
    return readFileSync(join(directory,'manifest.sha256'),'utf8') === digest(body) + '  manifest.json\n' &&
      validateManifest(JSON.parse(body.toString('utf8')), directory.split(/[/\\]/).filter(Boolean).at(-1));
  } catch { return false; }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [action = 'run', value = 'core', ...extra] = process.argv.slice(2);
    if (extra.length) throw new Error('Unexpected arguments');
    if (action === 'run') {
      const { directory, report } = runSession(value);
      console.log('Session:', directory);
      process.exitCode = report.engineering_status === 'PASS' ? 0 : 1;
    } else if (action === 'verify') {
      if (!uuid.test(value)) throw new Error('Invalid session ID');
      const valid = verifySession(join(evidence,value));
      console.log(valid ? 'Evidence checksum PASS' : 'Evidence checksum FAIL');
      process.exitCode = valid ? 0 : 1;
    } else throw new Error('Unknown action');
  } catch (error) {
    console.error('LDC operation failed:', error.code ?? 'INVALID_OR_INCOMPLETE_SESSION');
    process.exitCode = 1;
  }
}
