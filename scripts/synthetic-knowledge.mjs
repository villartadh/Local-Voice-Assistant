// Disposable hosted runner fixture; no real model, personal text or user DB.
import {DatabaseSync} from 'node:sqlite';
import {lstatSync,existsSync,realpathSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const source='Synthetic upgrade fixture',model='nomic-embed-text:latest',text='Synthetic upgrade evidence only.';
const embedding='[1,0,0]',digest='a'.repeat(64);
function ordinaryDatabase(path){
 const st=lstatSync(path);
 assert(st.isFile()&&st.size>=100&&st.size<=1024*1024,'Expected regular bounded synthetic SQLite file');
 for(const suffix of ['-journal','-wal','-shm'])assert(!existsSync(path+suffix),'Database must be stopped and checkpointed');
}
export function seedSyntheticKnowledge(path){
 ordinaryDatabase(path);
 const db=new DatabaseSync(path);
 try{
  db.exec('BEGIN IMMEDIATE');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chunks').get().n,0,'Refusing to seed a nonempty database');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM source_revisions').get().n,0,'Refusing to seed nonempty revision data');
  db.prepare('INSERT INTO chunks(source,ordinal,model,text,embedding) VALUES(?,?,?,?,?)')
    .run(source,0,model,text,embedding);
  db.prepare('INSERT INTO source_revisions(source,model_digest,dimensions) VALUES(?,?,?)')
    .run(source,digest,3);
  db.exec('COMMIT');
 }finally{db.close();}
 return verifySyntheticKnowledge(path);
}
export function verifySyntheticKnowledge(path){
 ordinaryDatabase(path);
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok','SQLite integrity check failed');
  const rows=db.prepare('SELECT c.source,c.ordinal,c.model,c.text,c.embedding,r.revision,r.model_digest,r.dimensions FROM chunks c JOIN source_revisions r ON c.source=r.source').all();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chunks').get().n,1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM source_revisions').get().n,1);
  assert.equal(rows.length,1);
  const r=rows[0];
  assert(r.source===source&&r.ordinal===0&&r.model===model&&r.text===text&&
    r.embedding===embedding&&r.revision===1&&r.model_digest===digest&&r.dimensions===3,
    'Synthetic knowledge or revision metadata changed');
  return {integrity:'ok',chunks:1,revision:1,dimensions:3};
 }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const [action,path,...rest]=process.argv.slice(2);
  assert(process.platform==='win32'&&process.env.GITHUB_ACTIONS==='true'&&
    process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.RUNNER_TEMP&&process.env.APPDATA,
    'Only disposable hosted Windows runner');
  assert(['seed','verify'].includes(action)&&path&&!rest.length);
  const expected=join(process.env.APPDATA,'com.localvoice.assistant','knowledge.sqlite3');
  assert(resolve(path).toLowerCase()===resolve(expected).toLowerCase()&&
    realpathSync(path).toLowerCase()===resolve(expected).toLowerCase(),'Unexpected fixture database location');
  console.log(JSON.stringify(action==='seed'?seedSyntheticKnowledge(path):verifySyntheticKnowledge(path)));
 }catch(e){console.error('Synthetic database test failed: '+e.message);process.exitCode=1;}
}
