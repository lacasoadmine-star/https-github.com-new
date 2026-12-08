const cache=new WeakMap();
const valid=value=>value==='so'||value==='en';
async function keyFor(chat){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('superwin-language:'+chat));return 'language:'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
function memory(env){let map=cache.get(env);if(!map){map=new Map();cache.set(env,map);}return map;}
export async function readLanguage(env,chat,fallback){
 const map=memory(env),key=await keyFor(chat),local=map.get(key);
 if(local?.until>Date.now())return local.value;
 let value;try{value=await env.BOT_PREFERENCES?.get(key);}catch{}
 if(valid(value)){if(map.size>=5000)map.delete(map.keys().next().value);map.set(key,{value,until:Date.now()+60000});return value;}
 return fallback;
}
export async function saveLanguage(env,chat,value){
 if(!valid(value))return;
 const map=memory(env),key=await keyFor(chat);
 if(map.size>=5000)map.delete(map.keys().next().value);
 map.set(key,{value,until:Date.now()+60000});
 try{await env.BOT_PREFERENCES?.put(key,value,{expirationTtl:2592000});}catch{}
}
