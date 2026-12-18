// Apply to the verified Provider 182 modules only.
export function improve(m){
 const edit=(key,old,replacement)=>{
  if(m[key].split(old).length!==2)throw Error('Unexpected '+key+' near '+old.slice(0,60));
  m[key]=m[key].replace(old,()=>replacement);
 };
 const gate='security/gate.mjs',worker='worker.mjs';
 // Overlap two signed, read-only identity probes only once a probe slot is
 // granted. The callback belongs to this request, never the rate cache.
 edit(gate,'confirmedPlayerScope(request,env,guard,{fetcher,now}){','confirmedPlayerScope(request,env,guard,{fetcher,now,onProbe}){');
 edit(gate,'if(!await guard.reservePlayerProbe())return null;',`if(!await guard.reservePlayerProbe())return null;
   onProbe?.();`);
 edit(gate,'handleRequestGate(request,env,{fetcher=fetch,now=Date.now}={})','handleRequestGate(request,env,{fetcher=fetch,now=Date.now,onProbe}={})');
 edit(gate,'const player=play?await confirmedPlayerScope(request,env,guard,{fetcher,now}):null;',
 'const player=play?await confirmedPlayerScope(request,env,guard,{fetcher,now,onProbe}):null;');
 edit(gate,`    const quota=await playerGuard.gameRate({path,method});
    result=quota?.status===204?await guard.checkReputation({ip,path,method}):quota;`,`    if(method==='POST'&&path.startsWith('/games/csa_')){
     const [quota,reputation]=await Promise.allSettled([
      Promise.resolve().then(()=>playerGuard.gameRate({path,method})),
      Promise.resolve().then(()=>guard.checkReputation({ip,path,method}))
     ]);
     if(quota.status==='rejected')throw quota.reason;
     if(quota.value?.status!==204)result=quota.value;
     else if(reputation.status==='rejected')throw reputation.reason;
     else result=reputation.value;
    }else{
     const quota=await playerGuard.gameRate({path,method});
     result=quota?.status===204?await guard.checkReputation({ip,path,method}):quota;
    }`);
 const header=`  const identityHeaders=new Headers(request.headers);
  for(const name of ['content-length','content-type','content-encoding'])identityHeaders.delete(name);`;
 edit(worker,header,'');
 const native="  const probe=await previous.fetch(new Request(new URL('/api/machine-session',url.origin),{headers:identityHeaders}),env,ctx);";
 edit(worker,native,`  const probe=await (earlyIdentity||readIdentity(request,env,ctx));`);
 edit(worker,"const login=identityHeaders.get('cookie')","const login=request.headers.get('cookie')");
 const launch=' async function realSession(request,env,ctx,b,{direct=false}={}){return coalesceLaunch(env,request,b,direct,()=>createRealSession(request,env,ctx,b,{direct}));}';
 edit(worker,launch,` async function readIdentity(request,env,ctx){
  const url=new URL(request.url);
${header}
${native}
  // A declined request must never leave a response stream open.
  const session=probe.ok?await probe.json().catch(()=>null):null;
  if(!probe.ok)await probe.body?.cancel().catch(()=>{});
  return {ok:probe.ok,status:probe.status,authenticated:session?.authenticated};
 }
 async function realSession(request,env,ctx,b,{direct=false,earlyIdentity}={}){return coalesceLaunch(env,request,b,direct,()=>createRealSession(request,env,ctx,b,{direct,earlyIdentity}));}`);
 edit(worker,'async function createRealSession(request,env,ctx,b,{direct=false}', 'async function createRealSession(request,env,ctx,b,{direct=false,earlyIdentity}');
 edit(worker,"stage='native_identity_body';const session=await probe.json().catch(()=>null);","stage='native_identity_body';const session=probe;");
 const guard="  if(env.SECURITY_ENFORCE==='true'&&(path.startsWith('/api/')||/^\\/games\\//.test(path))){const checked=await handleRequestGate(request,env);if(checked.status!==204)return checked;}";
 edit(worker,guard,`  let earlyIdentity;
  const onProbe=warmCatalogue&&request.headers.get('x-superwin-play')==='inline-v1'&&
   request.headers.get('accept')==='application/json'&&request.headers.get('content-type')==='application/x-www-form-urlencoded'&&
   (request.headers.get('content-length')??'9')==='9'?()=>{
    earlyIdentity=readIdentity(request,env,ctx).catch(()=>({ok:false,status:503}));
   }:undefined;
`+guard.replace('handleRequestGate(request,env)','handleRequestGate(request,env,{onProbe})'));
 edit(worker,'{direct:directPlay}),data=await result.json()','{direct:directPlay,earlyIdentity}),data=await result.json()');
 // Same trusted handoff on a bookmarked game as on its lobby card. Keep
 // the ordinary POST fallback for older clients or interrupted module loads.
 edit('directory.mjs','catalogue-directory.mjs?v=etb-20261210','catalogue-direct.mjs?v=play-20261218-r3');
 edit('directory.mjs',"script-src 'self'; style-src 'self';","script-src 'self'; connect-src 'self'; style-src 'self';");
 const assets=JSON.parse(m['assets.mjs'].slice(20,-2));
 if(assets['catalogue-direct.mjs']||!assets['preferences.mjs'].body.includes('export function createPlayForm('))throw Error('Unknown browser assets');
 assets['catalogue-direct.mjs']={type:assets['catalogue-directory.mjs'].type,body:`import {createPlayForm} from '/csa-assets-r3/preferences.mjs?v=official-20261218-r1';
const form=document.querySelector('form.play');
if(form&&form.method==='post'&&new FormData(form).get('mode')==='real'){
 const target=new URL(form.action);
 if(target.origin===location.origin&&!target.username&&!target.password&&!target.search&&!target.hash&&/^\\/games\\/csa_[a-z0-9_-]{1,64}$/.test(target.pathname)){
  const direct=createPlayForm(target.pathname,'Play · ETB','');
  direct.classList.add('play');
  form.replaceWith(direct);
 }
}
`};
 m['assets.mjs']='export const assets='+JSON.stringify(assets)+';\n';
 return m;
}
