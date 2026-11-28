// Versioned, immutable rollback fixture pins. No installer execution in JS.
import {readFileSync} from 'node:fs';
const pins=JSON.parse(readFileSync(new URL('./prior-candidates.json',import.meta.url),'utf8'));
export const upgradeChecks=Object.freeze([
 'prior_candidate_verified','prior_startup_liveness','upgrade_backup_verified',
 'upgrade_state_preserved','upgrade_startup_liveness','rollback_state_preserved',
 'rollback_startup_liveness'
]);
export function priorPin(version){
 const pin=Object.hasOwn(pins,version)?pins[version]:null;
 if(!pin)throw new Error('No reviewed prior candidate pin for '+version);
 return {...pin};
}
export function verifyPriorIdentity(version,actual){
 const expected=priorPin(version);
 if(!actual||Object.keys(actual).length!==Object.keys(expected).length||
   !Object.entries(expected).every(([k,v])=>actual[k]===v))
  throw new Error('Prior candidate identity differs from reviewed pin');
 return expected;
}
