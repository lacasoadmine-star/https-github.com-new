import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const [dir,raw,mode]=process.argv.slice(2);
const mod=k=>import(dir+'/'+k+'.mjs');
const {installCsa}=await mod('worker');
const {launchDevice,checkLaunch}=await mod('etb-session');
const {playShell}=await mod('play-shell');
const {gameDto}=await mod('catalogue');
const source=JSON.parse(read(raw));
const mobile=new Request('https://superwinn.net/',{headers:{'user-agent':'Android Mobile'}});
const desktop=new Request('https://superwinn.net/',{headers:{'user-agent':'Windows NT 10.0','sec-ch-ua-mobile':'?0'}});
const origin='https://superwinn.net',canonical='zplay_'+'3'.repeat(48);
let checked=0,mobileCount=0;
for(const g of source){
 assert.equal(launchDevice(g,desktop,'mobile'),'desktop');
 assert.equal(launchDevice(g,mobile,'desktop'),g.mobile?'mobile':'desktop');
 if(g.mobile)mobileCount++;
 const game=gameDto(g);
 assert(game.cover&&game.portrait&&game.providerGameId===g.game_id);
 checked++;
}
const original=globalThis.fetch;
let launches=0,requests=0,subject,patch={},walletPatch={},observed=[];
const handler=installCsa({fetch:async()=>Response.json({authenticated:true})});
const key='12345678-1111-1111-aaaa-1234567890ab';
const env={PORTAL:'player',PLAYER_ORIGIN:origin,CSA_SECRET:'testing-only',CSA_KEY_ID:'fixture',
 SSG_OFFICIAL_REFERENCES:{get:async()=>({games:source})},
 CSA_WALLET:{handle:async req=>{
   const b=await req.json();requests++;
   if(b.action==='create'){subject=b.game_id;return Response.json({id:key})}
   if(b.action==='heartbeat')return Response.json({active:true,expires:Date.now()+500000});
   assert.equal(b.action,'open');assert.equal(b.id,key);
   return Response.json({account_player_id:canonical,player_id:'internal',game_id:subject,email:'fixture@example.org',phone:'+10000000000',currency:'ETB',...walletPatch});
 }}};
