import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {validHighlight,winnerCaption,payoutPanel,formatETB} from '../restore-games-20261215/hourly.mjs';
import {selectSpotlight} from '../restore-games-20261215/studio-hour.mjs';
const at=Date.parse('2026-12-18T22:30:00.000Z');
const item={player:'23****988',game_id:'46868',amount_minor:39001,played_at:new Date(at-4000).toISOString()};
const feed={currency:'ETB',period:'day',winners:[item]};
const lookup=id=>id==='46868'?{name:'Shelby Online Video Slot'}:null;
test('only unique hourly windows, public payouts and official titles enter the poster',()=>{
 const spot=selectSpotlight(feed,lookup,at+7000);
 assert.deepEqual(spot,{minor:39001,title:'Shelby Online Video Slot',time:at-4000});
 assert.equal(selectSpotlight({...feed,currency:'USD'},lookup,at),null);
 for(const invalid of [{amount_minor:0},{amount_minor:'50000'},{amount_minor:4.5},{game_id:'88'},{played_at:new Date(at+1).toISOString()},{played_at:new Date(at-3600000).toISOString()}]){
  assert.equal(selectSpotlight({...feed,winners:[{...item,...invalid}]},lookup,at),null);
 }
 assert.equal(selectSpotlight(feed,lookup,at+3600000),null);
 assert.equal(validHighlight({...spot,title:'https://example.invalid'},at),false);
 const caption=winnerCaption(encodeURIComponent(JSON.stringify(spot)),at);
 assert.match(caption,/390\.01 ETB/);
 assert.match(caption,/19\.12\.2026  ·  01:29:56 GMT\+3/);
 assert.doesNotMatch(caption,/\*\*|\b(?:ai|automatic|automatically)\b/i);
 assert.doesNotMatch(winnerCaption('',at),/ETB/);
 assert.equal(formatETB(Number.MAX_SAFE_INTEGER),'90,071,992,547,409.91 ETB');
});
test('dynamic panels are readable, lossless indexed PNGs with bounded dimensions',async()=>{
 for(const n of [1,100,9999,700500,123456789,Number.MAX_SAFE_INTEGER]){
  const buf=Buffer.from(await(await payoutPanel(n)).arrayBuffer());
  const idat=buf.indexOf('IDAT');
  assert.equal(buf.readUint32BE(16),1024);assert.equal(buf.readUint32BE(20),220);
  const pixels=inflateSync(buf.subarray(idat+4,idat+4+buf.readUint32BE(idat-4)));
  assert.equal(pixels.length,1025*220);
  assert.ok(pixels.subarray(90*1025,180*1025).includes(1));
  for(let y=0;y<220;y++)assert.equal(pixels[y*1025],0);
 }
});
