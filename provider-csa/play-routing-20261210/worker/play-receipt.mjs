// A private, login-bound receipt makes the game document a GET. It contains
// the already-created launch, never permission to create another provider game.
import {launchUrl} from './api.mjs';
export const RECEIPT_COOKIE='__Host-sw_play_resume_v1';
const ttl=3600000,utf8=new TextEncoder(),decode=new TextDecoder();
const token=r=>r.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const base64=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
async function context(request,env,game){
 const login=token(request);if(!login||!env.CSA_SECRET)return null;
 const key=await crypto.subtle.importKey('raw',utf8.encode(env.CSA_SECRET),'HKDF',false,['deriveKey']);
 return {key:await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:utf8.encode('superwin-play-document-v1'),info:utf8.encode(new URL(request.url).origin)},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']),aad:utf8.encode(new URL(request.url).origin+'\n'+game+'\n'+login)};
}
export async function sealPlayReceipt(request,env,data,{now=Date.now(),expires=now+ttl}={}){
 const game=data.game_id;
 if(!/^[a-z0-9_-]{1,64}$/.test(game)||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.play_id)||typeof data.game_name!=='string')throw Error('INVALID_PLAY_RECEIPT');
 const c=await context(request,env,game);if(!c)return null;
 const end=Math.min(expires,now+ttl);if(!Number.isSafeInteger(end)||end<=now)return null;
 const payload=utf8.encode(JSON.stringify({v:1,g:game,id:data.play_id,u:launchUrl({launch_url:data.launch_url}),t:data.game_name.slice(0,200),iat:now,exp:end}));
 // Preserve a successful legacy launch if an unusual provider URL cannot fit
 // in a browser cookie; never replay its provider POST to obtain a shorter URL.
 if(payload.byteLength>2600)return null;
 const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:c.aad},c.key,payload));
 return RECEIPT_COOKIE+'='+base64(iv)+'.'+base64(cipher)+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+Math.max(1,Math.floor((end-now)/1000));
}
export async function readPlayReceipt(request,env,game,{now=Date.now()}={}){
 try{
  if(!/^[a-z0-9_-]{1,64}$/.test(game))return null;
  const raw=request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-sw_play_resume_v1=([A-Za-z0-9_.-]{1,3600})(?:;|$)/)?.[1];
  if(!raw)return null;
  const parts=raw.split('.');if(parts.length!==2)return null;
  const iv=bytes(parts[0]);if(iv.length!==12)return null;
  const c=await context(request,env,game);if(!c)return null;
  const value=JSON.parse(decode.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:c.aad},c.key,bytes(parts[1]))));
  if(value.v!==1||value.g!==game||!Number.isSafeInteger(value.iat)||!Number.isSafeInteger(value.exp)||value.iat>now+5000||value.exp<=now||value.exp-value.iat>ttl||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value.id)||typeof value.t!=='string'||value.t.length>200)return null;
  return {game_id:game,play_id:value.id,launch_url:launchUrl({launch_url:value.u}),game_name:value.t};
 }catch{return null;}
}
export function clearPlayReceipt(){return RECEIPT_COOKIE+'=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';}
