// BFCache can restore an old wallet header. Use the existing guarded /me
// reader once on restore even when the sync revision has not advanced.
// Preserve the existing wake-up path for every other portal and event.
export function patchPlayerReturn(source){
 const before='Ve=Pe=>{Pe.persisted&&ne.wake()}';
 if(source.split(before).length!==2||!source.includes('async function ht({reload:E=!0}={}){const ne=++U.current,Oe=await p1({read:()=>ce("me"),update:r,unavailable:oe,isCurrent:()=>ne===U.current})'))
  return source;
 return source.replace(before,'Ve=Pe=>{if(!Pe.persisted)return;ne.wake();if(E&&o?.role==="player")void ht({reload:!1}).catch(()=>{})}');
}

// Format the canonical wallet's integer minor units without floating point.
// A missing or foreign balance must not be presented as a real zero ETB.
export function swPlayerAmount(profile,unit=true){
 const value=profile?.balance;
 const valid=typeof value==='number'||typeof value==='string'&&/^\d+$/.test(value);
 if(!valid||!Number.isSafeInteger(Number(value))||Number(value)<0||
    profile.currency!==undefined&&profile.currency!=='ETB')return '—';
 const digits=String(Number(value)).padStart(3,'0');
 const whole=digits.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,',');
 return whole+'.'+digits.slice(-2)+(unit?' ETB':'');
}

// A mobile tab can regain visibility without a persisted pageshow. Revision
// polling alone may skip /me after returning from a game in another tab.
// Use the existing guarded reader. Collapse the paired restore events without
// suppressing a new hide/return. Never use launch data as a balance.
export function swPlayerResume(sync,refresh,active,doc,now=Date.now){
 let hidden=!!doc.hidden,lastVisible=-Infinity;
 function resume(restored){
  if(!active())return;
  const at=now();
  if(doc.hidden){hidden=true;return;}
  if(!hidden&&(!restored||at-lastVisible<750))return;
  hidden=false;
  lastVisible=at;
  void refresh({reload:false}).catch(()=>{});
 }
 return {
  wake(event){
   sync.wake();
   if(event?.type==='visibilitychange')resume(false);
  },
  show(event){
   if(!event.persisted)return;
   sync.wake();
   resume(true);
  }
 };
}

export const playerAmountRevision='wallet-amount-20270102-r1';

export function patchPlayerAmount(source){
 if(source.includes('/*sw-player-amount-v1*/'))return source;
 const edits=[
  ['const Oe=()=>ne.wake(),Ve=Pe=>{if(!Pe.persisted)return;ne.wake();if(E&&o?.role==="player")void ht({reload:!1}).catch(()=>{})}',
   'const {wake:Oe,show:Ve}=swPlayerResume(ne,ht,()=>E&&o?.role==="player",document)'],
  ['children:[rc(c.balance)," ETB"]','children:[swPlayerAmount(c)]'],
  ["children:[rc(user.balance),' ETB']","children:[swPlayerAmount(user)]"],
  ['children:[f?"••••":jt(c.balance),a.jsx("small",{children:"ETB"})]',
   'children:[f?"••••":swPlayerAmount(c,false),(f||swPlayerAmount(c,false)!=="—")&&a.jsx("small",{children:"ETB"})]']
 ];
 // Leave an unfamiliar bundle intact. A presentation release may not break login.
 if(edits.some(([anchor])=>source.split(anchor).length!==2))return source;
 for(const [from,to] of edits)source=source.replace(from,()=>to);
 return source+'\n/*sw-player-amount-v1*/\n'+swPlayerAmount.toString()+'\n'+swPlayerResume.toString()+'\n';
}
