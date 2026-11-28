// Verify the exact previously reviewed artifact without executing it.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {priorPin,verifyPriorIdentity} from './prior-candidate-pin.mjs';
import {verifyCandidate} from './verify-candidate.mjs';
export function verifyPriorPackage(version,directory){
 const pin=priorPin(version);
 const {manifest:m}=verifyCandidate({directory,manifestSha256:pin.manifest_sha256,
   checkoutSha:pin.checkout_sha,runId:pin.run_id});
 return verifyPriorIdentity(version,{version:m.version,run_id:m.ci.run_id,
   checkout_sha:m.source.checkout_sha,tree_sha:m.source.tree_sha,
   manifest_sha256:pin.manifest_sha256,installer_filename:m.installer.filename,
   installer_sha256:m.installer.sha256,installed_application_sha256:m.installer.installed_application_sha256});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const [version,directory,...rest]=process.argv.slice(2);
  if(!version||!directory||rest.length)throw new Error('Usage: prior-candidate.mjs VERSION DIRECTORY');
  console.log(JSON.stringify(verifyPriorPackage(version,directory)));
 }catch(e){console.error('Prior candidate verification failed: '+e.message);process.exitCode=1;}
}
