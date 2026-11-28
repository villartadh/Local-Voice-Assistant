import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const output='evidence';
mkdirSync(output,{recursive:true});
const tests=[
 ['frontend_unit','npm',['test']],
 ['frontend_build','npm',['run','build']],
 ['rust_core','cargo',['test','--locked','--manifest-path','core/Cargo.toml']]
];
if(process.argv.includes('--browser'))tests.push(['browser_preview','npx',['playwright','test']]);
if(process.argv.includes('--native-check'))tests.push(['native_typecheck','cargo',['check','--locked','--manifest-path','src-tauri/Cargo.toml']]);
if(process.argv.includes('--native'))tests.push(['native_desktop','cargo',['test','--locked','--manifest-path','src-tauri/Cargo.toml']]);
const report={version:JSON.parse(readFileSync('package.json','utf8')).version,timestamp:new Date().toISOString(),platform:process.platform,engineering:[],manual_uat:'PENDING'};
for(const [name,command,args] of tests){
 const executable=process.platform==='win32'&&['npm','npx'].includes(command)?command+'.cmd':command;
 const result=spawnSync(executable,args,{encoding:'utf8',shell:process.platform==='win32'&&executable.endsWith('.cmd'),timeout:900000,maxBuffer:10_000_000});
 // Evidence contains test-output only, no live recordings, prompts, or application settings.
 const log=(result.stdout||'')+'\n'+(result.stderr||'')+(result.error?'\n'+result.error.message:'');
 writeFileSync(join(output,name+'.log'),log);
 report.engineering.push({name,status:result.status===0?'PASS':'FAIL',exit_code:result.status,sha256:createHash('sha256').update(log).digest('hex')}); console.log(name,report.engineering.at(-1).status);
}
const summary=JSON.stringify(report,null,2);
writeFileSync(join(output,'gate.json'),summary);
writeFileSync(join(output,'gate.sha256'),createHash('sha256').update(summary).digest('hex')+'  gate.json\n');
process.exitCode=report.engineering.some(t=>t.status!=='PASS')?1:0;
