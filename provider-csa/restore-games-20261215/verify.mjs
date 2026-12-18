// Offline verification. Usage: node verify.mjs ACTIVE_DIR DEC15_DIR SEO_DIR public-rows.json
// Each row has game_id, name, studio, studio_name, category, mobile, new and featured.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {restoreGames, revision} from './restore.mjs';

const [activeDir, decDir, seoDir, rows] = process.argv.slice(2);
function sources(root) {
  const files=fs.readdirSync(root,{recursive:true}).filter(n=>n.endsWith('.mjs'));
  return Object.fromEntries(files.map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')]));
}
const live=sources(activeDir), historical=sources(decDir);
const restored=restoreGames(live,historical);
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
    if (/wallet|withdrawal|ranking|report|security|boundary|receipt|mailbox|support|deposit/.test(file))
      assert.equal(source,live[file],file);
  }
  const {assets}=await read(candidate,'assets.mjs');
  const old=await read(decDir,'directory.mjs'), next=await read(candidate,'directory.mjs');
  const {installCsa}=await read(candidate,'worker.mjs');
  const {withGuestEntryPlay}=await read(candidate,'guest-play-entry-20261212/wrapper.mjs');
  const {default:seo}=await read(seoDir,'worker.mjs');
  assert.equal(assets['dashboard-live.mjs'].body,(await read(activeDir,'assets.mjs')).assets['dashboard-live.mjs'].body);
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
  assert.equal(restored['catalogue.mjs'],live['catalogue.mjs']);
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
  const grants=new Map(), posts=[], actions=[];
  const env={PORTAL:'player',PLAYER_ORIGIN:origin,CSA_KEY_ID:'fixture',CSA_SECRET:crypto.randomUUID(),
    SSG_OFFICIAL_REFERENCES:{async get(key){assert.equal(key,'csa/catalog-v1');return snapshot}},
    CSA_WALLET:{async handle(request){
      assert.equal(new URL(request.url).pathname,'/api/csa/play-session');
      assert.ok(request.headers.get('cookie').includes(login));
      const b=await request.json(); actions.push(b.action);
      if(b.action==='create'){const id=crypto.randomUUID();grants.set(id,b.game_id);return Response.json({id});}
      assert.ok(grants.has(b.id));
      if(b.action==='heartbeat')return Response.json({active:true,expires:Date.now()+3600000});
      assert.equal(b.action,'open');
      return Response.json({player_id:'local',account_player_id:account,game_id:grants.get(b.id),
        email:'local@example.invalid',phone:'+251000000000',country:'ET'});
    }}};
  const provider=withGuestEntryPlay(installCsa({async fetch(req){
    assert.equal(new URL(req.url).pathname,'/api/machine-session');
    return Response.json({authenticated:req.headers.get('cookie')?.includes(login)===true});
  }}));
  const call=(p,init)=>provider.fetch(new Request(new URL(p,origin),init),env,{});
  let failure=false;
  globalThis.fetch=async (url,options)=>{
    assert.ok(url.startsWith('https://api.casinosoftwareaggregator.com/v1/'));
    if(url.endsWith('/account'))return Response.json({status:'active',credit:1,wallet_url:origin+'/api/csa/wallet'});
    assert.ok(url.endsWith('/sessions')); assert.equal(options.method,'POST');
    const p=JSON.parse(options.body);posts.push(p);
    assert.equal(p.player_id,account);assert.equal(p.currency,'ETB');assert.notEqual(p.demo,true);
    if(failure)return Response.json({error:'LAUNCH_FAILED'},{status:502});
    return Response.json({currency:'ETB',demo:false,player_id:p.player_id,launch_url:'https://api.casinosoftwareaggregator.com/fixture/'+p.game_id});
  };
  const play=(p,cookie='',body='mode=real')=>call(p,{method:'POST',body,headers:{
    cookie,origin,accept:'application/json','x-superwin-play':'inline-v1','content-type':'application/x-www-form-urlencoded'}});
  for(const category of categories) {
    const game=snapshot.games.find(g=>g.category===category), p='/games/csa_'+game.game_id;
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
  failure=true;
  assert.equal((await play(p,login)).status,502);assert.equal(posts.length,categories.size+1);
  assert.equal(actions.filter(a=>a==='create').length,posts.length);
  assert.equal(actions.filter(a=>a==='open').length,posts.length);
  assert.equal(actions.filter(a=>a==='heartbeat').length,categories.size);
  const response=await seo.fetch(new Request(origin+'/csa-assets-r3/dashboard-catalogue.mjs?v='+revision),
    {PLAYER:{fetch:r=>provider.fetch(r,env,{})}},{});
  assert.equal(response.headers.get('x-sw-touch'),'ranked-2');
  const dashboard=await response.text();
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
  console.log('PASS: directory, guest login, real-mode contract, per-title reload, identity isolation, failed launch, dashboard, repeated taps, Back');
} finally {
  globalThis.fetch=previousFetch;
  fs.rmSync(candidate,{recursive:true,force:true});
}