const fixtureUrl=gameId=>'https://api.casinosoftwareaggregator.com/play/test-session?fixture='+gameId+'&ticket=sample%2Bvalue%3D';
globalThis.fetch=async(u,init)=>{
 const path=new URL(u).pathname;
 if(path==='/v1/account')return Response.json({wallet_url:origin+'/api/csa/wallet',status:'active',credit:1});
 assert.equal(path,'/v1/sessions');assert.equal(init.method,'POST');
 const d=JSON.parse(init.body);
 assert.equal(d.player_id,canonical);assert.equal(d.currency,'ETB');assert.equal(d.game_id,subject);
 for(const field of ['balance','bet','bet_amount','stake','amount','default_bet'])assert(!Object.hasOwn(d,field));observed.push(d.device);launches++;
 return Response.json({launch_url:fixtureUrl(subject),session_id:'test-session',player_id:d.player_id,demo:false,currency:'ETB',...patch});
};
const login='sw_session='+'1'.repeat(64),headers={origin,cookie:login,'content-type':'application/x-www-form-urlencoded',accept:'application/json','x-superwin-play':'inline-v1'};
const go=(id,device)=>handler.fetch(new Request(origin+'/games/csa_'+id,{method:'POST',headers:{...headers,'user-agent':device},body:'mode=real'}),env,{});
try{
 for(const id of ['69877','x2d95704a31638fb']){
  for(const ua of ['Android Mobile','Windows NT 10.0']){
   const r=await go(id,ua);assert.equal(r.status,200);
   assert.equal((await r.json()).path,'/games/csa_'+id);assert.match(r.headers.get('set-cookie'),/HttpOnly/);
   assert.equal(observed.at(-1),ua.startsWith('Android')?'mobile':'desktop');
  }
 }
 assert.equal(launches,4);
 if(mode==='strict'&&process.env.SW_CHECK_ALL_LAUNCHES==='1'){
  const origLog=console.info;
  const telemetry=new Map();
  console.info=(row)=>{
   if(row.event==='sw_etb_launch_contract'){
    assert.equal(row.code,'match_match_match_absent_session_clean_normal');
    assert.equal(row.displaySignal,'unspecified');
    assert.equal(row.gameId,subject);assert.equal(row.route,'aggregator');
    telemetry.set(row.gameId,(telemetry.get(row.gameId)||0)+1);
   }
  };
  const prior=launches;
  try{
   for(const game of source){
    for(const [ua,expected] of [['Android Mobile',game.mobile?'mobile':'desktop'],['Windows NT 10.0','desktop']]){
     const id=game.game_id;
     const launch=await go(id,ua);assert.equal(launch.status,200);
     assert.equal(observed.at(-1),expected);assert.equal(subject,id);
     const path=(await launch.json()).path;assert.equal(path,'/games/csa_'+id);
     const cookie=[login,...launch.headers.getSetCookie().map(s=>s.split(';')[0])].join('; ');
     const open=await handler.fetch(new Request(origin+path,{headers:{cookie,'user-agent':ua,accept:'text/html'}}),env,{});
     assert.equal(open.status,200);
     const doc=await open.text();
     const frames=[...doc.matchAll(/<iframe\b[^>]*\bsrc="([^"]+)"[^>]*>/g)];
     assert.equal(frames.length,1);
     assert.equal(frames[0][1].replaceAll('&amp;','&'),fixtureUrl(id));
     assert(frames[0][0].includes('allowfullscreen'));
     assert(doc.includes('play-session.css?v=studio-viewport-20270102-r1'));
     assert(!/<(?:canvas|svg|img|video|style)\b|\b(?:srcdoc|style)=/.test(doc));
    }
   }
   assert.equal(launches-prior,2*source.length);assert.equal(telemetry.size,source.length);
   assert([...telemetry.values()].every(n=>n===2));
   console.log('Fixture launch and authenticated reload checks',JSON.stringify({ids:source.length,launches:launches-prior,reloads:source.length*2}));
  }finally{console.info=origLog}
 }

 const valid={session_id:'session',game_id:'69877',currency:'ETB',player_id:canonical,demo:false,launch_url:'https://api.casinosoftwareaggregator.com/play/session'};
 for(const p of [{currency:'USD'},{session:{game:{currency:'USD'}}},{balance_currency:'USD'},{demo:true},{player_id:'wrong'},{game_id:'other'},{launch_url:valid.launch_url+'?currency=USD'},{launch_url:valid.launch_url+'?demo=true'},{launch_url:'https://api.casinosoftwareaggregator.com/demo/123'},...(mode==='strict'?[{currency:undefined},{player_id:undefined},{demo:undefined}]:[])]){
  patch=p;
  const r=await go('69877','Android');assert.notEqual(r.status,200);assert(!r.headers.has('set-cookie'));
 }
 patch={};walletPatch={currency:'USD'};
 const before=launches;assert.notEqual((await go('69877','Android')).status,200);assert.equal(launches,before);
 const doc=await playShell({url:valid.launch_url,id:key,title:'test',serverChecked:true}).text();
 assert(doc.includes('short-game-url.mjs'));
 if(mode==='strict'){
  const sheet='/csa-assets-r3/play-session.css?v=studio-viewport-20270102-r1';
  assert(doc.includes(sheet));
  const req=async method=>handler.fetch(new Request(origin+sheet,{method}),env,{});
  const rendered=await req('GET'),head=await req('HEAD');
  assert.equal(rendered.status,200);assert.equal(head.status,200);
  assert.equal(await head.text(),'');
  assert.equal(rendered.headers.get('content-type'),'text/css; charset=utf-8');
  const css=await rendered.text();
  assert.equal(css,read(new URL('./studio-viewport.css',import.meta.url),'utf8'));
  for(const edge of ['top','left','bottom','right'])assert(css.includes('env(safe-area-inset-'+edge+',0px)'));
  assert(!/max-width|color-scheme|transform:|clip-path|z-index|position:|url\(|filter:|content:|aspect-ratio:/.test(css));
  assert(css.includes('body:not(:has(iframe)) > header:has(#retry-play:not([hidden]))'));
  console.log('Studio viewport, frame and recovery separation checked');
 }else assert(doc.includes('etb-fit-20270102-r1'));
 const css=await handler.fetch(new Request(origin+'/csa-assets-r3/play-session.css?v=etb-fit-20270102-r1'),env,{});
 assert.equal(css.status,200);assert.match(await css.text(),/safe-area-inset-bottom/);
 console.log(JSON.stringify({checked,mobileCount,desktop:checked,launches,requests,passed:true}));
}finally{globalThis.fetch=original}

// Only the exact archived id can furnish historical art and the original title.
if(mode==='strict'){
 const {winnerLabels}=await mod('directory');
 const {providerLaunchReadiness}=await mod('provider-launch-check');
 const archive=Array.from({length:11913},(_,i)=>({game_id:'archive'+i,name:'Historical game '+i,studio:'fixture',category:'slots',mobile:true,images:{}}));
 let gets=0;
 const kv={get:async()=>{gets++;return {games:archive}}};
 const snap={games:source};
 const current={game_id:'69877'};
 assert.equal((await winnerLabels(snap,kv,[current])).size,0);assert.equal(gets,0);
 const match=await winnerLabels(snap,kv,[current,{game_id:'archive6'},{game_id:'archive6'},{game_id:'missing'}]);
 assert.equal(gets,1);assert.equal(match.size,1);
 assert.equal(match.get('archive6').name,'Historical game 6');
 assert(!source.find(s=>s.game_id==='archive6'));
 const ready=async(verdict,account)=>{
  let calls=0;
  const target={PLAYER_ORIGIN:origin,REQUEST_GUARD:{getByName:()=>({providerPlayReadiness:async()=>verdict})}};
  const result=await providerLaunchReadiness(target,origin,{slot:0,read:async()=>{calls++; return account}});
  return [calls,result.ready];
 };
 const active={status:'active',wallet_url:origin+'/api/csa/wallet',credit:1};
 const retry={ready:false,transient:true,reason:'WALLET_CONNECTION_PENDING'};
 assert.deepEqual(await ready(retry,active),[1,true]);
 for(const p of [{status:'disabled'},{wallet_url:origin+'/other'},{credit:0}]){
   assert.deepEqual(await ready(retry,{...active,...p}),[1,false]);
 }
 assert.deepEqual(await ready({ready:false,reason:'PROVIDER_CREDIT_REQUIRED'},active),[0,false]);
 assert.deepEqual(await ready({ready:false,reason:'WALLET_CONNECTION_PENDING'},active),[0,false]);
 console.log('Historical labels and provider registration fail-closed checks passed');
}

// The request isn't dispatched until the complete guard has succeeded.
if(mode==='strict'){
 const {gameAdmission}=await mod('worker');
 const {revision,dragRevision}=await mod('video-assets');
 for(const [path,method,first,next,calls] of [
  ['/games/csa_69877','POST',503,204,2],['/api/csa/play-session','POST',503,403,2],
  ['/api/csa/lobby','GET',503,503,2],['/games/csa_69877','POST',429,204,1],
  ['/games/csa_69877','POST',403,204,1],['/api/csa/wallet','POST',503,204,1],
  ['/api/csa/launch','POST',503,204,1],['/api/csa/play-session','POST',204,503,1]
 ]){
  const req=new Request(origin+path,{method,...method==='POST'?{body:'fixture'}:{}});
  let count=0;
  const response=await gameAdmission(async r=>{assert.equal(r,req);return new Response(null,{status:++count===1?first:next});},req,{},path);
  assert.equal(count,calls);assert.equal(response.status,calls===1?first:next);assert(!req.bodyUsed);
 }
 const files=await mod('assets');
 for(const [k,marker] of [['dashboard-r3.css','sw-play-wait'],['dashboard-live.mjs','settleAfterScroll'],['catalogue-controls.mjs',revision],['catalogue-play.mjs','sheetControls'],['dashboard-catalogue.mjs',revision]]){
  const assetUrl=origin+'/csa-assets-r3/'+k+'?v=';
  const read=async version=>handler.fetch(new Request(assetUrl+version),env,{}).then(r=>r.text());
  if(k==='catalogue-play.mjs'){
   const drag=await read(dragRevision);
   assert(drag.includes("g.sheet.style.setProperty('translate'"));
   assert(!((await read(revision)).includes("g.sheet.style.setProperty('translate'")));
  }
  assert.equal(await read('prior'),files.assets[k].body);assert((await read(revision)).includes(marker));
 }
 console.log('Player assets, cache isolation and admission checks passed');
}

if(mode==='strict'){
 const {resumedUrl}=await mod('etb-session');
 const {playerSession}=await mod('play-context');
 const {observeEtbSettings}=await mod('etb-settings');
 const {patchPlayerReturn}=await mod('player-return');
 const {sealPlayReceipt}=await mod('play-receipt');
 const studio='https://eu-server.ssgportal.com/GameLauncher/Loader.aspx';
 const payload={player_id:canonical,game_id:'69877',device:'mobile'};
 const valid={...payload,launch_url:studio+'?currency=ETB',demo:false,session_id:'one',currency:'ETB',settlement_currency:'USD'};
 assert.equal(checkLaunch(valid,payload,true),valid.launch_url);
 assert.equal(resumedUrl(valid),valid.launch_url);
 const events=[];
 const saveLog=console.info;
 try{
  console.info=r=>events.push(r);
  assert.equal(checkLaunch({...valid,wallet:{balance:{currency_code:'ETB'}},settlement:{currency:'USD'}},payload,true),valid.launch_url);
  assert.equal(events.at(-1).displaySignal,'etb_reported');
  assert.equal(checkLaunch({...valid,available_currencies:['USD','ETB']},payload,true),valid.launch_url);
  assert.equal(events.at(-1).displaySignal,'unspecified');
  for(const fields of [{game:{currency:'USD'}},{bet:{currency_code:'USD'}},{wallet:{balance:{currency:'USD'}}},{displayCurrency:'USD'},{balance_currency:'USD'},{session:{display:{currency:'USD'}}},{wagerCurrencyCode:'USD'},{stakeCurrency:'USD'}]){
   assert.throws(()=>checkLaunch({...valid,...fields},payload,true),e=>e.code==='PROVIDER_CURRENCY_MISMATCH');
   assert.equal(events.at(-1).displaySignal,'conflict');
  }
  assert(!JSON.stringify(events).includes(canonical));
  assert(!JSON.stringify(events).includes('https://'));
 }finally{console.info=saveLog}
 for(const delta of [{session_id:''},{session_id:' '},{session_id:null},{display_currency:'USD'},{gameCurrency:'USD'},{wallet_currency:'USD'},{play_currency:'USD'},{betCurrency:'USD'},{isDemo:true}]){
  assert.throws(()=>checkLaunch({...valid,...delta},payload,true));
 }
 for(const suffix of ['?balanceCurrency=USD','#wager_currency_code=USD','?currency=ETB&currency=USD','?display_currency=USD','?wallet_currency=USD','?mode=practice','?isDemo=true','#currency=USD','#/play?playCurrency=EUR']){
  const bad={...valid,launch_url:studio+suffix,game_name:'fixture',play_id:key};
  assert.throws(()=>checkLaunch(bad,payload,true));
  assert.throws(()=>resumedUrl(bad));
  const sealed=await sealPlayReceipt(new Request(origin,{headers}),env,bad);
  const r=await handler.fetch(new Request(origin+'/games/csa_69877',{headers:{accept:'text/html',cookie:login+'; '+sealed.split(';')[0]}}),env,{});
  assert.notEqual(r.status,200);assert(!r.headers.has('set-cookie'));
  assert(!(await r.text()).includes('<iframe'));
 }
 const session=profile=>playerSession(new Request(origin),{fetch:async req=>Response.json(req.url.endsWith('/api/me')?{role:'player',...profile}:{authenticated:true})},env,{});
 for(const balance of [0,12345,'5050',Number.MAX_SAFE_INTEGER]){
  assert.deepEqual(await session({currency:'ETB',balance}),{balance_minor:Number(balance)});
 }
 for(const p of [{currency:'USD',balance:200},{balance:-1},{balance:'0.20'},{balance:2.25},{balance:null},{balance:9007199254740992}])await assert.rejects(session(p));
 for(const [input,expected] of [
  [{currencies:['ETB'],minor_units:{ETB:2},default:'USD'},'enabled_two_explicit'],
  [{currencies:['ETB'],minor_units:{ETB:2},default:'ETB'},'enabled_two_default'],
  [{currencies:['USD']},'disabled'],[{},'unknown'],[{currencies:['ETB'],minor_units:{ETB:3}},'precision_mismatch'],[null,'unavailable']
 ]){
  let time=1,calls=0,tasks=[],info=[];
  const observe=observeEtbSettings(env,{waitUntil:x=>tasks.push(x)},{now:()=>time,log:it=>info.push(it),read:async(e,m,p)=>{
   calls++;assert.equal(e,env);assert.equal(m,'GET');assert.equal(p,'/v1/currencies');if(!input)throw Error();return input;
  }});
  observe();observe();await Promise.all(tasks);assert.equal(calls,1);assert.deepEqual(info,[{event:'sw_etb_settings',state:expected}]);
  time+=3600000;observe();await Promise.all(tasks);assert.equal(calls,2);
 }
 const code='Ve=Pe=>{Pe.persisted&&ne.wake()}';
 const app=code+';async function ht({reload:E=!0}={}){const ne=++U.current,Oe=await p1({read:()=>ce("me"),update:r,unavailable:oe,isCurrent:()=>ne===U.current});}';
 assert.equal(patchPlayerReturn('unchanged'),'unchanged');
 for(const [persisted,active,role,expect] of [[true,true,'player',1],[false,true,'player',0],[true,false,'player',0],[true,true,'owner',0],[true,true,'agent',0]]){
  const calls=[],wakes=[];
  const handlerFn=Function('ne','ht','o','E','return '+patchPlayerReturn(app).split(';async function')[0].slice(3))({wake:()=>wakes.push(1)},async options=>calls.push(options),{role},active);
  handlerFn({persisted});assert.equal(wakes.length,Number(persisted));assert.equal(calls.length,expect);
  if(expect)assert.equal(calls[0].reload,false);
 }
 console.log('ETB fields, receipt reload, settings and player return checks passed');
}

if(mode==='strict'){
 const {playAssets,walletRevision}=await mod('play-intent');
 const {assets}=await mod('assets');
 const {gameEntryDocument}=await mod('directory');
 const transformed=playAssets(assets);
 for(const name of ['preferences.mjs','play-resume.mjs']){
  const read=async v=>handler.fetch(new Request(origin+'/csa-assets-r3/'+name+'?v='+v),env,{}).then(r=>r.text());
  assert.equal(await read('tap-sheet-20261225-r2'),assets[name].body);
  assert.equal(await read(walletRevision),transformed[name]);
 }
 assert(transformed['play-resume.mjs'].includes('preferences.mjs?v='+walletRevision));
 assert(!(await read(dir+'/dashboard-patch.mjs','utf8')).includes('annotateEtb'));
 assert((await read(dir+'/worker.mjs','utf8')).includes('?csa=studio-play-20270102-r1'));
 for(const game of source){
  const id=game.game_id;
  const doc=await gameEntryDocument(game).text();
  assert(doc.includes('aria-label="Play Now · ETB">Play Now</button>'));
  assert.equal(doc.split('<form').length,2);
  assert(doc.includes('action="/games/csa_'+id+'" method="post"'));
  assert(!doc.includes('If this game shows USD'));
  assert(doc.includes('/games/csa_'+id)&&doc.includes('name="mode" value="real"'));
 }
 console.log('Play selection modules, entry documents and login return checks passed');
}

if(mode==='strict'){
 const {displayAssets,displayRevision,directRevision,resumePath}=await mod('play-display');
 const {assets}=await mod('assets');
 const {videoAssets}=await mod('video-assets');
 const {playAssets}=await mod('play-intent');
 const files=displayAssets(videoAssets(assets),playAssets(assets),assets);
 const {viewportCss,viewportRevision}=await mod('games-viewport');
 const cssPath=origin+'/csa-assets-r3/dashboard-r3.css?v='+viewportRevision;
 const viewport=await handler.fetch(new Request(cssPath),env,{});
 assert.equal(viewport.status,200);
 assert.equal(await viewport.text(),files['dashboard-r3.css']+viewportCss);
 const direct=displayAssets(videoAssets(assets,true),playAssets(assets),assets,true);
 direct['dashboard-r3.css']+=(await mod('games-viewport')).stickyCss;
 const worker=await read(dir+'/worker.mjs','utf8');
 assert(worker.includes('dashboard-r3.css?v='+directRevision));
 for(const [name,expected] of Object.entries(direct)){
  const res=await handler.fetch(new Request(origin+'/csa-assets-r3/'+name+'?v='+directRevision),env,{});
  assert.equal(res.status,200);
  assert.equal(await res.text(),expected);
  assert(!expected.includes(displayRevision));
  assert(!/sw-play-progress|Opening game · ETB|sw-play-wait|sheet\.scrollTop=0/.test(expected),name);
 }
 assert(!direct['dashboard-r3.css'].includes('data-sw-submitting'));
 assert(direct['dashboard-r3.css'].includes('position:sticky!important'));
 assert(direct['preferences.mjs'].includes("button.setAttribute('aria-busy','true')"));
 assert(direct['play-resume.mjs'].includes('preferences.mjs?v='+directRevision));
 assert(direct['play-recover.mjs'].includes('preferences.mjs?v='+directRevision));
 assert(viewportCss.includes('position:sticky!important'));
 assert(viewportCss.includes('sw-launch-form[data-sw-submitting]'));
 assert(!viewportCss.includes('iframe'));
 for(const s of viewportCss.split('\n').filter(line=>line.trimStart().startsWith('html['))){
  assert(s.includes('body[data-portal-view=games]'));
 }
 for(const [name,expected]of Object.entries(files)){
  const res=await handler.fetch(new Request(origin+'/csa-assets-r3/'+name+'?v='+displayRevision),env,{});
  assert.equal(res.status,200);
  assert.equal(await res.text(),expected);
 }
 for(const g of source){
  const path='/games/csa_'+g.game_id;
  assert.equal(resumePath('/g/'+g.game_id),path);
  assert.equal(resumePath(path),path);
 }
 for(const bad of ['https://test.invalid/g/12','/g/','/g/23?x','/g/../12','//games/csa_3','/games/test','/g/#1'])assert.equal(resumePath(bad),'');
 assert(files['play-resume.mjs'].includes('preferences.mjs?v='+displayRevision));
 assert(files['play-recover.mjs'].includes('preferences.mjs?v='+displayRevision));
 assert(files['dashboard-catalogue.mjs'].includes('dashboard-live.mjs?v='+displayRevision));
 console.log('New Play graph, short and canonical resume paths checked for '+source.length+' games');
}
