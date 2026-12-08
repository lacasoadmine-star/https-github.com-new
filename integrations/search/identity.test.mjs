import test from 'node:test';
import assert from 'node:assert/strict';
import seo from './seo-edge.mjs';
import entrance from './entrance-edge.mjs';
import {normalizeIdentityHead} from './identity.mjs';
const {JSDOM}=await import(process.env.AGENT_JSDOM||'jsdom');
const website={'@context':'https://schema.org','@type':'WebSite',name:'Old Name',url:'https://nextwin.superwinn.net/'};
const html='<!doctype html><html><head><title>Old Name</title><meta name="description" content="old"><meta property="og:site_name" content="old"><link rel="canonical" href="https://nextwin.superwinn.net/"><link rel=canonical href="https://superwinn.net/"><meta name="theme-color" content="#071321"><link rel="manifest" href="/site.webmanifest"><script type="application/ld+json">'+JSON.stringify(website)+'</script><script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':[website,{'@type':'Organization',name:'Keep This Organization'}]})+'</script><script nonce="keep">window.sample="<meta name=description>";</script></head><body><main id="root">Existing games and login</main></body></html>';
const source=()=>new Response(html,{headers:{'content-type':'text/html','content-security-policy':"default-src 'self'",'set-cookie':'existing=1; Secure; HttpOnly','etag':'old'}});
function inspect(html){return new JSDOM(html).window.document;}
function websites(doc){return [...doc.querySelectorAll('script[type="application/ld+json"]')].flatMap(node=>{const v=JSON.parse(node.textContent);return v['@graph']||[v];}).filter(node=>node['@type']==='WebSite');}
test('public entrance emits one identity and retains unrelated structured data, scripts and the original body',async()=>{
 const request=new Request('https://superwinn.net/'),out=await seo.fetch(request,{PLAYER:{fetch:async()=>source()}}),text=await out.text(),doc=inspect(text);
 assert.equal(doc.querySelectorAll('link[rel=canonical]').length,1);assert.equal(doc.querySelector('link[rel=canonical]').href,'https://superwinn.net/');
 assert.equal(doc.querySelectorAll('meta[property="og:site_name"]').length,1);assert.equal(doc.querySelector('meta[property="og:site_name"]').content,'Superwin');
 assert.equal(doc.querySelectorAll('meta[name=theme-color]').length,1);assert.equal(doc.querySelectorAll('link[rel=manifest]').length,1);
 assert.deepEqual(websites(doc),[{'@context':'https://schema.org','@type':'WebSite',name:'Superwin',url:'https://superwinn.net/'}]);
 assert.ok(text.includes('Keep This Organization'));assert.ok(text.includes('window.sample="<meta name=description>";'));
 assert.equal(text.slice(text.indexOf('<body>')),html.slice(html.indexOf('<body>')));
 assert.equal(out.headers.get('set-cookie'),'existing=1; Secure; HttpOnly');assert.equal(out.headers.get('content-security-policy'),"default-src 'self'");assert.equal(out.headers.get('etag'),null);
 const again=await (await seo.fetch(request,{PLAYER:{fetch:async()=>new Response(text,{headers:{'content-type':'text/html'}})}})).text();
 assert.equal(again,text);
});
test('public aliases keep sessions on their original host, while staff pages are noindex and have no public WebSite schema',async()=>{
 for(const host of ['play.superwinn.net','nextwin.superwinn.net','www.superwinn.net','agent.superwinn.net','agentsystem.superwinn.net']){
  const request=new Request('https://'+host+'/?view=games',{headers:{cookie:'existing=1'}}),service={fetch:async passed=>{assert.equal(passed,request);return source();}};
  const response=await entrance.fetch(request,{PLAYER:service,AGENT:service}),doc=inspect(await response.text()),staff=host.startsWith('agent');
  assert.equal(doc.querySelectorAll('link[rel=canonical]').length,1);
  assert.equal(doc.querySelector('link[rel=canonical]').href,staff?'https://agentsystem.superwinn.net/':'https://superwinn.net/');
  assert.equal(websites(doc).length,staff?0:1);assert.equal(response.headers.get('x-robots-tag'),staff?'noindex, nofollow':null);
  assert.equal(doc.querySelector('meta[name=robots]')?.content,staff?'noindex, nofollow':undefined);
 }
});
test('API, financial, game and denied responses pass through without metadata rewrites',async()=>{
 for(const path of ['/api/login','/api/transfer','/api/agent-withdrawal-settle','/games/csa_58051']){
  const request=new Request('https://agentsystem.superwinn.net'+path,{method:'POST',body:'unchanged'}),response=new Response('unchanged',{status:403});
  assert.equal(await entrance.fetch(request,{AGENT:{fetch:async input=>{assert.equal(input,request);return response;}}}),response);
 }
 const response=new Response('Unavailable',{status:503});assert.equal(await seo.fetch(new Request('https://superwinn.net/'),{PLAYER:{fetch:async()=>response}}),response);
 assert.equal(normalizeIdentityHead('<body>no head</body>',{title:'Superwin',extra:''}),'<body>no head</body>');
});
