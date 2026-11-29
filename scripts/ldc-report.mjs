import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { listSessions, readVerifiedSession } from './ldc-archive.mjs';

const escape = value => String(value).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels = { frontend_unit:'Interface regression tests', frontend_build:'Production build', rust_core:'Core engine tests', browser_preview:'Interface workflows', native_desktop:'Native desktop tests' };
const reasons = { OK:'Completed', NONZERO_EXIT:'Test failed', TIMEOUT:'Timed out', UNAVAILABLE:'Required tool missing', EXECUTION_ERROR:'Could not execute test', INTERRUPTED:'Interrupted' };
export function renderReport(parent) {
  const rows = listSessions(parent).map(s=>{
    try { return {id:s.id,manifest:readVerifiedSession(join(parent,s.id))}; }
    catch { return {id:s.id,manifest:null}; }
  });
  const passed=rows.filter(s=>s.manifest?.engineering_status==='PASS').length;
  const failed=rows.filter(s=>s.manifest?.engineering_status==='FAIL').length;
  const sections=rows.map(({id,manifest:m})=>{
    if(!m) return '<details><summary><span class="bad">Invalid or incomplete</span> '+escape(id)+'</summary><p>Evidence cannot be verified. No diagnostic data displayed.</p></details>';
    return '<details><summary><span class="'+(m.engineering_status==='PASS'?'good':'bad')+'">'+escape(m.engineering_status)+'</span> '+escape(m.profile)+' · '+escape(m.finished)+'</summary><p>Session: '+escape(id)+' · Version '+escape(m.version)+' · '+escape(m.platform)+' / '+escape(m.architecture)+'</p><p>Revision: '+escape(m.revision??'Unknown')+' · Source: '+(m.clean_source===true?'Clean':m.clean_source===false?'Modified — not release evidence':'Unknown')+'</p><table><thead><tr><th>Check</th><th>Result</th><th>Reason</th><th>Time (ms)</th></tr></thead><tbody>'+m.engineering.map(g=>'<tr><td>'+escape(labels[g.name])+'</td><td>'+escape(g.status)+'</td><td>'+escape(reasons[g.reason])+'</td><td>'+escape(g.duration_ms)+'</td></tr>').join('')+'</tbody></table></details>';
  }).join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>Voice Assistant | Diagnostic monitor</title><style>body{font:16px system-ui,sans-serif;background:#111827;color:#e5e7eb;margin:0;padding:clamp(12px,4vw,40px)}main{max-width:1000px;margin:auto}h1{font-size:clamp(24px,4vw,36px)}.muted{color:#aebbd0}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}.tile,details{background:#1e293b;border:1px solid #475569;border-radius:12px;padding:16px;margin-bottom:12px}.tile strong{display:block;font-size:28px}.good{color:#86efac}.bad{color:#fca5a5}summary{cursor:pointer;overflow-wrap:anywhere;font-weight:600}summary:focus-visible{outline:2px solid #93c5fd}p{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:8px;border-bottom:1px solid #475569;overflow-wrap:anywhere}@media(max-width:500px){td,th{padding:4px;font-size:12px}}</style></head><body><main><p class="muted">LOCAL DEVELOPMENT COMPANION · OFFLINE SNAPSHOT</p><h1>Diagnostic monitor</h1><p>Expand a session to inspect its verified engineering results. Regenerate this report to refresh it.</p><div class="grid"><div class="tile">Passed<strong class="good">'+passed+'</strong></div><div class="tile">Failed<strong class="bad">'+failed+'</strong></div><div class="tile">Invalid / incomplete<strong>'+ (rows.length-passed-failed)+'</strong></div><div class="tile">Physical UAT<strong>Pending</strong></div></div><p class="muted">No stable release promotion. Checksums detect changes, not authenticity. Targeted tests do not imply full acceptance.</p><h2>Session history</h2>'+(sections||'<p>No sessions found. Run a test gate first.</p>')+'</main></body></html>';
}
export function writeReport(parent,destination) {
  const html=renderReport(parent);
  mkdirSync(destination,{recursive:true});
  const output=join(destination,'diagnostics-'+randomUUID()+'.html');
  writeFileSync(output,html,{flag:'wx'});
  return output;
}
