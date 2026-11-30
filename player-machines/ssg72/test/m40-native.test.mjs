import test from 'node:test';
import assert from 'node:assert/strict';
import {M40_ASSETS,M40_FRAMES} from '../multi-hot-40/assets.mjs';
import {nativeFrameTransform,loadM40NativeArt} from '../multi-hot-40/native-art.mjs';
import {fitM40Viewport,createM40Renderer} from '../multi-hot-40/renderer.mjs';
import {createM40Sound} from '../multi-hot-40/audio.mjs';
test('native TexturePacker rotation preserves source padding and swaps packed dimensions',()=>{
 const bet=nativeFrameTransform(M40_FRAMES['Bets/Button'],{x:10,y:20,width:613,height:122});
 assert.equal(bet.rotated,true);assert.deepEqual(bet.trim,{x:15,y:0});assert.equal(bet.source.width,122);assert.equal(bet.source.height,583);assert.equal(bet.rotationTranslationY,122);
 const symbol=nativeFrameTransform(M40_FRAMES['Box/0']);assert.deepEqual(symbol.trim,{x:141,y:132});assert.deepEqual(symbol.scale,{x:1,y:1});
});
test('native loader rejects altered bytes before any image decoder sees them',async()=>{
 let decodes=0;await assert.rejects(loadM40NativeArt({readPin:async()=>new Uint8Array([0]),createImage:async()=>{decodes++;return {};}}),/PIN_MISMATCH/);assert.equal(decodes,0);
});
test('landscape and portrait cabinets fit their viewport without body scrolling',()=>{
 for(const[w,h]of [[1280,630],[390,844],[1363,740]]){const fit=fitM40Viewport(w,h);assert.ok(fit.x>=0&&fit.y>=0);assert.ok(fit.width<=w+.001&&fit.height<=h+.001);}
});
test('native sound requires a gesture choice and rejects unsupported substitutions',async()=>{
 let contexts=0;const sound=createM40Sound({readVerified:async()=>new Uint8Array(),makeContext:()=>{contexts++;throw Error('test gesture')}});
 assert.equal(await sound.play('spin'),false);assert.equal(contexts,0);await sound.choose(false);assert.equal(contexts,0);
 await assert.rejects(sound.choose(true),/test gesture/);assert.equal(contexts,1);await sound.close();
 const effects=M40_ASSETS.filter(x=>/\/Sound\/MultiHot40\//.test(x.url));assert.ok(effects.some(x=>x.url.endsWith('/Buttons/Spin.mp3')));assert.ok(effects.some(x=>x.url.endsWith('/Start/Background.mp3')&&x.bytes>2000000));
});
test('STOP accelerates presentation once, never requests a second financial round',()=>{
 const noop=()=>{},context=new Proxy({},{get:()=>noop,set:()=>true}),canvas={getContext:()=>context,getBoundingClientRect:()=>({left:0,top:0,width:1363,height:740})};let tick,presented=0;
 const renderer=createM40Renderer({canvas,art:{draw:noop,background:noop},requestFrame:fn=>{tick=fn;return 1},cancelFrame:noop,onPresented:()=>presented++});
 const grid=Array.from({length:4},()=>['seven','bell','grapes','watermelon','lemon']);
 renderer.present({roundId:'a',grid,wheelMultiplier:2,finalWin:'0.00'});assert.throws(()=>renderer.present({roundId:'b',grid,wheelMultiplier:1,finalWin:'0.00'}),/BUSY/);
 assert.equal(renderer.accelerate(),true);tick(performance.now()+300);assert.equal(presented,1);assert.equal(renderer.accelerate(),false);renderer.paint();assert.equal(presented,1);
 assert.equal(renderer.hit(1217,362),'spin');renderer.close();
});

test('M40 model admission rejects reused three-row math, Foxy features and unsupported denomination',async()=>{
 const {verifyM40Model}=await import('../multi-hot-40/receipt.mjs');
 const {M40_LINE_PATHS}=await import('../multi-hot-40/line-paths.mjs');
 const {M40_SYMBOLS,M40_COEFFICIENTS}=await import('../multi-hot-40/public-quote.mjs');
 const model={id:'ssg72_multi_hot_40_v1',currency:'ETB',reels:5,rows:4,paylines:40,linePaths:M40_LINE_PATHS,
  paytable:Object.fromEntries(M40_SYMBOLS.map((s,i)=>[s,Object.fromEntries(M40_COEFFICIENTS[i].map((v,j)=>[j+3,v]))])),
  symbols:[...M40_SYMBOLS],wheel:{values:[1,2,3,4,5]},maxWinMultiplier:2500,rules:{lineDirection:'left_to_right',minimumMatch:3,betAllocation:'total_bet_divided_by_lines',scatter:null,wildSymbols:[]},features:{freeSpins:{spins:0}},strips:Array.from({length:5},()=>[...M40_SYMBOLS]),betLevels:['0.40','0.80']};
 assert.equal(verifyM40Model(model),model);
 for(const change of [m=>m.rows=3,m=>m.paytable.seven[5]=2000,m=>m.rules.wildSymbols=['fox'],m=>m.strips[0][0]='wild',m=>m.betLevels=['1.00'],m=>m.betLevels=['0.00']]){
  const wrong=structuredClone(model);change(wrong);assert.throws(()=>verifyM40Model(wrong));
 }
});

test('M40 startup, BET, native audio and cabinet assembly modules load beside the unchanged PR25 modules',async()=>{await Promise.all([import('../multi-hot-40/startup.mjs'),import('../multi-hot-40/bets.mjs'),import('../multi-hot-40/inputs.mjs'),import('../multi-hot-40/cabinet.mjs')]);});
