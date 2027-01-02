// BFCache can restore an old wallet header. Use the existing guarded /me
// reader once on restore even when the sync revision has not advanced.
// Preserve the existing wake-up path for every other portal and event.
export function patchPlayerReturn(source){
 const before='Ve=Pe=>{Pe.persisted&&ne.wake()}';
 if(source.split(before).length!==2||!source.includes('async function ht({reload:E=!0}={}){const ne=++U.current,Oe=await p1({read:()=>ce("me"),update:r,unavailable:oe,isCurrent:()=>ne===U.current})'))
  return source;
 return source.replace(before,'Ve=Pe=>{if(!Pe.persisted)return;ne.wake();if(E&&o?.role==="player")void ht({reload:!1}).catch(()=>{})}');
}
