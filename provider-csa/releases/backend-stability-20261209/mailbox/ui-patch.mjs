const MARKER='/*nextwin-existing-player-inbox-v1*/';
// Installed only inside the existing Player Notifications component. Staff
// notifications and the original wallet notification requests remain native.
export async function swProviderNotifications(payload){
 const prefix='provider-mail:',isMail=id=>typeof id==='string'&&id.startsWith(prefix),calls=[];
 if(payload!==undefined){
  if(payload.read_all===true||payload.action==='archive_all'){calls.push(ce('notifications',payload),ce('csa/messages',payload));}
  else if(payload.action==='restore'){
   const ids=Array.isArray(payload.ids)?payload.ids:[],native=ids.filter(id=>!isMail(id)),mail=ids.filter(isMail);
   if(native.length)calls.push(ce('notifications',{...payload,ids:native}));if(mail.length)calls.push(ce('csa/messages',{...payload,ids:mail}));
  }else calls.push(ce(isMail(payload.id)?'csa/messages':'notifications',payload));
  await Promise.all(calls);
 }
 const [native,mail]=await Promise.all([ce('notifications'),ce('csa/messages')]);
 if(!Array.isArray(native)||!Array.isArray(mail))throw Error('Messages could not be read.');
 return [...native,...mail].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
}
export function patchPlayerMailbox(source){
 if(source.includes(MARKER))return source;
 const start=source.indexOf('function T1({action:c}){'),end=source.indexOf('const nc=',start);if(start<0||end<start)throw Error('PLAYER_INBOX_ANCHOR_DRIFT');
 let section=source.slice(start,end);
 for(const [from,to] of [
  ['function T1({action:c}){','function T1({action:c,providerInbox:swPlayerInbox=false}){const swInboxApi=swPlayerInbox?swProviderNotifications:(payload)=>ce("notifications",payload);'],
  ['ce("notifications")','swInboxApi()'],['ce("notifications",q)','swInboxApi(q)'],
  ['a.jsx("b",{children:"Wallet Transaction"})','a.jsx("b",{children:q.kind==="provider_mail"?q.title:"Wallet Transaction"})']
 ]){if(section.split(from).length!==2)throw Error('PLAYER_INBOX_ANCHOR_DRIFT');section=section.replace(from,to);}
 const target='p.kind==="notifications"&&a.jsx(T1,{action:Ne})';if(source.split(target).length!==2)throw Error('PLAYER_INBOX_ROLE_ANCHOR_DRIFT');
 return (source.slice(0,start)+section+source.slice(end)).replace(target,'p.kind==="notifications"&&a.jsx(T1,{action:Ne,providerInbox:!be})')+'\n'+swProviderNotifications.toString()+'\n'+MARKER+'\n';
}
