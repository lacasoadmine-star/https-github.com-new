// Input: active Provider 181. These edits leave the callback, ledger and session
// authorization contracts intact. No speculative provider POST or paid action.
export function accelerate(m){
 const replace=(s,a,b)=>{
  if(s.split(a).length!==2)throw Error('Unexpected base near '+a.slice(0,72));
  return s.replace(a,()=>b);
 };
 const edit=(file,a,b)=>{m[file]=replace(m[file],a,b)};
 // Studio launch and the two Play actions are single-shot. Never retry on a
 // local timer, especially when the upstream already accepted a request.
 edit('api.mjs','signal:AbortSignal.timeout(observe?45000:15000)',"...(observe?{}:{signal:AbortSignal.timeout(15000)})");
 edit('provider-launch-check.mjs',`return ()=>providerRequest(env,'GET','/v1/account',undefined,{
    fetcher:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(1800)})
  });`,`return ()=>providerRequest(env,'GET','/v1/account');`);
 edit('wallet-backend.mjs',"signal:AbortSignal.timeout(path==='/health'?4000:7500)",`...(path==='/api/csa/play-session'?{}:{signal:AbortSignal.timeout(path==='/health'?4000:7500)})`);
 // Only the public, immutable catalogue can overlap the game gate. All
 // protected reads and side effects continue to require its approved response.
 const gate="  if(env.SECURITY_ENFORCE==='true'&&(path.startsWith('/api/')||/^\\/games\\//.test(path)))";
 edit('worker.mjs',gate,`  const warmCatalogue=request.method==='POST'&&/^\\/games\\/csa_[a-z0-9_-]{1,64}\\/?$/.test(path)&&
   request.headers.get('origin')===url.origin&&request.headers.get('x-superwin-target')==='studio-v1'&&
   /(?:^|;\\s*)sw_session=[a-f0-9]{64}(?:;|$)/.test(request.headers.get('cookie')||'')
   ?catalog(env).then(value=>({value}),error=>({error})):null;
`+gate);
 edit('worker.mjs','   const listing=async()=>playableGame(await catalog(env),env.SSG_OFFICIAL_REFERENCES,requestedId);',`   const listing=async()=>{
    const snapshot=await warmCatalogue;
    if(snapshot?.error)throw snapshot.error;
    return playableGame(snapshot?.value||await catalog(env),env.SSG_OFFICIAL_REFERENCES,requestedId);
   };`);
 // Construct DTOs only for visible rows. Keep the same sort, featured order,
 // display names, favourites and search normalization for all games.
 const c=m['catalogue.mjs'],start=c.indexOf('const indices=new WeakMap();'),end=c.indexOf('export function lobbyPage');
 if(start<0||end<start)throw Error('Catalogue drift');
 m['catalogue.mjs']=c.slice(0,start)+`const indices=new WeakMap();
const front=['jetx','multihot5','foxyhot20','burningice40'];
const clean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const dto=row=>row.dto??=gameDto(row.g);
const searchText=row=>row.search??=(row.g.game_id+' '+row.g.name+' '+(row.g.studio_name||row.g.studio)).normalize('NFKC').toLocaleLowerCase();
function indexFor(c){
 const cached=indices.get(c);if(cached)return cached;
 const studios=new Map(),categories=new Map(),first=new Map(),special=new Map(),smartGames=new Map(),featured=[],groups=new Map();
 for(const g of c.games){
  let studio=studios.get(g.studio);
  if(!studio){studio={studio:g.studio,name:g.studio_name||g.studio,games:0};studios.set(g.studio,studio);}
  studio.games++;
  const cat=g.category;
  categories.set(cat,(categories.get(cat)||0)+1);
  const row={g,dto:null,search:null};
  if(!first.has(cat))first.set(cat,row);
  const smart=g.studio==='smartsoft',key=smart||cat==='slots'||cat==='crash'?clean(g.name):'';
  if(smart&&front.includes(key)&&!smartGames.has(key))smartGames.set(key,row);
  if(((cat==='crash'&&(key==='jetx'||key==='aviator'))||(cat==='slots'&&(key==='multihot5'||key==='foxyhot20')))&&!special.has(cat+':'+key))special.set(cat+':'+key,row);
  if(g.featured===true&&featured.length<16)featured.push(row);
  const i=smart?front.indexOf(key):-1;
  const rank=(smart?(i<0?front.length:i):100)*2+(g.featured===true?0:1);
  if(!groups.has(rank))groups.set(rank,[]);
  groups.get(rank).push(row);
 }
 const representative=cat=>{
  const keys=cat==='crash'?['jetx','aviator']:cat==='slots'?['multihot5','foxyhot20']:[];
  return keys.map(k=>special.get(cat+':'+k)).find(Boolean)||first.get(cat);
 };
 const picks=front.map(k=>smartGames.get(k)).filter(Boolean);
 const unique=(rows,n)=>[...new Set(rows.filter(Boolean))].slice(0,n).map(dto);
 const hero=unique([...picks,...['crash','slots','live'].map(representative)],3);
 const flagged=unique([...picks,...featured],12);
 const smart=r=>r.studio.toLowerCase()==='smartsoft'?0:1;
 const rows=[];for(const k of [...groups.keys()].sort((a,b)=>a-b))for(const row of groups.get(k))rows.push(row);
 const index={rows,studios:[...studios.values()].sort((a,b)=>smart(a)-smart(b)||b.games-a.games||a.name.localeCompare(b.name)),
  categories:[...categories].map(([id,count])=>({id,count})),hero,
  featured:flagged.length?flagged:[...categories.keys()].map(representative).filter(Boolean).map(dto)};
 indices.set(c,index);return index;
}
`+c.slice(end).replaceAll('r.dto.studio','r.g.studio').replaceAll('r.dto.category','r.g.category').replaceAll('r.dto.title','r.g.name.trim()').replaceAll('r.dto.id',"('csa_'+r.g.game_id)").replaceAll('r.search.includes(q)','searchText(r).includes(q)').replace('.map(r=>r.dto)', '.map(dto)');
 const assets=JSON.parse(m['assets.mjs'].slice(20,-2));
 const page=assets['catalogue-first-page.mjs'],dashboard=assets['dashboard-catalogue.mjs'];
 page.body=replace(page.body,'  signal: AbortSignal.timeout(20000)\n','');
 dashboard.body=replace(dashboard.body,'timeout=setTimeout(()=>controller?.abort(),20000);',`// An optional manual refresh leaves the pending GET alive until a new selection.
  timeout=setTimeout(()=>{if(active===requestId&&!disposed){retry.hidden=false;retry.setAttribute('aria-label','Refresh games');}},8000);`);
 const rev='games-fast-20261218-r2';
 dashboard.body=replace(dashboard.body,'catalogue-first-page.mjs?v=direct-play-20261214-r1','catalogue-first-page.mjs?v='+rev);
 assets['catalogue-play.mjs'].body=replace(assets['catalogue-play.mjs'].body,'dashboard-catalogue.mjs?v=official-20261218-r1','dashboard-catalogue.mjs?v='+rev);
 m['assets.mjs']='export const assets='+JSON.stringify(assets)+';\n';
 edit('dashboard-patch.mjs','catalogue-play.mjs?v=official-20261218-r1','dashboard-catalogue.mjs?v='+rev);
 edit('worker.mjs','catalogue-first-page.mjs?v=direct-play-20261214-r1"></script>',
  'catalogue-first-page.mjs?v='+rev+'"></script><link rel="modulepreload" href="/csa-assets-r3/dashboard-catalogue.mjs?v='+rev+'"><link rel="modulepreload" href="/csa-assets-r3/preferences.mjs?v=official-20261218-r1">');
 return m;
}
