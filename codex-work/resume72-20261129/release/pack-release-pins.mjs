// Lossless, offline packing of fresh and retained presentation metadata.
// The format extends the deployed dictionary packer: it shares exact asset rows,
// hashes and HTML lines without changing the exported object or manifest bytes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const json=value=>JSON.stringify(value);
const hash=value=>createHash('sha256').update(value).digest('hex');
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;
const assetFields=new Set(['kvKey','size','sha256','type','source','module']);

function pinsIn(value){
 assert(plain(value),'RELEASE_PINS_MUST_BE_OBJECT');
 const dedicated=Object.hasOwn(value,'shared');
 const allowed=dedicated?['presencePath','shared','games','retained']:['games','retainedGames'];
 assert(Object.keys(value).every(key=>allowed.includes(key)),'UNKNOWN_RELEASE_PINS_FIELD');
 assert(Array.isArray(value.games)&&value.games.length>0,'MISSING_GAME_PINS');
 if(dedicated){
  assert(typeof value.presencePath==='string'&&value.presencePath.startsWith('/'),'INVALID_PRESENCE_PATH');
  assert(plain(value.shared),'MISSING_SHARED_PIN');
  if(value.retained){
   assert(plain(value.retained)&&Object.keys(value.retained).length===2&&Object.hasOwn(value.retained,'shared')&&Object.hasOwn(value.retained,'games'),'INVALID_RETAINED_SHAPE');
   assert(plain(value.retained.shared)&&Array.isArray(value.retained.games),'INVALID_RETAINED_PINS');
  }
  return [value.shared,...value.games,...(value.retained?[value.retained.shared,...value.retained.games]:[])];
 }
 assert(!Object.hasOwn(value,'retainedGames')||Array.isArray(value.retainedGames),'INVALID_RETAINED_GAMES');
 return [...value.games,...(value.retainedGames||[])];
}

export function releasePinsProof(value){
 const pins=pinsIn(value),releases=new Set();let assetCount=0,externalCount=0;
 const manifests=pins.map(pin=>{
  assert(plain(pin),'PIN_MUST_BE_OBJECT');
  assert(Object.keys(pin).every(key=>['release','gameId','accountPath','manifestKey','manifestSha256','manifestSize','inlineManifest'].includes(key)),'UNKNOWN_PIN_FIELD');
  assert(typeof pin.release==='string'&&pin.release.length>0&&!releases.has(pin.release),'INVALID_OR_DUPLICATE_RELEASE');releases.add(pin.release);
  assert(typeof pin.inlineManifest==='string','MISSING_INLINE_MANIFEST');
  assert.equal(Buffer.byteLength(pin.inlineManifest),pin.manifestSize,'INLINE_MANIFEST_SIZE_MISMATCH');
  assert.equal(hash(pin.inlineManifest),pin.manifestSha256,'INLINE_MANIFEST_HASH_MISMATCH');
  assert.equal(pin.manifestKey,'native72/manifests/'+pin.manifestSha256,'MANIFEST_KEY_MISMATCH');
  const manifest=JSON.parse(pin.inlineManifest),canonical=json(manifest);
  assert(pin.inlineManifest===canonical||pin.inlineManifest===canonical+'\n','NONCANONICAL_INLINE_MANIFEST');
  assert.equal(manifest.release,pin.release,'MANIFEST_RELEASE_MISMATCH');
  assert.equal(manifest.gameId,pin.gameId,'MANIFEST_GAME_MISMATCH');
  assert(plain(manifest.assets),'MISSING_MANIFEST_ASSETS');
  if(manifest.externalDependencies!==undefined)assert(plain(manifest.externalDependencies),'INVALID_EXTERNAL_DEPENDENCIES');
  if(manifest.htmlTemplate!==undefined)assert.equal(typeof manifest.htmlTemplate,'string','INVALID_HTML_TEMPLATE');
  for(const [kind,assets]of [['assets',manifest.assets],['externalDependencies',manifest.externalDependencies||{}]]){
   for(const [name,asset]of Object.entries(assets)){
    assert(name.length>0&&plain(asset),'INVALID_ASSET');
    assert(Object.keys(asset).every(key=>assetFields.has(key)),'UNKNOWN_ASSET_FIELD');
    assert.match(asset.sha256,/^[a-f0-9]{64}$/,'INVALID_ASSET_HASH');
    assert(Number.isSafeInteger(asset.size)&&asset.size>=0,'INVALID_ASSET_SIZE');
    assert(typeof asset.type==='string'&&asset.type.length>0,'INVALID_ASSET_TYPE');
    assert(typeof asset.kvKey==='string'||typeof asset.module==='string','MISSING_ASSET_LOCATOR');
    for(const [key,item]of Object.entries(asset))if(key!=='size')assert.equal(typeof item,'string','INVALID_ASSET_FIELD_TYPE');
   }
   if(kind==='assets')assetCount+=Object.keys(assets).length;else externalCount+=Object.keys(assets).length;
  }
  return {release:pin.release,sha256:pin.manifestSha256,bytes:pin.manifestSize,
   assets:Object.keys(manifest.assets).length,external:Object.keys(manifest.externalDependencies||{}).length,
   assetsSha256:hash(json(Object.entries(manifest.assets))),
   externalSha256:hash(json(Object.entries(manifest.externalDependencies||{}))),
   htmlSha256:manifest.htmlTemplate===undefined?null:hash(manifest.htmlTemplate)};
 });
 return {semanticSha256:hash(json(value)),assetCount,externalCount,manifests};
}

