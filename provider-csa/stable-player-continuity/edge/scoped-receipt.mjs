// Browser receipts are a bounded cache, never Player/session authorization.
// Only an explicit successful launch changes its own game's selector. Delayed
// heartbeats/exit responses can touch UUID cookies only, never another selector.
import {sealPlayReceipt,readPlayReceipt,RECEIPT_COOKIE} from './play-receipt.mjs';

const legacySelector='__Host-sw_play_active_v2';
const gamePrefix='__Host-sw_play_active_v3_';
const grantPrefix='__Host-sw_play_grant_v2_';
const backupName='__Host-sw_play_legacy_v3';
const attributes='; Path=/; Secure; HttpOnly; SameSite=Lax';
const maxGames=8,maxBytes=8192;
const encoder=new TextEncoder();
const isId=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
const isGame=value=>typeof value==='string'&&/^[a-z0-9_-]{1,64}$/.test(value);
const isSealed=value=>typeof value==='string'&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)&&value.length<=3600;
const selector=game=>gamePrefix+game;
const clear=name=>name+'='+attributes+'; Max-Age=0';
const pair=header=>{const first=header.split(';',1)[0],at=first.indexOf('=');return[first.slice(0,at),first.slice(at+1)];};
function jar(request){
 const values=new Map();
 for(const item of(request.headers.get('cookie')||'').split(';')){
  const entry=item.trim(),at=entry.indexOf('=');if(at<1)continue;
  const name=entry.slice(0,at);if(!values.has(name))values.set(name,entry.slice(at+1));
 }
 return values;
}
const owned=name=>name===legacySelector||name===RECEIPT_COOKIE||name===backupName||
 name.startsWith(gamePrefix)&&isGame(name.slice(gamePrefix.length))||
 name.startsWith(grantPrefix)&&isId(name.slice(grantPrefix.length));
