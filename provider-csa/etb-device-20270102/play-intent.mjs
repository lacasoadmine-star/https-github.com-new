// Version both entry points together so the login handoff and Play button
// share one in-flight request. Never send a second request on a double tap.
export const walletRevision='wallet-return-20270102-r1';
export const etbNotice='If this game shows USD, exit before betting. Your wallet uses ETB.';
export function annotateEtb(source){
 const anchor='content.append(art);';
 if(source.split(anchor).length!==2)return source;
 return source.replace(anchor,anchor+`if(game.id==='csa_69877'){
  const warning=element('p','restored-sheet-note',${JSON.stringify(etbNotice)});
  warning.setAttribute('role','note');
  warning.style.cssText='display:block!important;color:#ffe298;font-size:14px;line-height:1.35;margin:6px 0';
  content.append(warning);
 }`);
}
export function playAssets(assets){
 let source=assets['preferences.mjs'].body;
 function edit(from,to){
  if(source.split(from).length!==2)throw Error('Review Play source '+from.slice(0,32));
  source=source.replace(from,()=>to);
 }
 const start=source.indexOf('// Different cards share');
 const end=source.indexOf(' try{sessionStorage.setItem(PENDING_PLAY');
 if(start<0||end<=start)throw Error('Review Play handlers');
 edit(source.slice(start,end),`// A second tap on the same title shares its Play request. A new selection
// waits for the prior result and supersedes its navigation, including login.
export function beginPlay(path,form=null){
 if(!permitted(path))return Promise.reject(Error('Select a game from Games.'));
 const dialog=form?.closest('dialog');
 const visible=()=>!form||(form.isConnected&&(!dialog||dialog.open));
 const prior=playInFlight;
 if(prior?.path===path){prior.visible=visible;return prior.promise;}
 const ticket={path,visible};
 playInFlight=ticket;
 const current=()=>playInFlight===ticket&&ticket.visible();
 ticket.promise=(async()=>{
  if(prior)await prior.promise.catch(()=>{});
  if(!current())throw Error('PLAY_CANCELLED');
  await launchPlay(path,current,()=>playInFlight===ticket);
 })().catch(error=>{
  if(playInFlight===ticket)playInFlight=null;
  throw error;
 });
 return ticket.promise;
}
async function launchPlay(path,current,owns){
`);
 edit('  const data=await response.json();',`  const data=await response.json();
  if(!current())throw Error('PLAY_CANCELLED');`);
 edit("if(!response.ok)throw Error('PLAY_NOT_OPENED');",`if(!response.ok){
   if(['PROVIDER_CURRENCY_MISMATCH','CURRENCY_NOT_ENABLED','CURRENCY_NOT_SUPPORTED_BY_GAME'].includes(data?.error))throw Error('ETB_UNAVAILABLE');
   if(data?.error==='PROVIDER_SESSION_INVALID')throw Error('UNVERIFIED_PLAY');
   throw Error('PLAY_NOT_OPENED');
  }`);
 edit('try{await beginPlay(path);}', 'try{await beginPlay(path,form);}');
 edit("catch{button.textContent='Try Play Now again';button.title='The game did not open. Please try Play again.';",
  `catch(error){
   const reason=error.message==='ETB_UNAVAILABLE'?'ETB unavailable':error.message==='UNVERIFIED_PLAY'?'Session not verified':'';
   button.textContent=reason||'Try Play Now again';button.title=reason||'The game did not open. Please try Play again.';`);
 // BFCache restoration can precede the old fetch promise's rejection. Keep
 // the new login return target when that old promise finishes.
 edit('}catch(error){try{sessionStorage.removeItem(PENDING_PLAY);}', '}catch(error){try{if(pendingPlay(path)&&(!playInFlight||playInFlight.path!==path||owns()))sessionStorage.removeItem(PENDING_PLAY);}');
 edit("window.addEventListener(event,()=>{playInFlight=null;", "window.addEventListener(event,e=>{if(event==='pageshow'&&!e.persisted)return;playInFlight=null;");
 const resume=assets['play-resume.mjs'].body;
 const old='preferences.mjs?v=tap-sheet-20261225-r2';
 if(resume.split(old).length!==2)throw Error('Review login return script');
 return {'preferences.mjs':source,'play-resume.mjs':resume.replace(old,'preferences.mjs?v='+walletRevision)};
}
