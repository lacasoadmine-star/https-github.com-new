// Temporary owned-inbox delivery probe. No Player, provider game or wallet access.
const equal=async(a,b)=>{const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));const[x,y]=await Promise.all([hash(a),hash(b)]);let n=0;for(let i=0;i<x.length;i++)n|=x[i]^y[i];return n===0;};
export default{async fetch(request,env){
 if(!env.PROBE_TOKEN||!await equal(request.headers.get('x-probe-token')||'',env.PROBE_TOKEN))return new Response('Not found',{status:404});
 const path=new URL(request.url).pathname.replace(/^\/_mail-transport-probe(?=\/)/,'');
 if(path==='/provision')return Response.json(await env.CONTACTS.provision(env.PROBE_PLAYER_ID));
 if(path==='/delivery'){const rows=await env.CONTACTS.notifications(env.PROBE_PLAYER_ID);return Response.json({count:rows.length,cloudflareVerificationReceived:rows.some(r=>/cloudflare/i.test(r.message)&&/verif/i.test(r.message)),messageIds:rows.map(r=>r.id)});}
 return new Response('Not found',{status:404});
}};
