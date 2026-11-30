import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {packReleasePins,releasePinsProof,assertReleasePinsEquivalent,parseReleasePinsSource,
 verifyPackedReleasePins,packReleasePinsFile,encodePinTableBytes,decodePinTableBytes} from './pack-release-pins.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const sha=digest('an exact media asset'),otherSha=digest('a distinct source asset');
const media={kvKey:'native72/media/'+sha,size:29,sha256:sha,type:'image/png'};
const source={kvKey:'native72/source/'+otherSha,sha256:otherSha,size:37,type:'application/javascript; charset=utf-8'};
const pin=(manifest,newline='\n')=>{
 const inlineManifest=JSON.stringify(manifest)+newline,manifestSha256=digest(inlineManifest);
 return {release:manifest.release,...(manifest.gameId?{gameId:manifest.gameId}:{}),manifestKey:'native72/manifests/'+manifestSha256,manifestSha256,manifestSize:Buffer.byteLength(inlineManifest),inlineManifest};
};
const game=(release,id='habesha_fortune_5_native')=>pin({release,gameId:id,
 htmlTemplate:'<!doctype html>\n<div title="Unicode: ሰላም / Soomaali / 😀">\n<script src="/'+release+'/app.mjs"></script>\n</div>\n',
 assets:{['symbol-'+sha+'.png']:{...media},'app.mjs':{...source},['literal-'+sha+'-'+sha+'.txt']:{...media}}});
const fixture=()=>({presencePath:'/player/presence.mjs',
 shared:pin({release:'shared-new',assets:{'source.mjs':{...source}}}),
 games:[game('habesha-new'),game('deluxe-new','multi_hot_5_deluxe_native')],
 retained:{shared:pin({release:'shared-old',assets:{'source.mjs':{...source}}},''),
  games:[game('habesha-old'),game('deluxe-old','multi_hot_5_deluxe_native')]}});
const pairFixture=()=>{
 const make=(release,reorder=false)=>pin({schema:1,release,gameId:'fresh_multihot10',route:'/own-game/',
  sourceHtml:{size:5,sha256:digest('hello')},htmlTemplate:'<main>own game</main>\n',htmlSize:22,htmlSha256:digest('<main>own game</main>\n'),
  assets:{'app.mjs':reorder?{kvKey:source.kvKey,size:source.size,sha256:source.sha256,type:source.type}:{...source}},
  externalDependencies:{
   ['/own-game/assets/'+sha+'.png']:{source:'kv',kvKey:'original/media/'+sha+'.png',size:media.size,sha256:sha,type:'image/png'},
   '/own-game/atlas.json':{source:'retained-worker-module',module:'exact-original-atlas.mjs',size:37,sha256:otherSha,type:'application/json; charset=utf-8'},
  }});
 return {games:[make('pair-new')],retainedGames:[make('pair-old',true)]};
};

test('fresh and retained packages round-trip exact manifests, byte counts, hashes, order, Unicode and terminal newlines',async()=>{
 const expected=fixture(),before=JSON.stringify(expected),packed=packReleasePins(expected);
 assert.deepEqual(await verifyPackedReleasePins(packed.source,expected),releasePinsProof(expected));
 assert.equal(JSON.stringify(expected),before,'Packing must not mutate its source');
 assert.equal(packed.source,packReleasePins(expected).source,'Output must be deterministic');
 assert.equal(packed.proof.manifests.length,6);
 assert.equal(packed.stats.uniqueHashes,2);
 assert(packed.stats.uniqueRows<packed.proof.assetCount,'Identical fresh/retained rows must share dictionary entries');
 assert(!packed.source.includes('eval('));assert(!packed.source.includes('DecompressionStream'));
});

test('next-pair pins preserve both asset field orders and exact external KV/module descriptors',async()=>{
 const expected=pairFixture(),packed=packReleasePins(expected);
 await verifyPackedReleasePins(packed.source,expected);
 assert.equal(packed.stats.shapes,4);
 assert.equal(packed.proof.externalCount,4);
 assert.deepEqual(Object.keys(JSON.parse(expected.games[0].inlineManifest).assets['app.mjs']),['kvKey','sha256','size','type']);
 assert.deepEqual(Object.keys(JSON.parse(expected.retainedGames[0].inlineManifest).assets['app.mjs']),['kvKey','size','sha256','type']);
});

