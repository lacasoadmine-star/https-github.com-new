import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {swPlayerAmount,swPlayerResume,patchPlayerAmount,playerAmountRevision} from './player-return.mjs';

for(const bad of [null,undefined,NaN,'',-1,'0.01',0.01,false,[],Infinity,'1e2',Number.MAX_SAFE_INTEGER+1]){
 assert.equal(swPlayerAmount({balance:bad}),'—');
}
assert.equal(swPlayerAmount({balance:1,currency:'USD'}),'—');
assert.equal(swPlayerAmount({balance:0}),'0.00 ETB');
assert.equal(swPlayerAmount({balance:'00001'}),'0.01 ETB');
assert.equal(swPlayerAmount({balance:100}),'1.00 ETB');
assert.equal(swPlayerAmount({balance:200}),'2.00 ETB');
assert.equal(swPlayerAmount({balance:'999999999'}),'9,999,999.99 ETB');
assert.equal(swPlayerAmount({balance:Number.MAX_SAFE_INTEGER}),'90,071,992,547,409.91 ETB');
assert.equal(swPlayerAmount({balance:91512},false),'915.12');
assert.equal(patchPlayerAmount('unknown build'),'unknown build');

let active=true,time=0,wakes=0,reads=0;
const doc={hidden:false},visible={type:'visibilitychange'},cached={persisted:true};
const prices=[92312,92112,91912,91712,91512];
const shown=prices.map(balance=>swPlayerAmount({balance,currency:'ETB'}));
assert.deepEqual(shown,['923.12 ETB','921.12 ETB','919.12 ETB','917.12 ETB','915.12 ETB']);
let header=shown[0];
const listener=swPlayerResume({wake:()=>wakes++},async options=>{
 assert.equal(options.reload,false);
 reads++;
 header=swPlayerAmount({balance:prices.at(-1),currency:'ETB'});
},()=>active,doc,()=>time);
listener.show({persisted:false});listener.wake({type:'focus'});listener.wake(visible);
assert.equal(reads,0);assert.equal(wakes,2);
doc.hidden=true;listener.wake(visible);
assert.equal(header,shown[0]);
doc.hidden=false;listener.wake(visible);
assert.equal(header,shown[4]);listener.show(cached);
assert.equal(reads,1);
time+=1000;listener.show(cached);listener.wake(visible);
assert.equal(reads,2);
doc.hidden=true;listener.wake(visible);listener.show(cached);
assert.equal(reads,2);
doc.hidden=false;listener.wake(visible);
assert.equal(reads,3);
active=false;time+=1500;listener.show(cached);
assert.equal(reads,3);

const [root,src]=process.argv.slice(2);
if(root&&src){
 const original=readFileSync(src,'utf8');
 const result=patchPlayerAmount(original);
 assert.notEqual(result,original);
 assert.equal(patchPlayerAmount(result),result);
 assert(result.includes('/*sw-player-amount-v1*/'));
 assert(result.includes('children:[swPlayerAmount(c)]'));
 assert(result.includes('children:[swPlayerAmount(user)]'));
 assert(result.includes('f?"••••":swPlayerAmount(c,false)'));
 assert(result.includes('swPlayerResume(ne,ht,()=>E&&o?.role==="player",document)'));
 assert(readFileSync(root+'/worker.mjs','utf8').includes('?csa='+playerAmountRevision));
 assert.equal(readFileSync(root+'/player-return.mjs','utf8'),readFileSync(new URL('./player-return.mjs',import.meta.url),'utf8'));
}
console.log('PASS ETB precision, invalid inputs, header/drawer/account, visibility, restore and inactive listeners');
