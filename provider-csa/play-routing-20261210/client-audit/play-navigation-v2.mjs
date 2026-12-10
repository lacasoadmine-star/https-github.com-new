// A Back navigation closes only this game's grant. The original login cookie
// and the other Player sessions remain owned by the existing account service.
export function installGameBack({id,frame,exit,requestEnd,onClose,window:win=window}){
 let finished=false;
 const target=new URL(exit.href,win.location.href);
 if(target.origin!==win.location.origin)throw Error('INVALID_GAME_EXIT_ORIGIN');
 const guard=()=>{
  if(finished)return;
  try{if(win.history.state?.superwinGameBack!==id)win.history.pushState({superwinGameBack:id},'',win.location.href);}catch{}
 };
 const back=()=>{
  if(finished)return;finished=true;
  win.removeEventListener('popstate',back);frame.removeEventListener('load',guard);
  onClose();
  // Keep the explicit end request alive while the browser returns to Games.
  // Its grant ID prevents a late response from closing another game's grant.
  try{void Promise.resolve(requestEnd()).catch(()=>{});}catch{}
  win.location.replace(target.href);
 };
 win.addEventListener('popstate',back);
 frame.addEventListener('load',guard);
 guard();
 return ()=>{finished=true;win.removeEventListener('popstate',back);frame.removeEventListener('load',guard);};
}
