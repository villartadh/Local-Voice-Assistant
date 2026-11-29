import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const json=path=>JSON.parse(read(path));
function packageVersion(text, name, section) {
  const blocks=text.split(/^\[\[?[^\]]+\]\]?\s*$/m);
  const headings=[...text.matchAll(/^\[\[?([^\]]+)\]\]?\s*$/gm)];
  const matches=blocks.slice(1).filter((body,i)=>headings[i][1]===section && body.match(/^name\s*=\s*"([^"]+)"\s*$/m)?.[1]===name);
  assert.equal(matches.length,1,'exactly one '+name+' '+section);
  const versions=[...matches[0].matchAll(/^version\s*=\s*"([^"]+)"\s*$/gm)];
  assert.equal(versions.length,1,'exactly one '+name+' version');
  return versions[0][1];
}
test('candidate release version is consistent across frontend, Rust and installer metadata',()=>{
  const version=json('package.json').version;
  assert.match(version,/^\d+\.\d+\.\d+$/);
  const lock=json('package-lock.json');
  const versions={
    npm_lock:lock.version,
    npm_root:lock.packages[''].version,
    tauri:json('src-tauri/tauri.conf.json').version,
    core:packageVersion(read('core/Cargo.toml'),'voice-core','package'),
    core_lock:packageVersion(read('core/Cargo.lock'),'voice-core','package'),
    native:packageVersion(read('src-tauri/Cargo.toml'),'local-voice-assistant','package'),
    native_lock:packageVersion(read('src-tauri/Cargo.lock'),'local-voice-assistant','package'),
    native_core_lock:packageVersion(read('src-tauri/Cargo.lock'),'voice-core','package')
  };
  for(const [location,value] of Object.entries(versions))assert.equal(value,version,location+' version mismatch');
});