test('plain JSON input is parsed without executing source or trailing statements',()=>{
 const expected=fixture();
 assert.deepEqual(parseReleasePinsSource('// Generated offline\nexport const releasePins = '+JSON.stringify(expected)+';\n'),expected);
 assert.throws(()=>parseReleasePinsSource('export const releasePins = (globalThis.BAD = true);'),SyntaxError);
 assert.throws(()=>parseReleasePinsSource('export const releasePins = '+JSON.stringify(expected)+'; globalThis.BAD=true;'));
 assert.throws(()=>parseReleasePinsSource('import "unexpected"; export const releasePins = '+JSON.stringify(expected)+';'),/EXPECTED_PLAIN_RELEASE_PINS_EXPORT/);
});

for(const [name,mutate,error]of [
 ['manifest byte length',value=>value.shared.manifestSize++,/INLINE_MANIFEST_SIZE_MISMATCH/],
 ['manifest digest',value=>value.shared.manifestSha256='0'.repeat(64),/INLINE_MANIFEST_HASH_MISMATCH/],
 ['manifest KV key',value=>value.shared.manifestKey+='-wrong',/MANIFEST_KEY_MISMATCH/],
 ['release identity',value=>value.shared.release='wrong',/MANIFEST_RELEASE_MISMATCH/],
 ['duplicate retained release',value=>value.retained.shared.release=value.shared.release,/INVALID_OR_DUPLICATE_RELEASE/],
 ['unknown outer data',value=>value.missingDuringDecode='must reject',/UNKNOWN_RELEASE_PINS_FIELD/],
 ['unknown pin data',value=>value.shared.unknown='must reject',/UNKNOWN_PIN_FIELD/],
])test('packing rejects '+name+' before emitting a candidate',()=>{
 const value=fixture();mutate(value);assert.throws(()=>packReleasePins(value),error);
});

test('noncanonical nested JSON and unsupported asset metadata fail rather than being normalized or discarded',()=>{
 const value=fixture(),manifest=JSON.parse(value.shared.inlineManifest);
 const changed=JSON.stringify(manifest,null,2)+'\n';
 value.shared={...value.shared,inlineManifest:changed,manifestSize:Buffer.byteLength(changed),manifestSha256:digest(changed),manifestKey:'native72/manifests/'+digest(changed)};
 assert.throws(()=>packReleasePins(value),/NONCANONICAL_INLINE_MANIFEST/);
 manifest.assets['source.mjs'].unrecognized='must survive or fail';value.shared=pin(manifest);
 assert.throws(()=>packReleasePins(value),/UNKNOWN_ASSET_FIELD/);
});

test('equivalence rejects outer property order, inline trailing whitespace and locator changes',()=>{
 const expected=fixture();
 assert.throws(()=>assertReleasePinsEquivalent(expected,{games:expected.games,presencePath:expected.presencePath,shared:expected.shared,retained:expected.retained}),/RELEASE_PINS_PROPERTY_ORDER_CHANGED/);
 const changed=structuredClone(expected);changed.games[0].inlineManifest+='\n';
 assert.throws(()=>assertReleasePinsEquivalent(expected,changed),/RELEASE_PINS_VALUE_CHANGED/);
 const location=structuredClone(expected);location.retained.games[0].manifestKey+='wrong';
 assert.throws(()=>assertReleasePinsEquivalent(expected,location),/RELEASE_PINS_VALUE_CHANGED/);
});

test('literal codec round-trips empty, incompressible, overlapping, long-distance and UTF-8 data exactly',()=>{
 const noise=Uint8Array.from({length:66000},(_,index)=>(Math.imul(index,129)+Math.floor(index/257)*47)&255);
 for(const bytes of [new Uint8Array(),Uint8Array.from({length:256},(_,i)=>i),
  Buffer.from('a'.repeat(20000)),noise,Buffer.concat([Buffer.from(noise),Buffer.from(noise)]),
  Buffer.from('ሰላም 😀 "quoted" \\ null:\u0000\n'.repeat(800))]){
  const encoded=encodePinTableBytes(bytes);
  assert.deepEqual(Buffer.from(decodePinTableBytes(encoded,bytes.length)),Buffer.from(bytes));
  assert.deepEqual(encoded,encodePinTableBytes(bytes));
 }
});

