import assert from 'node:assert/strict';
import test from 'node:test';
import {withGuestEntryPlay,oldAsset,newAsset,entryPlayScript,originalDirectoryScript} from './wrapper.mjs';

test('only the real deep-game form receives a fresh script URL; its action and hidden amount-free mode remain intact',async()=>{
 const html='<html><head><script type="module" src="'+oldAsset+'"></script></head><body><form class="play" action="/games/csa_58069" method="post"><input type="hidden" name="mode" value="real"><button>Play · ETB</button></form></body></html>';
 const response=await withGuestEntryPlay({fetch:()=>new Response(html,{headers:{'content-type':'text/html','content-length':'999','etag':'old'}})})
  .fetch(new Request('https://superwinn.net/games/csa_58069'));
 assert.equal(await response.text(),html.replace(oldAsset,newAsset));
 assert.equal(response.headers.get('content-length'),null);assert.equal(response.headers.get('etag'),null);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
});

test('the exact existing script gains intent persistence before the original duplicate-submission guard',async()=>{
 const app=withGuestEntryPlay({fetch:()=>new Response(originalDirectoryScript,{headers:{'content-type':'application/javascript'}})});
 const response=await app.fetch(new Request('https://superwinn.net'+newAsset));
 assert.equal(await response.text(),entryPlayScript);
 assert(entryPlayScript.indexOf('rememberEntryPlay(form);')<entryPlayScript.indexOf('button.disabled=true;'));
 assert.doesNotMatch(entryPlayScript,/fetch\(|\.submit\(|requestSubmit|play-intent|wallet|input\[type.?password/);
});

test('API, POST, HEAD, authenticated game shells and unknown future scripts retain original results and request bodies',async()=>{
 for(const [path,method,type,body]of [
  ['/api/csa/wallet','POST','application/json','{"status":"ERROR"}'],
  ['/games/csa_58069','POST','text/html','existing redirect'],
  ['/games/csa_58069','HEAD','text/html',''],
  ['/games/csa_58069','GET','text/html','existing authenticated provider iframe'],
  ['/csa-assets-r3/catalogue-directory.mjs','GET','application/javascript','future script'],
 ]){
  const request=new Request('https://superwinn.net'+path,{method,...(method==='POST'?{body:'exact original body'}:{})});
  let observed;const original=new Response(body,{headers:{'content-type':type}});
  const response=await withGuestEntryPlay({fetch:(r,e,c)=>{observed=[r,e,c];return original;}}).fetch(request,'env','ctx');
  assert.deepEqual(observed,[request,'env','ctx']);assert.equal(await response.text(),body);
  if(method==='POST')assert.equal(await request.text(),'exact original body');
 }
});
