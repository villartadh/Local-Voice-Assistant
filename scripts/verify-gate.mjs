import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {gateSteps} from './gate-plan.mjs';
const dir=process.argv[2];
if(!dir||process.argv.length!==3)throw new Error('Usage: node scripts/verify-gate.mjs evidence/gate-SESSION');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const raw=readFileSync(join(dir,'gate.json'));
if(readFileSync(join(dir,'gate.sha256'),'utf8')!==digest(raw)+'  gate.json\n')throw new Error('Manifest checksum mismatch');
const report=JSON.parse(raw);
if(report.schema!==2||report.manual_uat!=='PENDING'||!Array.isArray(report.engineering)||!report.engineering.length)throw new Error('Invalid evidence manifest');
const seen=new Set();
for(const entry of report.engineering){
 if(!Object.hasOwn(gateSteps,entry.name)||seen.has(entry.name)||!['PASS','FAIL'].includes(entry.status)||!/^[a-f0-9]{64}$/.test(entry.sha256))throw new Error('Invalid gate entry');
 seen.add(entry.name);
 if(digest(readFileSync(join(dir,entry.name+'.log')))!==entry.sha256)throw new Error('Log checksum mismatch: '+entry.name);
}
console.log('Evidence checksums verified. Engineering:',report.engineering.every(s=>s.status==='PASS')?'PASS':'FAIL','· Real-device UAT: PENDING. Checksums are integrity checks, not signatures.');