test('literal decoder rejects malformed streams before an unchecked copy or truncated result',()=>{
 const cases=[
  [[],1,/INCOMPLETE_PIN_TABLE/],
  [[2],1,/TRUNCATED_PIN_TABLE/],
  [[0],0,/INVALID_PIN_TABLE_LENGTH/],
  [[9,0],4,/INVALID_PIN_TABLE_DISTANCE/],
  [[9,1],4,/INVALID_PIN_TABLE_DISTANCE/],
  [[2,97,7,1],4,/INVALID_PIN_TABLE_DISTANCE/],
  [[4,97,98],1,/INVALID_PIN_TABLE_LENGTH/],
  [[128],1,/TRUNCATED_PIN_TABLE/],
  [[128,128,128,128,128],1,/INVALID_PIN_TABLE_INTEGER/],
 ];
 for(const [bytes,size,error]of cases)assert.throws(()=>decodePinTableBytes(Uint8Array.from(bytes),size),error);
 assert.throws(()=>decodePinTableBytes(new Uint8Array(),16777217),/INVALID_PIN_TABLE_BYTES/);
 assert.throws(()=>decodePinTableBytes([],0),/INVALID_PIN_TABLE_BYTES/);
});

test('file packer validates before writing and leaves original/previous output untouched after rejection',async t=>{
 const directory=await mkdtemp(path.join(tmpdir(),'zplay-pin-pack-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const input=path.join(directory,'source.mjs'),output=path.join(directory,'packed.mjs'),expected=fixture();
 const original='export const releasePins = '+JSON.stringify(expected)+';\n';await writeFile(input,original);
 const report=await packReleasePinsFile(input,output);
 assert.equal(await readFile(input,'utf8'),original);
 const previous=await readFile(output,'utf8');assert.equal(Buffer.byteLength(previous),report.outputBytes);
 await verifyPackedReleasePins(previous,expected);
 const broken=fixture();broken.shared.manifestSize++;await writeFile(input,'export const releasePins = '+JSON.stringify(broken)+';\n');
 await assert.rejects(()=>packReleasePinsFile(input,output),/INLINE_MANIFEST_SIZE_MISMATCH/);
 assert.equal(await readFile(output,'utf8'),previous);
 await assert.rejects(()=>packReleasePinsFile(input,input),/INPUT_OUTPUT_MUST_DIFFER/);
});

test('checkpoint modules retain all 12 exact prepack manifest bytes and all shared/current/retained records',async()=>{
 const [{releasePins:dedicated},{releasePins:pair}]=await Promise.all([
  import('./dedicated-release-pins.mjs'),import('./next-pair-release-pins.mjs')]);
 const dedicatedProof=releasePinsProof(dedicated),pairProof=releasePinsProof(pair);
 assert.equal(dedicatedProof.semanticSha256,'66df09dfb72338622caa957ddbb15e8cf538bf82690b9bad7064c3b6a5576120');
 assert.equal(pairProof.semanticSha256,'e0d226281f772dc524bf7c309a441c6963b430d0b0cfd659c0743898ca383cc0');
 assert.equal(dedicatedProof.assetCount,642);assert.equal(pairProof.assetCount,43);assert.equal(pairProof.externalCount,137);
 assert.deepEqual(dedicatedProof.manifests.map(pin=>pin.assets),[9,213,99,9,213,99]);
 assert.deepEqual(pairProof.manifests.map(pin=>pin.external),[16,29,16,30,16,30]);
 const {releasePins:previousPair}=await import('./next-pair-r1-retained-pins.mjs');
 assert.equal(releasePinsProof(previousPair).semanticSha256,'6d08307323f04d6361c4471c1de8f0508115a9de7e288e9da9d5f205824cc84d');
 assert.deepEqual(pair.retainedGames,[...previousPair.games,...previousPair.retainedGames]);
 for(const value of [dedicated,pair]){
  const packed=packReleasePins(value);await verifyPackedReleasePins(packed.source,value);
 }
});
