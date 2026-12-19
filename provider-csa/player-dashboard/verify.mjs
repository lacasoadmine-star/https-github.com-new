import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {Script} from 'node:vm';
const [before,after]=process.argv.slice(2);
const files=[before,after].map(path=>resolve(path,'worker.mjs'));
const [original,worker]=await Promise.all(files.map(async file=>(await import(file)).default));
const url='https://superwinn.net';
const upstream='<html><head><title>Old</title><script src="/native.mjs"></script></head><body data-portal-view="games"><div id="root"></div></body></html>';
const env={PLAYER:{async fetch(req){return new Response(upstream,{headers:{'content-type':'text/html','content-security-policy':"script-src 'self'",'cache-control':'private, no-store'}});}}};
async function get(target,path,method='GET'){return target.fetch(new Request(url+path,{method}),env);}
for(const path of ['/','/robots.txt','/sitemap.xml','/favicon.png','/favicon.ico','/apple-touch-icon.png','/site.webmanifest','/?view=history','/other']){
  const [a,b]=await Promise.all([original,worker].map(target=>get(target,path)));
  assert.equal(a.status,b.status);
  assert.deepEqual([...a.headers],[...b.headers]);
  assert.equal((await a.text()).replace('<script defer src="/seo-title.js?v=brand-20261214-r2">','<link rel="preload" as="image" href="/assets/player-v2137/hero.webp"><script defer src="/seo-title.js">'),await b.text());
}
const code=await get(worker,'/seo-title.js');
assert.equal(code.status,200);
const client=await code.text();
new Script(client);
assert.ok(client.startsWith(await (await get(original,'/seo-title.js')).text()));
assert.ok(client.endsWith(readFileSync(resolve(after,'client.js'),'utf8')));
assert.equal((await get(worker,'/seo-title.js','HEAD')).body,null);
assert.equal(await (await get(worker,'/','POST')).text(),upstream);
console.log('Verified original HTML, identity, static routes, headers, non-GET handling and client syntax.');
