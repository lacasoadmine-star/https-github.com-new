import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
const built=name=>import(pathToFileURL(join(process.env.CSA_PLAY_FIXTURE_MODULE_DIR,name)));
const api=await built('scoped-receipt.mjs'),legacy=await built('play-receipt.mjs');
const env={CSA_SECRET:'fixture-only-secret'};
const game=id=>({game_id:'fixture',game_name:'Game',launch_url:'https://api.casinosoftwareaggregator.com/play/test',play_id:id});
const jar=new Map([['sw_session','a'.repeat(64)]]);
const request=()=>new Request('https://example.test/games/csa_fixture',{headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')}});
function apply(line){
 const first=line.split(';')[0],i=first.indexOf('='),name=first.slice(0,i);
 if(line.includes('Max-Age=0'))jar.delete(name);else jar.set(name,first.slice(i+1));
}
test('late renew, end and legacy heartbeat cannot replace the latest encrypted launch on the same game',async()=>{
 const a=game(crypto.randomUUID()),b=game(crypto.randomUUID());
 apply(await legacy.sealPlayReceipt(request(),env,a));
 const oldRequest=request(),oldGrant=await api.readReceipt(oldRequest,env,a.game_id);assert.equal(oldGrant.play_id,a.play_id);
 for(const h of await api.launchCookies(request(),env,a))apply(h);
 const firstRequest=request();assert.equal((await api.readReceipt(firstRequest,env,a.game_id)).play_id,a.play_id);
 const delayed=await api.renewReceipt(firstRequest,env,a,Date.now()+3600000);
 for(const h of await api.launchCookies(request(),env,b))apply(h);
 assert.equal((await legacy.readPlayReceipt(request(),env,b.game_id)).play_id,b.play_id);
 apply(delayed);apply(api.expireReceipt(firstRequest,a.play_id));apply(await api.renewReceipt(oldRequest,env,oldGrant,Date.now()+3600000));
 assert.equal((await api.readReceipt(request(),env,b.game_id)).play_id,b.play_id);
 assert.equal(await api.readReceipt(request(),env,'other'),null);
 apply(api.expireReceipt(request(),b.play_id));assert.equal(await api.readReceipt(request(),env,b.game_id),null);
});