const bytes=values=>encoder.encode([...values].map(([name,value])=>name+'='+value).join('; ')).byteLength;
function fits(values){
 return bytes(values)<=maxBytes&&[...values.keys()].filter(n=>n.startsWith(gamePrefix)&&isGame(n.slice(gamePrefix.length))).length<=maxGames&&
  [...values.keys()].filter(n=>n.startsWith(grantPrefix)&&isId(n.slice(grantPrefix.length))).length<=maxGames;
}
function add(values,writes,headers,write=true){
 const proposed=new Map(values);for(const header of headers){const[name,value]=pair(header);proposed.set(name,value);}
 if(!fits(proposed))return false;
 for(const header of headers){const[name,value]=pair(header);values.set(name,value);if(write)writes.set(name,header);}
 return true;
}
async function unseal(request,env,game,sealed,id){
 if(!isSealed(sealed))return null;
 const headers=new Headers(request.headers),login=jar(request).get('sw_session')||'';
 headers.set('cookie','sw_session='+login+'; '+RECEIPT_COOKIE+'='+sealed);
 const result=await readPlayReceipt(new Request(request.url,{headers}),env,game);
 return result&&(!id||result.play_id===id)?result:null;
}
export async function readReceipt(request,env,game){
 if(!isGame(game))return null;
 const values=jar(request),active=values.get(selector(game));
 if(active!==undefined)return isId(active)?unseal(request,env,game,values.get(grantPrefix+active),active):null;
 const old=values.get(legacySelector);
 if(isId(old)){
  const result=await unseal(request,env,game,values.get(grantPrefix+old),old);if(result)return result;
 }
 const original=await unseal(request,env,game,values.get(RECEIPT_COOKIE));if(original)return original;
 // The single pre-v3 active receipt may belong to a different game from the
 // latest compatibility copy. Keep its original AEAD expiry and native check.
 const backup=values.get(backupName);
 if(backup){
  const split=backup.indexOf('~'),id=split>=0?backup.slice(0,split):'',sealed=split>=0?backup.slice(split+1):backup;
  if(isId(id)){const current=await unseal(request,env,game,values.get(grantPrefix+id),id);if(current)return current;}
  const result=await unseal(request,env,game,sealed,isId(id)?id:undefined);if(result)return result;
 }
 // A pre-v2 frame cannot update a selector from heartbeat. Its renewed UUID
 // receipt can outlive its original compatibility copy; inspect at most eight
 // owned UUID receipts, with the same AEAD login/origin/game/expiry checks.
 const candidates=[...values].filter(([name,value])=>name.startsWith(grantPrefix)&&isId(name.slice(grantPrefix.length))&&isSealed(value)).reverse().slice(0,maxGames);
 for(const[name,value]of candidates){const result=await unseal(request,env,game,value,name.slice(grantPrefix.length));if(result)return result;}
 return null;
}
export async function launchCookies(request,env,data){
 const sealed=await sealPlayReceipt(request,env,data);if(!sealed)return[];
 const game=data.game_id,id=data.play_id;if(!isGame(game)||!isId(id))return[];
 const existing=jar(request),keep=new Map([...existing].filter(([name])=>!owned(name))),writes=new Map();
 const grant=sealed.replace(RECEIPT_COOKIE+'=',grantPrefix+id+'=');
 if(!add(keep,writes,[selector(game)+'='+id+attributes,grant]))return[];
 const previous=await readReceipt(request,env,game),oldId=previous?.play_id;
 let backup=existing.get(backupName);
 if(!backup){
  const old=existing.get(legacySelector),oldSealed=isId(old)?existing.get(grantPrefix+old):existing.get(RECEIPT_COOKIE);
  const indexed=isId(old)&&[...existing].some(([name,value])=>name.startsWith(gamePrefix)&&isGame(name.slice(gamePrefix.length))&&value===old);
  if(!indexed&&isSealed(oldSealed))backup=(isId(old)?old:'')+'~'+oldSealed;
 }
 if(backup&&backup.length<=3640&&!/[;\r\n]/.test(backup))add(keep,writes,[backupName+'='+backup+attributes+'; Max-Age=3600'],!existing.has(backupName));
 // Browser cookie creation order keeps the most recently introduced game
 // groups first. The explicit target always wins; eviction never ends a grant.
 const games=[...existing].filter(([name,value])=>name.startsWith(gamePrefix)&&isGame(name.slice(gamePrefix.length))&&isId(value)).reverse();
 for(const[name,other]of games){
  if(name===selector(game))continue;const value=existing.get(grantPrefix+other);
  if(isSealed(value))add(keep,writes,[name+'='+other+attributes,grantPrefix+other+'='+value+attributes+'; Max-Age=3600'],false);
 }
 // Old Workers remain readable where the cache budget permits. A compatibility
 // copy never displaces the explicit game's receipt or its migration backup.
 add(keep,writes,[legacySelector+'='+id+attributes,grant,sealed]);
 for(const[name,value]of [...existing].reverse()){
  if(!name.startsWith(grantPrefix)||!isId(name.slice(grantPrefix.length))||!isSealed(value)||name===grantPrefix+oldId&&oldId!==id||keep.has(name))continue;
  add(keep,writes,[name+'='+value+attributes+'; Max-Age=3600'],false);
 }
 if(oldId&&oldId!==id)keep.delete(grantPrefix+oldId);
 const expired=[...existing.keys()].filter(name=>owned(name)&&!keep.has(name)).map(clear);
 return expired.concat([...writes].filter(([name])=>keep.has(name)).map(([,header])=>header));
}
export async function renewReceipt(request,env,receipt,expires){
 const sealed=await sealPlayReceipt(request,env,receipt,{expires});if(!sealed||!isId(receipt.play_id))return null;
 const target=grantPrefix+receipt.play_id,header=sealed.replace(RECEIPT_COOKIE+'=',target+'='),existing=jar(request);
 // Fixed selectors/legacy copies are immutable from a delayed heartbeat. Only
 // UUID receipt cache entries may be renewed or evicted by this response.
 const keep=new Map([...existing].filter(([name])=>!name.startsWith(grantPrefix)||!isId(name.slice(grantPrefix.length)))),writes=new Map();
 if(!add(keep,writes,[header]))return null;
 for(const[name,value]of [...existing].reverse())if(name!==target&&name.startsWith(grantPrefix)&&isId(name.slice(grantPrefix.length))&&isSealed(value))add(keep,writes,[name+'='+value+attributes+'; Max-Age=3600'],false);
 const expired=[...existing.keys()].filter(name=>name.startsWith(grantPrefix)&&isId(name.slice(grantPrefix.length))&&!keep.has(name)).map(clear);
 return expired.concat([...writes.values()]);
}
export function expireReceipt(_request,id){return isId(id)?clear(grantPrefix+id):null;}
export function expireReadReceipt(_request,id){return isId(id)?clear(grantPrefix+id):null;}
