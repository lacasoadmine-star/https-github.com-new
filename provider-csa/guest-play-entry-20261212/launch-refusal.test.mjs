import test from 'node:test';
import assert from 'node:assert/strict';
import {withRefusalMessage} from '../restore-games-20261215/launch-refusal.mjs';

test('only explicit CSA refusals can carry the optional message',async()=>{
 const api=`export function permitted(response,data,observe=true){
 const code=data.error;
 return observe&&response.status===502&&code==='LAUNCH_FAILED'&&
 Object.keys(data).length===1&&!response.headers.has('retry-after');
 }`;
 const source=withRefusalMessage({'api.mjs':api})['api.mjs'];
 const {permitted}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const negative={error:'LAUNCH_FAILED'},normal={...negative,message:'Temporary failure'};
 const response=new Response(null,{status:502});
 for(const item of [negative,normal])assert.equal(permitted(response,item),true);
 for(const item of [{...normal,session_id:'ambiguous'},{...negative,launch_url:null},{...negative,message:{error:'unknown'}},{error:'PROVIDER_GATEWAY_UNAVAILABLE'}])
   assert.equal(permitted(response,item),false);
 assert.equal(permitted(response,normal,false),false);
 assert.equal(permitted(new Response(null,{status:503}),normal),false);
 response.headers.set('retry-after','5');
 assert.equal(permitted(response,normal),false);
});
