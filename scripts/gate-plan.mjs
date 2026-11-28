// Fixed command allowlist. A gate can never execute a command from a manifest.
export const gateSteps=Object.freeze({
 frontend_unit:['npm',['test']],
 frontend_build:['npm',['run','build']],
 rust_core:['cargo',['test','--locked','--manifest-path','core/Cargo.toml']],
 browser_preview:['npx',['playwright','test']],
 native_typecheck:['cargo',['check','--locked','--manifest-path','src-tauri/Cargo.toml']],
 native_desktop:['cargo',['test','--locked','--manifest-path','src-tauri/Cargo.toml']]
});
export function gatePlan(args){
 const frontend=['frontend_unit','frontend_build'];
 const profiles={
  frontend,core:[...frontend,'rust_core'],browser:[...frontend,'browser_preview'],
  native:[...frontend,'native_desktop'],full:[...frontend,'rust_core','browser_preview','native_desktop']
 };
 if(args[0]==='--profile'){
  if(args.length!==2||!Object.hasOwn(profiles,args[1]))throw new Error('Use --profile frontend|core|browser|native|full');
  return {profile:args[1],steps:profiles[args[1]]};
 }
 const flags=['--browser','--native-check','--native'];
 if(args.some(a=>!flags.includes(a))||new Set(args).size!==args.length)throw new Error('Unknown or duplicate gate option');
 return {profile:args.length?'custom':'core',steps:[...profiles.core,...(args.includes('--browser')?['browser_preview']:[]),...(args.includes('--native-check')?['native_typecheck']:[]),...(args.includes('--native')?['native_desktop']:[])]};
}
