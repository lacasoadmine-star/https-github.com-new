async ({page})=>{
 const plan=__AUDIT_PLAN__;
 if(plan.schema!=='zplay/public-release-audit/v1'||plan.origin!=='https://superwin-player.apdiy61.workers.dev')throw Error('AUDIT_PLAN');
 // Cloudflare's script runner does not implement an outbound request context
 // here. Fetch in the actual live-origin browser and retain real HTTP headers.
 if(new URL(page.url()).origin!==plan.origin)throw Error('LIVE_ORIGIN_REQUIRED');
 return page.evaluate(async plan=>{
 const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const rows=[];
 const check=async(pin,method='GET',kind='asset')=>{
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),20000);
  try{
   const response=await fetch(plan.origin+pin.path,{method,redirect:'manual',cache:'no-store',signal:abort.signal});
   const headers=Object.fromEntries(response.headers),bytes=new Uint8Array(await response.arrayBuffer());
   const row={kind,method,path:pin.path,status:response.status,release:headers['x-zplay-release']||null,size:bytes.length,sha256:method==='GET'?await hash(bytes):null,issues:[]};
   if(row.status!==200)row.issues.push('HTTP_STATUS');
   if(pin.release&&row.release!==pin.release)row.issues.push('RELEASE_MISMATCH');
   if(method==='GET'&&row.size!==pin.size)row.issues.push('SIZE_MISMATCH');
   if(method==='GET'&&row.sha256!==pin.sha256)row.issues.push('HASH_MISMATCH');
   if(method==='HEAD'&&bytes.length)row.issues.push('HEAD_BODY');
   if(pin.type&&headers['content-type']?.split(';')[0]!==pin.type.split(';')[0])row.issues.push('MIME_MISMATCH');
   rows.push(row);
  }catch(error){rows.push({kind,method,path:pin.path,issues:['REQUEST_FAILED'],error:String(error.message||error)});}
  finally{clearTimeout(timer);}
 };
 for(const pin of plan.launches){await check(pin,'GET','launch');await check(pin,'HEAD','launch');}
 let index=0;
 await Promise.all(Array.from({length:6},async()=>{while(index<plan.assets.length)await check(plan.assets[index++]);}));
 rows.sort((a,b)=>(a.kind+a.path+a.method).localeCompare(b.kind+b.path+b.method));
 return {schema:'zplay/public-release-audit-result/v1',transport:'actual-live-page-fetch',checkedAt:new Date().toISOString(),origin:plan.origin,checks:rows.length,failed:rows.filter(x=>x.issues.length).length,productionTransactions:0,rows};
 },plan);
}