export function assertReleasePinsEquivalent(expected,actual){
 assert.deepEqual(actual,expected,'RELEASE_PINS_VALUE_CHANGED');
 assert.equal(json(actual),json(expected),'RELEASE_PINS_PROPERTY_ORDER_CHANGED');
 const before=releasePinsProof(expected),after=releasePinsProof(actual);
 assert.deepEqual(after,before,'RELEASE_PINS_PROOF_CHANGED');
 pinsIn(expected).forEach((pin,index)=>assert.equal(pinsIn(actual)[index].inlineManifest,pin.inlineManifest,'INLINE_MANIFEST_BYTES_CHANGED'));
 return before;
}

// Parse generated JSON only. Input files never execute as JavaScript.
export function parseReleasePinsSource(source){
 const text=typeof source==='string'?source:source.toString('utf8');
 const match=text.match(/^(?:\s*\/\/[^\n]*\n)*\s*export const releasePins\s*=\s*([\s\S]+);\s*$/);
 assert(match,'EXPECTED_PLAIN_RELEASE_PINS_EXPORT');
 const value=JSON.parse(match[1]);releasePinsProof(value);return value;
}

// Encode only the repeated dictionary literals. SHA-256 base64 values remain
// outside this stream, so incompressible digest bytes are never base64-encoded
// twice. Commands are unsigned varints: even = literal byte count * 2,
// odd = copied byte count * 2 + 1, followed by its backward distance.
export function encodePinTableBytes(input){
 assert(input instanceof Uint8Array&&input.length<=16*1024*1024,'INVALID_PIN_TABLE_BYTES');
 const output=[],previous=new Map();let at=0,literalStart=0;
 const number=value=>{do{const rest=Math.floor(value/128);output.push((value%128)|(rest?128:0));value=rest;}while(value);};
 const literal=end=>{if(end<=literalStart)return;number((end-literalStart)*2);for(let i=literalStart;i<end;i++)output.push(input[i]);};
 const key=index=>(input[index]<<16)|(input[index+1]<<8)|input[index+2];
 const remember=index=>{
  if(index+2>=input.length)return;
  const value=key(index);let history=previous.get(value);if(!history){history=[];previous.set(value,history);}
  history.push(index);if(history.length>96)history.splice(0,history.length-96);
 };
 while(at<input.length){
  let length=0,distance=0;
  if(at+3<input.length){
   const history=previous.get(key(at))||[],limit=Math.min(4096,input.length-at);
   for(let i=history.length-1,checked=0;i>=0&&checked<64;i--,checked++){
    const before=history[i];if(at-before>65535)break;
    let count=0;while(count<limit&&input[before+count]===input[at+count])count++;
    if(count>length){length=count;distance=at-before;if(length===limit)break;}
   }
  }
  if(length>=4){
   literal(at);number(length*2+1);number(distance);
   for(let i=0;i<length;i++)remember(at+i);at+=length;literalStart=at;
  }else{remember(at);at++;}
 }
 literal(input.length);return Uint8Array.from(output);
}

// This exact function is also embedded into the generated Worker module.
// Its bounds checks reject truncated, forward, zero-length or oversized copies.
export function decodePinTableBytes(input,size){
 if(!(input instanceof Uint8Array)||!Number.isSafeInteger(size)||size<0||size>16777216)throw Error('INVALID_PIN_TABLE_BYTES');
 const output=new Uint8Array(size);let at=0,written=0;
 const number=()=>{let value=0,factor=1;for(let i=0;i<5;i++){if(at>=input.length)throw Error('TRUNCATED_PIN_TABLE');const byte=input[at++];value+=(byte&127)*factor;if(!(byte&128))return value;factor*=128;}throw Error('INVALID_PIN_TABLE_INTEGER');};
 while(at<input.length){
  const code=number(),length=Math.floor(code/2);
  if(!length||length>size-written)throw Error('INVALID_PIN_TABLE_LENGTH');
  if(code%2){const distance=number();if(length<4||!distance||distance>written)throw Error('INVALID_PIN_TABLE_DISTANCE');for(let i=0;i<length;i++)output[written+i]=output[written+i-distance];}
  else{if(length>input.length-at)throw Error('TRUNCATED_PIN_TABLE');output.set(input.subarray(at,at+length),written);at+=length;}
  written+=length;
 }
 if(written!==size)throw Error('INCOMPLETE_PIN_TABLE');return output;
}

