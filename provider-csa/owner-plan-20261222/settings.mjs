// No wallet access. Append-only versions, keyed by the verified Owner.
export async function settings(request,env){
 const u=new URL(request.url),post=request.method==='POST';
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Vary':'Cookie'}});
 const deny=()=>reply({error:'OWNER_REQUIRED'},403);
 if(env.PORTAL!=='agent'||!['https://agentsystem.superwinn.net','https://agent.superwinn.net'].includes(u.origin)||!request.headers.get('cookie')||
 request.headers.get('x-owner-plan')!=='1'||request.headers.get('sec-fetch-site')!=='same-origin'||(!post&&request.method!=='GET')||
 (post&&(request.headers.get('origin')!==u.origin||request.headers.get('content-type')!=='application/json')))return deny();
 try{
  const headers=new Headers(request.headers);
  for(const k of ['content-length','content-type','content-encoding','x-guard-content-length','if-none-match','if-modified-since','range','x-owner-plan'])headers.delete(k);
  headers.set('accept','application/json');
  const identity=await env.OWNER_CHECK.fetch(new Request(u.origin+'/api/me',{headers,redirect:'manual'}));
  if(identity.status!==200)return deny();
  const actor=await identity.json();
  if(!actor.id||actor.status!=='active'||actor.role!=='owner')return deny();
  const owner=actor.id,db=env.ROUND_DB;
  const initial={owner,revision:0,plan:null};
  if(!post){
   if(!await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='owner_finance_scenarios_v1'").first())return reply(initial);
   const row=await db.prepare('SELECT revision,plan,at FROM owner_finance_scenarios_v1 WHERE owner=? ORDER BY revision DESC LIMIT 1').bind(String(owner)).first();
   return reply(row?{owner,revision:row.revision,plan:JSON.parse(row.plan),at:row.at}:initial);
  }
  const invalid=()=>reply({error:'INVALID_PLAN'},400);
  if(Number(request.headers.get('content-length')||0)>1500)return invalid();
  const raw=await request.text();if(raw.length>1500)return invalid();
  let body;try{body=JSON.parse(raw)}catch{return invalid()}
  if(body?.owner!==owner)return deny();
  const {plan,revision}=body,keys=['target','deposit','withdrawal','low','high','threshold'];
  if(!Number.isSafeInteger(revision)||revision<0||revision>=1000000000||!plan||Object.keys(plan).length!==6||
   keys.some(k=>typeof plan[k]!=='string'||(k==='threshold'?!/^\d{1,12}$/.test(plan[k]):!/^\d{1,3}(\.\d{1,2})?$/.test(plan[k])||Number(plan[k])>100)))return invalid();
  const at=new Date().toISOString();
  await db.prepare('CREATE TABLE IF NOT EXISTS owner_finance_scenarios_v1(owner TEXT NOT NULL,revision INTEGER NOT NULL,plan TEXT NOT NULL,at TEXT NOT NULL,PRIMARY KEY(owner,revision))').run();
  const r=await db.prepare('INSERT OR IGNORE INTO owner_finance_scenarios_v1(owner,revision,plan,at) SELECT ?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM owner_finance_scenarios_v1 WHERE owner=?),0)=?').bind(String(owner),revision+1,JSON.stringify(plan),at,String(owner),revision).run();
  return r.meta.changes===1?reply({owner,revision:revision+1,plan,at}):reply({error:'REVISION_CONFLICT'},409);
 }catch{return reply({error:'PLAN_UNAVAILABLE'},503)}
}
