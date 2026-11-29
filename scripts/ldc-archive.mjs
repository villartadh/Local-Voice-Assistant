import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';

const hash = data => createHash('sha256').update(data).digest('hex');
export const validId = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
const profiles = { targeted: ['frontend_unit'], core: ['frontend_unit','frontend_build','rust_core'], full: ['frontend_unit','frontend_build','rust_core','browser_preview','native_desktop'] };
const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
export function validateManifest(m) {
  if (!exact(m,['schema','session','started','finished','version','revision','clean_source','platform','architecture','profile','engineering','engineering_status','manual_uat','release_promotion','privacy'])) return false;
  if (m.schema !== 1 || !validId(m.session) || !timestamp(m.started) || !timestamp(m.finished) || m.finished < m.started ||
      typeof m.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.version) ||
      !(m.revision === null || (typeof m.revision === 'string' && /^[a-f0-9]{40}$/.test(m.revision))) ||
      ![true,false,null].includes(m.clean_source) || !['win32','linux','darwin'].includes(m.platform) ||
      !['x64','arm64','ia32','arm','riscv64','ppc64','s390x','loong64'].includes(m.architecture) ||
      !Object.hasOwn(profiles,m.profile) || !Array.isArray(m.engineering) ||
      m.manual_uat !== 'PENDING' || m.release_promotion !== 'NOT_PROMOTED' || m.privacy !== 'ALLOWLIST_ONLY') return false;
  const names = profiles[m.profile];
  if (m.engineering.length !== names.length || !m.engineering.every((g,i) =>
    exact(g,['name','status','exit_code','reason','duration_ms']) && g.name === names[i] &&
    ['PASS','FAIL'].includes(g.status) && (g.exit_code === null || Number.isSafeInteger(g.exit_code)) &&
    ['OK','TIMEOUT','UNAVAILABLE','EXECUTION_ERROR','INTERRUPTED','NONZERO_EXIT'].includes(g.reason) &&
    (g.status === 'PASS' ? g.exit_code === 0 && g.reason === 'OK' : g.reason !== 'OK' && (g.reason !== 'NONZERO_EXIT' || g.exit_code !== 0)) &&
    Number.isSafeInteger(g.duration_ms) && g.duration_ms >= 0)) return false;
  return m.engineering_status === (m.engineering.every(g => g.status === 'PASS') ? 'PASS' : 'FAIL');
}
export function readVerifiedSession(directory) {
  if (!lstatSync(directory).isDirectory() || readdirSync(directory).sort().join(',') !== 'manifest.json,manifest.sha256') throw new Error('INVALID_SESSION');
  for (const name of ['manifest.json','manifest.sha256']) {
    const stat = lstatSync(join(directory,name));
    if (!stat.isFile() || stat.size > 32768) throw new Error('INVALID_SESSION_FILE');
  }
  const body = readFileSync(join(directory,'manifest.json'));
  if (readFileSync(join(directory,'manifest.sha256'),'utf8') !== hash(body) + '  manifest.json\n') throw new Error('CHECKSUM_MISMATCH');
  const manifest = JSON.parse(body);
  if (!validateManifest(manifest) || basename(directory) !== manifest.session) throw new Error('UNSAFE_MANIFEST');
  return manifest;
}
// ZIP STORE format, with fixed safe entry names and CRC-32, no external binary.
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit=0;bit<8;bit++) crc = (crc>>>1) ^ ((crc&1) ? 0xedb88320 : 0);
  }
  return (crc^0xffffffff)>>>0;
}
export function makeSupportZip(manifest) {
  if (!validateManifest(manifest)) throw new Error('UNSAFE_MANIFEST');
  const body = Buffer.from(JSON.stringify(manifest,null,2)+'\n');
  const entries = [['manifest.json',body],['manifest.sha256',Buffer.from(hash(body)+'  manifest.json\n')]];
  const locals=[], centers=[];
  let offset=0;
  for (const [name,data] of entries) {
    const filename=Buffer.from(name), crc=crc32(data);
    const local=Buffer.alloc(30), center=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20,4); local.writeUInt16LE(33,12);
    local.writeUInt32LE(crc,14); local.writeUInt32LE(data.length,18); local.writeUInt32LE(data.length,22); local.writeUInt16LE(filename.length,26);
    center.writeUInt32LE(0x02014b50); center.writeUInt16LE(20,4); center.writeUInt16LE(20,6); center.writeUInt16LE(33,14);
    center.writeUInt32LE(crc,16); center.writeUInt32LE(data.length,20); center.writeUInt32LE(data.length,24); center.writeUInt16LE(filename.length,28); center.writeUInt32LE(offset,42);
    locals.push(local,filename,data); centers.push(center,filename); offset+=local.length+filename.length+data.length;
  }
  const central=Buffer.concat(centers), end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length,8); end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(central.length,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,central,end]);
}
export function archiveSession(directory, destination) {
  const manifest=readVerifiedSession(directory);
  const zip=makeSupportZip(manifest);
  mkdirSync(destination,{recursive:true});
  const output=join(destination,manifest.session+'.zip');
  writeFileSync(output,zip,{flag:'wx'});
  return { output, sha256:hash(zip) };
}
export function listSessions(parent) {
  try { return readdirSync(parent).filter(validId).map(id=>{
    try { const m=readVerifiedSession(join(parent,id)); return {id,profile:m.profile,status:m.engineering_status,finished:m.finished,manual_uat:m.manual_uat}; }
    catch { return {id,status:'INVALID_OR_INCOMPLETE'}; }
  }).sort((a,b)=>(b.finished??'').localeCompare(a.finished??'')); }
  catch (e) { if(e.code==='ENOENT') return []; throw e; }
}
