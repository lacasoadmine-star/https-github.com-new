// Offline verification. Usage: node verify.mjs ACTIVE_DIR DEC15_DIR RESTORED_EDGE_DIR public-rows.json
// Each row has game_id, name, studio, studio_name, category, mobile, new and featured.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {studioHour} from './studio-hour.mjs';
import {restoreGames} from './restore.mjs';
import {withRefusalMessage} from './launch-refusal.mjs';
import {titles200} from './title-search.mjs';
import {release, studio199} from './handoff.mjs';
import {continueGames, revision as initialRevision} from './continuity.mjs';

const [activeDir, decDir, seoDir, rows, flag] = process.argv.slice(2);
function sources(root) {
  const files=fs.readdirSync(root,{recursive:true}).filter(n=>n.endsWith('.mjs'));
  return Object.fromEntries(files.map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')]));
}
const live=sources(activeDir), historical=sources(decDir);
const campaign=flag==='--campaign';
const reviewed=campaign||flag==='--reviewed';
const names=reviewed||flag==='--titles';
const touch=names||flag==='--touch';
const revision=touch?release:initialRevision;
const base=(touch?studio199:s=>s)(continueGames(restoreGames(live,historical)));
const withTitles=names?titles200(base):base;
const pre=reviewed?withRefusalMessage(withTitles):withTitles;
const restored=campaign?studioHour(pre):pre;
const candidate=fs.mkdtempSync(path.join(os.tmpdir(),'superwin-games-'));
const read=(root,file)=>import(pathToFileURL(path.resolve(root,file)).href);
const origin='https://superwinn.net';
const snapshot={games:JSON.parse(fs.readFileSync(rows)).map(
  ([game_id,name,studio,studio_name,category,mobile,isNew,featured])=>
    ({game_id,name,studio,studio_name,category,mobile,new:isNew,featured}))};
const categories=new Set(snapshot.games.map(g=>g.category));
const studios=new Set(snapshot.games.map(g=>g.studio));
const previousFetch=globalThis.fetch;
globalThis.fetch=()=>{throw Error('Offline test cannot use a network')};
try {
  assert.throws(()=>restoreGames({...live,'worker.mjs':live['worker.mjs']+' '},historical));
  assert.deepEqual(Object.keys(restored),Object.keys(live));
  for (const [file,source] of Object.entries(restored)) {
    fs.mkdirSync(path.dirname(path.join(candidate,file)),{recursive:true});
    fs.writeFileSync(path.join(candidate,file),source);
    if(file==='wallet-backend.mjs')assert.equal(source,live[file].replace(',signal:AbortSignal.timeout(4500)',''));
    else if (/wallet|withdrawal|ranking|report|security|boundary|receipt|mailbox|support|deposit/.test(file))
      assert.equal(source,live[file],file);
  }
  const {assets}=await read(candidate,'assets.mjs');
  const {providerLaunchReadiness,createProviderReadinessCoordinator}=await read(candidate,'provider-launch-check.mjs');
  const {ProviderError}=await read(candidate,'api.mjs');
  const activeAccount={status:'active',credit:3,wallet_url:origin+'/api/csa/wallet'};
  let clock=10,reads=0;
  const now=()=>clock;
  const coordinator=createProviderReadinessCoordinator({PLAYER_ORIGIN:origin},{now,read:async()=>{
    reads++; throw new ProviderError('PROVIDER_CONNECTION_UNAVAILABLE',502);
  }});
  const group=await Promise.all(Array.from({length:20},coordinator));
  assert.equal(reads,2); assert.ok(group.every(v=>v.transient&&!v.ready));
  async function recheck(verdict,expected,number,account=activeAccount){
    let count=0;
    const read=async()=>{count++;return account;};
    const testEnv={PLAYER_ORIGIN:origin,REQUEST_GUARD:{getByName:()=>({providerPlayReadiness:async()=>verdict})}};
    const result=await providerLaunchReadiness(testEnv,origin,{now,read,slot:1});
    assert.equal(result.ready,expected);assert.equal(count,number);
  }
  await recheck(group[0],true,1);
  await recheck({ready:true,reason:null,until:clock-1},true,1);
  await recheck({ready:false,reason:'PROVIDER_CREDIT_REQUIRED'},false,0);
  await recheck({ready:false,reason:'WALLET_CONNECTION_PENDING'},false,0);
  for(const fields of [{credit:0},{status:'inactive'},{wallet_url:'https://wrong.invalid'}])
    await recheck(group[0],false,1,{...activeAccount,...fields});
  let done;
  const slow=createProviderReadinessCoordinator({PLAYER_ORIGIN:origin},{now,read:()=>new Promise(r=>{done=r})});
  const pending=slow();
  clock+=61000;
  done(activeAccount);
  assert.ok((await pending).ready);
  const old=await read(decDir,'directory.mjs'), next=await read(candidate,'directory.mjs');
  const {installCsa}=await read(candidate,'worker.mjs');
  const {withGuestEntryPlay}=await read(candidate,'guest-play-entry-20261212/wrapper.mjs');
  const {default:seo}=await read(seoDir,'worker.mjs');
  for(const asset of Object.values(assets))if(asset.type.includes('javascript'))
    assert.doesNotMatch(asset.body,/AbortSignal\.timeout\(|setTimeout\(\(\)=>[\w?.]+abort\(/);
  assert.ok(restored['play-shell.mjs'].includes('play-session-v3.mjs?v='+revision));
  // The CSS and button labels are served on a literal route, without a query.
  const edgeSource=fs.readFileSync(path.join(seoDir,'worker.mjs'),'utf8');
  assert.ok(edgeSource.includes("script.src='/seo-title.js';"));
  assert.ok(edgeSource.includes('<script defer src="/seo-title.js">'));
  assert.ok(!edgeSource.includes('/seo-title.js?'));
  const title=await (await seo.fetch(new Request(origin+'/seo-title.js'),{},{})).text();
  assert.ok(title.includes("'touch-r5'")&&title.includes(touch?'News & offers':'Superwin promotions')&&title.includes('5% daily cashback'));
  assert.ok(title.includes('.csa-winner-description{display:block}'));
  const page=q=>new URL('/api/csa/lobby?'+q,origin);
  const ids=new Set();
  let pages=0;
  for(let offset=0;offset<snapshot.games.length;offset+=48) {
    const u=page('filter=all&offset='+offset), data=next.playableLobby(snapshot,u);
    assert.deepEqual(data,old.playableLobby(snapshot,u));
    pages++;
    for(const g of data.games) {
      assert.equal(g.playPath,'/games/'+g.id);
      assert.equal(g.playPath,g.accountPath);
      assert.equal(g.demo,false);
      assert.equal((await next.playableGame(snapshot,{},g.providerGameId)).game_id,g.providerGameId);
      ids.add(g.id);
    }
  }
  assert.equal(ids.size,snapshot.games.length);
  assert.equal(base['catalogue.mjs'],live['catalogue.mjs']);
  if(names){
    assert.deepEqual(Object.keys(restored).filter(k=>base[k]!==restored[k]).sort(),campaign?['api.mjs','catalogue.mjs','launch-coalescing.mjs','provider-launch-check.mjs','round-history.mjs','worker.mjs']:reviewed?['api.mjs','catalogue.mjs']:['catalogue.mjs']);
    const games=q=>next.playableLobby(snapshot,page(q)).games;
    for(const q of ['Multi+Hot+5','Multihot5','MuLti%20Hot5','MULTI-HOT-5']){
      const results=games('q='+q);
      assert.equal(results[0].playPath,'/games/csa_58069');
      assert.equal(results.filter(g=>g.providerGameId==='58069').length,1);
    }
    assert.equal(games('q=Multi+Hot+5').length,5);
    assert.equal(games('q=Multi+Hot+5+Deluxe')[0].providerGameId,'65476');
    assert.equal(games('q=HabeshaFortune5')[0].providerGameId,'58874');
    assert.equal(games('q=Multi+Hot+5&studio=kagaming').length,0);
    assert.equal(games('q=Multi+Hot+5&filter=favorites&ids=csa_65476').length,1);
    assert.equal(games('q=Foxy+Hot+20').length,0);
  }
  let compared=pages;
  for(const q of [...Array.from(categories,c=>'category='+encodeURIComponent(c)),
      ...Array.from(studios,s=>'studio='+encodeURIComponent(s)), 'q=jetx','q=20','filter=new','filter=featured',
      ...['baccarat','roulette','blackjack','poker','card','christmas'].map(s=>'type='+s),
      'filter=favorites&ids='+snapshot.games.slice(0,90).map(g=>'csa_'+g.game_id).join(',')]) {
    for(let offset=0;;offset+=48){
      const u=page(q+'&offset='+offset), expected=old.playableLobby(snapshot,u);
      assert.deepEqual(next.playableLobby(snapshot,u),expected);
      compared++;
      if(offset+48>=expected.total) break;
    }
  }
  console.log({games:ids.size,pages,compared,categories:categories.size,studios:studios.size});

  // Only fixture responses can reach the launch adapter. No real profile, funds or game tokens.
  const login='sw_session='+'a'.repeat(64), account='zplay_'+'b'.repeat(48);
  let active=true;
  const grants=new Map(), posts=[], actions=[];
  const env={PORTAL:'player',PLAYER_ORIGIN:origin,CSA_KEY_ID:'fixture',CSA_SECRET:crypto.randomUUID(),
    SSG_OFFICIAL_REFERENCES:{async get(key){assert.equal(key,'csa/catalog-v1');return snapshot}},
    CSA_WALLET:{async handle(request){
      assert.equal(new URL(request.url).pathname,'/api/csa/play-session');
      assert.ok(request.headers.get('cookie').includes(login));
      const b=await request.json(); actions.push(b.action);
      if(b.action==='create'){const id=crypto.randomUUID();grants.set(id,b.game_id);return Response.json({id});}
      assert.ok(grants.has(b.id));
      if(b.action==='heartbeat')return Response.json({active,expires:Date.now()+3600000});
      assert.equal(b.action,'open');
      return Response.json({player_id:'local',account_player_id:account,game_id:grants.get(b.id),
        email:'local@example.invalid',phone:'+251000000000',country:'ET'});
    }}};
  const provider=withGuestEntryPlay(installCsa({async fetch(req){
    assert.equal(new URL(req.url).pathname,'/api/machine-session');
    return Response.json({authenticated:req.headers.get('cookie')?.includes(login)===true});
  }}));
  const call=(p,init)=>provider.fetch(new Request(new URL(p,origin),init),env,{});
  // A scheduling failure in the independent ranking prefetch must never
  // replace the first page. No wallet is contacted by this offline fixture.
  let lookups=0;
  const sample={...env,SSG_OFFICIAL_REFERENCES:{async get(key){
    assert.equal(key,'csa/catalog-v1');lookups++;
    if(lookups===1)throw Error('A cancelled public read');
    return snapshot;
  }},REQUEST_GUARD:{getByName(){throw Error('Offline fixture');}},CSA_WALLET_ORIGIN:'https://fixture.invalid'};
  const first=await provider.fetch(new Request(origin+'/api/csa/lobby?offset=0&filter=all'),sample,
    {waitUntil(){throw Error('Scheduling unavailable')}});
  assert.equal(first.status,200);
  assert.equal((await first.json()).games.length,48);assert.equal(lookups,2);
  let failure=false,accountReads=0;
  globalThis.fetch=async (url,options)=>{
    assert.ok(url.startsWith('https://api.casinosoftwareaggregator.com/v1/'));
    assert.equal(options.signal,undefined);
    if(url.endsWith('/account'))accountReads++;
    if(url.endsWith('/account'))return Response.json({status:'active',credit:1,wallet_url:origin+'/api/csa/wallet'});
    assert.ok(url.endsWith('/sessions')); assert.equal(options.method,'POST');
    const p=JSON.parse(options.body);posts.push(p);
    assert.equal(p.player_id,account);assert.equal(p.currency,'ETB');assert.notEqual(p.demo,true);
    if(failure==='message'){failure=false;return Response.json({error:'LAUNCH_FAILED',message:'Launch failed'},{status:502});}
    if(failure==='later')return Response.json({error:'LAUNCH_FAILED',message:'Busy'},{status:502,headers:{'retry-after':'30'}});
    if(failure==='plain')return new Response('error code: 502\n',{status:502});
    if(failure==='ambiguous')return Response.json({error:'LAUNCH_FAILED',session_id:'unknown'},{status:502});
    if(failure){
      if(failure==='once')failure=false;
      return Response.json({error:'LAUNCH_FAILED'},{status:502});
    }
    return Response.json({currency:'ETB',demo:false,player_id:p.player_id,launch_url:'https://api.casinosoftwareaggregator.com/fixture/'+p.game_id});
  };
  const play=(p,cookie='',body='mode=real')=>call(p,{method:'POST',body,headers:{
    cookie,origin,accept:'application/json','x-superwin-play':'inline-v1','content-type':'application/x-www-form-urlencoded'}});
  for(const category of categories) {
    const game=snapshot.games.find(g=>category==='crash'?g.game_id==='58069':g.category===category), p='/games/csa_'+game.game_id;
    if(category==='crash')assert.ok(game.name==='Multihot5' && game.studio_name==='SmartSoft Gaming');
    const start=posts.length;
    const detail=await call(p);
    assert.match(await detail.text(),new RegExp('catalogue-directory.mjs[?]v='+revision));
    assert.equal((await play(p,'','mode=demo')).status,200);
    const guest=await play(p);
    assert.equal(guest.status,401);assert.equal(new URL((await guest.json()).login_url).searchParams.get('return_to'),p);
    assert.equal(posts.length,start);
    const opened=await play(p,login);
    assert.equal(opened.status,200);assert.deepEqual(await opened.json(),{path:p,requested_path:p});
    const cookie=login+'; '+opened.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const doc=await call(p,{headers:{cookie,accept:'text/html'}});
    assert.equal(doc.status,200);assert.ok((await doc.text()).includes('/fixture/'+game.game_id+'"'));
    const other=await call(p,{headers:{cookie:cookie.replace(login,'sw_session='+'c'.repeat(64)),accept:'text/html'}});
    assert.ok(!(await other.text()).includes('/fixture/'));
    assert.equal(posts.length,start+1);assert.equal(posts.at(-1).game_id,game.game_id);
  }
  const p='/games/'+ids.values().next().value;
  failure=touch?'plain':true;
  assert.equal((await play(p,login)).status,502);assert.equal(posts.length,categories.size+1);
  assert.equal(actions.filter(a=>a==='create').length,posts.length);
  assert.equal(actions.filter(a=>a==='open').length,posts.length);
  assert.equal(actions.filter(a=>a==='heartbeat').length,categories.size);
  if(touch){
    assert.ok(title.includes('/telegram/promotion/2026-12-15.jpg'));
    assert.ok(title.includes('swGameOpen .36s'));
    for(const scenario of ['once','repeated','revoked','ambiguous','message','later']){
      const start=posts.length,issued=grants.size;
      active=scenario!=='revoked';failure=scenario;
      const r=await play(p,login);
      const recovers=scenario==='once'||(reviewed&&scenario==='message');
      assert.equal(r.status,recovers?200:502);
      assert.equal(grants.size,issued+1);
      const retried=recovers||scenario==='repeated';
      assert.equal(posts.length,start+(retried?2:1));
      if(retried)assert.deepEqual(posts.at(-1),posts.at(-2));
    }
    assert.equal(actions.filter(a=>a==='create').length,grants.size);
    assert.equal(actions.filter(a=>a==='open').length,grants.size);
    assert.ok(actions.every(a=>['create','open','heartbeat'].includes(a)));
  }
  if(campaign){
    const path='/games/csa_46868';
    active=true;failure='plain';
    const start=posts.length;
    const shelby=await call(path,{method:'POST',body:'mode=real',headers:{origin,cookie:login,accept:'text/html','content-type':'application/x-www-form-urlencoded'}});
    assert.equal(shelby.status,303);
    const loc=shelby.headers.get('location');
    assert.equal(loc,path+'?entry=retry');
    for(let i=0;i<3;i++){
     const page=await call(loc,{headers:{accept:'text/html',cookie:login}});
     assert.equal(page.status,200);
     const html=await page.text();assert.ok(html.includes('Shelby Online Video Slot')&&html.includes('action="'+path+'"'));
    }
    assert.equal(posts.length,start+1);
    const before=accountReads;failure=false;
    const reopened=await play(path,login);
    assert.equal(reopened.status,200);
    assert.equal(accountReads,before+1);assert.equal(posts.length,start+2);
    assert.equal(posts.at(-1).game_id,'46868');assert.equal(posts.at(-1).player_id,posts.at(-2).player_id);
    assert.equal((await reopened.json()).path,path);
    console.log('PASS: Shelby uncertain gateway, three safe page views, one fresh readiness read on deliberate retry');
  }
  const response=await seo.fetch(new Request(origin+'/csa-assets-r3/dashboard-catalogue.mjs?v='+revision),
    {PLAYER:{fetch:r=>provider.fetch(r,env,{})}},{});
  assert.equal(response.headers.get('x-sw-touch'),'ranked-2');
  const dashboard=await response.text();
  assert.doesNotMatch(dashboard,/active\.abort\(\)|AbortSignal\.timeout\(/);
  assert.ok(dashboard.includes('Largest')&&dashboard.includes('Top Winners'));
  assert.match(dashboard,/export function createDashboard\(/);assert.match(dashboard,/export function createWinnersPanel\(/);
  assert.ok(dashboard.includes('preferences.mjs?v='+revision));
  const guestScript=await (await call('/csa-assets-r3/catalogue-directory.mjs?v='+revision)).text();
  assert.match(guestScript,/rememberEntryPlay\(form\)/);
  assert.ok(assets['catalogue-play.mjs'].body.includes('dashboard-catalogue.mjs?v='+revision));
  const signals=new EventTarget(),nav=[],requests=[];
  globalThis.window=signals;globalThis.document={querySelectorAll:()=>[]};
  globalThis.sessionStorage={setItem(){},removeItem(){}};
  globalThis.location={href:origin+'/',assign:path=>nav.push(path)};
  globalThis.fetch=async (path,init)=>{requests.push(path);assert.equal(init.body,'mode=real');return Response.json({path,requested_path:path})};
  const moduleUrl=src=>'data:text/javascript;base64,'+Buffer.from(src).toString('base64');
  const {beginPlay}=await import(moduleUrl(assets['preferences.mjs'].body));
  const q='/games/'+[...ids][1];
  await Promise.all([beginPlay(p),beginPlay(q),beginPlay(p)]);
  assert.deepEqual(requests,[p]);assert.deepEqual(nav,[p]);
  signals.dispatchEvent(new Event('pagehide'));signals.dispatchEvent(new Event('pageshow'));
  await beginPlay(q);assert.deepEqual(requests,[p,q]);assert.deepEqual(nav,[p,q]);
  if(touch){
    signals.dispatchEvent(new Event('pagehide'));
    let finish;
    const delayed=new Promise(resolve=>{finish=resolve;});
    globalThis.fetch=async path=>{if(path===p)await delayed;return Response.json({path,requested_path:path});};
    const source={isConnected:true,closest:()=>false};
    const late=beginPlay(p,source);
    source.isConnected=false;
    await beginPlay(q,{isConnected:true,closest:()=>false});
    finish();assert.equal(await late,false);assert.deepEqual(nav,[p,q,q]);
  }
  console.log('PASS: directory, guest login, real-mode contract, per-title reload, identity isolation, failed launch, dashboard, repeated taps, Back');
} finally {
  globalThis.fetch=previousFetch;
  fs.rmSync(candidate,{recursive:true,force:true});
}