export function packReleasePins(value){
 const proof=releasePinsProof(value);
 const strings=[],digests=[],shapes=[],rows=[],lines=[],manifests=[];
 const maps=new Map();
 const intern=(table,item)=>{
  let map=maps.get(table);if(!map){map=new Map();maps.set(table,map);}
  const signature=json(item);if(map.has(signature))return map.get(signature);
  const index=table.length;table.push(item);map.set(signature,index);return index;
 };
 const str=value=>intern(strings,value);
 const pattern=(text,digest)=>{
  const pieces=text.split(digest);
  return pieces.length===2?pieces.map(str):str(text);
 };
 const assetRow=(name,asset)=>{
  const order=Object.keys(asset),digest=intern(digests,Buffer.from(asset.sha256,'hex').toString('base64'));
  const values=order.filter(key=>key!=='sha256').map(key=>key==='size'?asset[key]:key==='kvKey'?pattern(asset[key],asset.sha256):str(asset[key]));
  return intern(rows,[pattern(name,asset.sha256),digest,intern(shapes,order),...values]);
 };
 for(const pin of pinsIn(value)){
  const manifest=JSON.parse(pin.inlineManifest);
  const entries=Object.entries(manifest).map(([key,item])=>[key,
   key==='htmlTemplate'?item.split('\n').map(line=>intern(lines,line)):
   key==='assets'||key==='externalDependencies'?Object.entries(item).map(([name,asset])=>assetRow(name,asset)):item]);
  manifests.push([entries,pin.inlineManifest.slice(json(manifest).length)]);
 }
 const outer=structuredClone(value);pinsIn(outer).forEach((pin,index)=>{pin.inlineManifest=index;});
 const tableBytes=Buffer.from(json([strings,shapes,rows,lines,manifests,outer])),packedTables=encodePinTableBytes(tableBytes);
 assert.deepEqual(Buffer.from(decodePinTableBytes(packedTables,tableBytes.length)),tableBytes,'PIN_TABLE_CODEC_MISMATCH');
 // Decode synchronously with the same standard atob and JSON primitives as the
 // live dictionary format plus a bounded literal copier. No dynamic code,
 // decompression stream, dependency, runtime permission or I/O is added.
 const source='// Lossless fresh and retained release metadata; generated offline.\n'
  +decodePinTableBytes.toString()+'\n'
  +'const[s,o,r,l,m,p]=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(decodePinTableBytes(Uint8Array.from(atob('+json(Buffer.from(packedTables).toString('base64'))+'),c=>c.charCodeAt(0)),'+tableBytes.length+'))),h='+json(digests)+'.map(x=>Array.from(atob(x),c=>c.charCodeAt(0).toString(16).padStart(2,"0")).join(""));\n'
  +'const f=(x,d)=>Array.isArray(x)?s[x[0]]+d+s[x[1]]:s[x],a=r.map(([n,i,k,...v])=>{const d=h[i];let j=0;return[f(n,d),Object.fromEntries(o[k].map(c=>[c,c==="sha256"?d:c==="size"?v[j++]:c==="kvKey"?f(v[j++],d):s[v[j++]]]))]}),t=m.map(([e,n])=>JSON.stringify(Object.fromEntries(e.map(([k,v])=>[k,k==="htmlTemplate"?v.map(i=>l[i]).join("\\n"):k==="assets"||k==="externalDependencies"?Object.fromEntries(v.map(i=>a[i])):v])))+n);\n'
  +'const u=v=>{if(v&&typeof v==="object")for(const[k,x]of Object.entries(v))k==="inlineManifest"?v[k]=t[x]:u(x)};u(p);export{p as releasePins};\n';
 return {source,proof,stats:{bytes:Buffer.byteLength(source),pins:manifests.length,
  uniqueRows:rows.length,uniqueHashes:digests.length,strings:strings.length,shapes:shapes.length,htmlLines:lines.length,
  literalBytes:tableBytes.length,packedLiteralBytes:packedTables.length}};
}

export async function verifyPackedReleasePins(source,expected){
 const exports=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 assert.deepEqual(Object.keys(exports),['releasePins'],'RELEASE_PINS_EXPORTS_CHANGED');
 return assertReleasePinsEquivalent(expected,exports.releasePins);
}

export async function packReleasePinsFile(input,output){
 assert.notEqual(resolve(input),resolve(output),'INPUT_OUTPUT_MUST_DIFFER');
 const original=await readFile(input),expected=parseReleasePinsSource(original),packed=packReleasePins(expected);
 await verifyPackedReleasePins(packed.source,expected);
 await mkdir(dirname(resolve(output)),{recursive:true});await writeFile(output,packed.source);
 return {input:resolve(input),output:resolve(output),inputBytes:original.length,outputBytes:Buffer.byteLength(packed.source),
  savedBytes:original.length-Buffer.byteLength(packed.source),sha256:hash(packed.source),...packed.proof,stats:packed.stats};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [input,output]=process.argv.slice(2);assert(input&&output,'Usage: node pack-release-pins.mjs INPUT_PLAIN_MODULE OUTPUT_PACKED_MODULE');
 console.log(json(await packReleasePinsFile(input,output)));
}
