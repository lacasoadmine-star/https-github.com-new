// Applied to the inspected v202 Worker only. No changes to wallet or success paths.
function replaceOnce(src,from,to){
 if(src.split(from).length!==2)throw Error('Unexpected source: '+from.slice(0,60));
 return src.replace(from,()=>to);
}
// Only the existing, signed public feed can supply the bot. Neither the masked
// identity nor a round reference crosses this service boundary.
export function selectSpotlight(data,lookup,at){
 if(data?.currency!=='ETB'||data.period!=='day'||!Array.isArray(data.winners)||data.winners.length>10)return null;
 let pick=null;
 const cutoff=Math.floor((at-1800000)/3600000)*3600000+1800000;
 for(const row of data.winners){
  const time=Date.parse(row.played_at),minor=row.amount_minor;
  if(!Number.isFinite(time)||time<=cutoff-3600000||time>cutoff||!Number.isSafeInteger(minor)||minor<1)continue;
  const title=lookup(row.game_id)?.name?.trim();
  if(!title||title.length>85||/[\x00-\x1f\x7f<>@#:/\u202a-\u202e\u2066-\u2069]|\b(?:ai|automatic|automatically)\b|\w\.\w/i.test(title))continue;
  if(!pick||minor>pick.minor)pick={minor,title,time};
 }
 return pick;
}
const rpc=String.raw`
 async hourlyHighlight(){
  const at=Date.now();
  const catalog=await readCatalogue(this.env);
  for(const order of ['biggest','recent']){
   try{
    const data=await readCachedWinnerFeed(this.env,'day',{read:sharedRanking,order,ctx:this.ctx});
    const pick=selectSpotlight(data,id=>findOfficialGame(catalog,id),at);
    if(pick)return pick;
   }catch{}
  }
  return null;
 }
`;
// A fresh account READ after an interrupted launch is scoped to the next
// deliberate attempt for that title and login, never a repeat session POST.
const interrupted=String.raw`
const delayed=new WeakMap();
function pendingCheck(env,key,mark=false){
 if(!key)return false;
 let entries=delayed.get(env);
 if(!entries)delayed.set(env,entries=new Map());
 if(!mark){
  const until=entries.get(key);entries.delete(key);
  return until>Date.now();
 }
 if(entries.size>=512)entries.delete(entries.keys().next().value);
 entries.set(key,Date.now()+30000);
}
`;
export function studioHour(src){
 const out={...src};
 out['round-history.mjs']="import {readCachedWinnerFeed} from './wallet-backend.mjs';\nimport {sharedRanking} from './report-read.mjs';\nimport {readCatalogue,findOfficialGame} from './catalogue.mjs';\n"+selectSpotlight.toString()+'\n'+replaceOnce(src['round-history.mjs'],'extends WorkerEntrypoint{','extends WorkerEntrypoint{'+rpc);
 let worker=src['worker.mjs'];
 worker=replaceOnce(worker,'export function installCsa(previous){',interrupted+'\nexport function installCsa(previous){');
 const old='()=>createRealSession(request,env,ctx,b,{direct})';
 worker=replaceOnce(worker,old,`loginHash=>createRealSession(request,env,ctx,b,{direct,scope:loginHash&&loginHash+':'+b.game_id})`);
 worker=replaceOnce(worker,'async function createRealSession(request,env,ctx,b,{direct=false}={})','async function createRealSession(request,env,ctx,b,{direct=false,scope}={})');
 worker=replaceOnce(worker,'const pendingReadiness=login?providerLaunchReadiness(env,url.origin,{slot:parseInt(login.at(-1),16)})',
 `const recheck=pendingCheck(env,scope);
  const pendingReadiness=login&&!recheck?providerLaunchReadiness(env,url.origin,{slot:parseInt(login.at(-1),16)})`);
 worker=replaceOnce(worker,'pendingReadiness||providerLaunchReadiness(env,url.origin)','pendingReadiness||providerLaunchReadiness(env,url.origin,{fresh:recheck})');
 worker=replaceOnce(worker,'}catch(error){reportLaunchStageFailure(stage,error);throw error;}',`}catch(error){
   if(stage==='provider_session' && [502,503,504,520,521,522,523,524].includes(error?.status)){
    pendingCheck(env,scope,true);
    console.warn({event:'studio_gateway_interruption',game:String(b.game_id).slice(0,64),status:error.status});
   }
   reportLaunchStageFailure(stage,error);throw error;
  }`);
 // A native form needs POST/Redirect/GET back to the exact same entry.
 // Its GET never creates or resumes a provider session, even on refresh.
 worker=replaceOnce(worker,'const playId=url.searchParams.get(\'launch\');',`if(!directPlay&&url.search==='?entry=retry')return gameEntryDocument(await listing());
    const playId=url.searchParams.get('launch');`);
 worker=replaceOnce(worker,'{return retry(error instanceof ProviderError?error.code:',`{
    if(directPlay&&!inlinePlay&&[502,503,504,520,521,522,523,524].includes(error?.status)){
      return new Response(null,{status:303,headers:{location:officialGamePath(id)+'?entry=retry','cache-control':'private, no-store','referrer-policy':'same-origin'}});
    }
    return retry(error instanceof ProviderError?error.code:`);
 out['worker.mjs']=worker;
 out['launch-coalescing.mjs']=replaceOnce(src['launch-coalescing.mjs'],'Promise.resolve().then(action)','Promise.resolve().then(()=>action(login))');
 let check=replaceOnce(src['provider-launch-check.mjs'],'read=accountReader(env),slot}', 'read=accountReader(env),slot,fresh=false}');
 out['provider-launch-check.mjs']=replaceOnce(check,'if(cached?.canonical===canonical','if(!fresh&&cached?.canonical===canonical');
 return out;
}
