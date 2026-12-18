import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readWinnerList} from './winner-read.mjs';

test('one transient failure only repeats the selected public winner GET',async()=>{
 for(const initial of [502,503,504,'network',401,403,429,200,'backoff','abort']){
  const requests=[],controller=new AbortController();
  const read=runInNewContext('('+readWinnerList.toString()+')',{
   setTimeout:fn=>fn(),
   fetch:async(url,init)=>{
    requests.push([url,init.method,init.credentials]);
    if(requests.length>1)return new Response(null,{status:502});
    if(initial==='network')throw new TypeError('network');
    if(initial==='abort'){controller.abort();throw new TypeError('cancelled');}
    if(initial==='backoff')return new Response(null,{status:503,headers:{'retry-after':'5'}});
    return new Response(null,{status:initial});
   },
  });
  const result=read('month','recent',controller.signal);
  const retries=[502,503,504,'network'].includes(initial);
  if(initial==='abort')await assert.rejects(result);
  else assert.equal((await result).status,retries?502:initial==='backoff'?503:initial);
  assert.deepEqual(requests,Array(retries?2:1).fill(['/api/csa/winners?period=month&order=recent','GET','omit']));
 }
});
