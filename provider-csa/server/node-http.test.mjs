import test from'node:test';import assert from'node:assert/strict';import{createHmac}from'node:crypto';import{createWalletHttpServer}from'./node-http.mjs';
test('HTTP transport preserves exact signed callback bytes and cookie/origin without financial logic',async()=>{
 const raw=' {"type":"balance",\n "player_id":"fixture-player","currency":"ETB"} ',signature=createHmac('sha256','fixture-secret').update(raw).digest('hex');let seen;
 const server=createWalletHttpServer({async fetch(request){seen={path:new URL(request.url).pathname,body:await request.text(),signature:request.headers.get('x-csa-signature'),cookie:request.headers.get('cookie'),origin:request.headers.get('origin')};return Response.json({status:'ERROR'},{headers:{'cache-control':'no-store'}});}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','x-csa-signature':signature,cookie:'fixture-cookie',origin:'https://player.example'},body:raw});assert.equal(response.status,200);assert.deepEqual(await response.json(),{status:'ERROR'});assert.deepEqual(seen,{path:'/api/csa/wallet',body:raw,signature,cookie:'fixture-cookie',origin:'https://player.example'});}finally{await new Promise(resolve=>server.close(resolve));}
});
