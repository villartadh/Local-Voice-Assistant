import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {gateSteps,gatePlan} from './gate-plan.mjs';
const plan=gatePlan(process.argv.slice(2));
mkdirSync('evidence',{recursive:true});
const output=mkdtempSync(join('evidence','gate-'));
const metadata=spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8',timeout:5000});
const commit=metadata.stdout?.trim();
const dirty=spawnSync('git',['status','--porcelain','--untracked-files=normal'],{encoding:'utf8',timeout:5000});
const report={schema:2,session:output.split(/[\\/]/).at(-1),version:JSON.parse(readFileSync('package.json','utf8')).version,timestamp:new Date().toISOString(),platform:process.platform,profile:plan.profile,commit:/^[a-f0-9]{40}$/.test(commit??'')?commit:null,working_tree_dirty:dirty.status===0?!!dirty.stdout?.trim():null,engineering:[],manual_uat:'PENDING'};
for(const name of plan.steps){
 const [command,args]=gateSteps[name];
 const executable=process.platform==='win32'&&['npm','npx'].includes(command)?command+'.cmd':command;
 const start=performance.now();
 const result=spawnSync(executable,args,{encoding:'utf8',shell:process.platform==='win32'&&executable.endsWith('.cmd'),timeout:900000,maxBuffer:10_000_000});
 // Test logs may contain developer paths or errors. Keep them local, never
 // include them in the runtime support ZIP, and review before sharing.
 const log=(result.stdout||'')+'\n'+(result.stderr||'')+(result.error?'\n'+result.error.message:'');
 const filename=name+'.log';
 writeFileSync(join(output,filename),log,{flag:'wx'});
 report.engineering.push({name,status:result.status===0?'PASS':'FAIL',exit_code:result.status,duration_ms:Math.round(performance.now()-start),sha256:createHash('sha256').update(log).digest('hex')});
 console.log(name,report.engineering.at(-1).status);
}
const summary=JSON.stringify(report,null,2);
writeFileSync(join(output,'gate.json'),summary,{flag:'wx'});
writeFileSync(join(output,'gate.sha256'),createHash('sha256').update(summary).digest('hex')+'  gate.json\n',{flag:'wx'});
console.log('Evidence:',output);
process.exitCode=report.engineering.some(t=>t.status!=='PASS')?1:0;
