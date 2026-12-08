import {ProviderError} from '../api.mjs';
import {walletBackend} from '../wallet-backend.mjs';
import {addressFor,mailboxAction} from './core.mjs';
export async function providerContact(profile,env){
 if(profile.email)return {email:profile.email,managed:false};
 if(!env.PLAYER_CONTACTS)return {managed:false};
 try{
  const mailbox=await env.PLAYER_CONTACTS.provision(profile.player_id);
  if(mailbox.address!==addressFor(profile.player_id,'players.superwinn.net'))throw Error('MAILBOX_IDENTITY_MISMATCH');
  return {email:mailbox.address,managed:true};
 }catch{throw new ProviderError('PLAYER_CONTACT_CONNECTION_UNAVAILABLE',503);}
}
export async function playerMessages(request,env){
 const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 if(!['GET','POST'].includes(request.method))return json({error:'METHOD_NOT_ALLOWED'},405);
 if(request.method==='POST'&&(request.headers.get('origin')!==new URL(request.url).origin||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||'')))return json({error:'INVALID_ORIGIN_OR_CONTENT_TYPE'},403);
 const response=await walletBackend(env,'/api/csa/session',{method:'GET',headers:{cookie:request.headers.get('cookie')||''}}),profile=await response.json();
 if(!response.ok||!profile.player_id)return json({error:profile.error||'PLAYER_LOGIN_REQUIRED'},response.ok?401:response.status);
 let action;
 if(request.method==='POST'){
  const raw=await request.text();if(raw.length>16000)return json({error:'BODY_TOO_LARGE'},413);
  try{action=JSON.parse(raw);mailboxAction(action);}catch{return json({error:'INVALID_MAILBOX_ACTION'},400);}
 }
 if(!env.PLAYER_CONTACTS)return json([]);
 try{return json(await env.PLAYER_CONTACTS.notifications(profile.player_id,action));}
 catch(error){if(error.message?.includes('MAILBOX_NOT_PROVISIONED'))return json([]);return json({error:'MESSAGES_UNAVAILABLE'},503);}
}
