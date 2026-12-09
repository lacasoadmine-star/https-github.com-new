// Share only requests that are still running for the same authenticated
// browser, game, device and grant. Completed launch URLs are never cached.
const launches=new WeakMap();
export async function coalesceLaunch(env,request,body,direct,action){
 let pending=launches.get(env);if(!pending){pending=new Map();launches.set(env,pending);}
 const cookie=request.headers.get('cookie')||'';
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(cookie));
 const identity=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 const key=JSON.stringify([new URL(request.url).origin,identity,body.game_id,body.play_id||null,body.device||'desktop',direct,body.profile!==undefined]);
 let result=pending.get(key);
 if(!result){
  if(pending.size>=256)return action();
  result=(async()=>{const response=await action();return {status:response.status,statusText:response.statusText,headers:[...response.headers],body:await response.arrayBuffer()};})();
  pending.set(key,result);
  result.then(()=>{if(pending.get(key)===result)pending.delete(key);},()=>{if(pending.get(key)===result)pending.delete(key);});
 }
 const response=await result;
 return new Response(response.body.slice(0),response);
}
