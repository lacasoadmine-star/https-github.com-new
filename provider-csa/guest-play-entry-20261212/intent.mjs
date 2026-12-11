// A public route remembered for the existing login continuation, never an
// authorization, account identifier or provider session.
export function rememberEntryPlay(form,win=window){
 try{
  if(form.method.toLowerCase()!=='post')return false;
  const target=new URL(form.action,win.location.href);
  const mode=new win.FormData(form).getAll('mode');
  if(target.origin!==win.location.origin||target.username||target.password||target.search||target.hash||
   !/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(target.pathname)||mode.length!==1||mode[0]!=='real')return false;
  win.sessionStorage.setItem('nextwin:pending-play:v1',JSON.stringify({path:target.pathname}));
  return true;
 }catch{return false;}
}
