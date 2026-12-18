// node check-search.mjs EDGE_EXPORT
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {queries} from './search-brand.mjs';
const {default:worker}=await import(pathToFileURL(resolve(process.argv[2],'worker.mjs')));
const origin='https://superwinn.net';
const env={PLAYER:{fetch:()=>new Response('<html><head><title>Old</title><link rel="icon" href="/old.png"><meta name="robots" content="noindex"><link rel="canonical" href="/old"><meta name="description" content="old"><script type="application/ld+json">{"@type":"WebSite"}</script></head><body><main id="root"></main></body></html>',{headers:{'content-type':'text/html'}})}};
const get=(path,method='GET')=>worker.fetch(new Request(origin+path,{method}),env,{});
const home=await (await get('/')).text();
for(const tag of ['<title>', 'name="description"', 'name="robots"', 'rel="canonical"', 'application/ld+json','<h1>','<head>','<body>','property="og:image"','property="og:site_name"'])assert.equal(home.split(tag).length,2,tag);
assert.ok(home.includes('<title>Superwinn | Superwin Betting, Sport &amp; Fast Games Online</title>'));
assert.ok(home.includes('rel="canonical" href="'+origin+'/"'));
assert.ok(home.includes('index, follow, max-image-preview:large, max-snippet:-1'));
const graph=JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1])['@graph'];
const site=graph.find(x=>x['@type']==='WebSite'),org=graph.find(x=>x['@type']==='Organization');
assert.equal(site.publisher['@id'],org['@id']);
assert.equal(site.potentialAction.target,origin+'/?q={search_term_string}');
assert.equal(site.name,'Superwinn');
assert.ok(site.alternateName.includes('Superwin'));
assert.equal(org.logo.url,origin+'/logo-512x512.png');
assert.ok(!home.includes('https://superwin.net/'));
const manifest=await (await get('/site.webmanifest')).json();
assert.equal(manifest.icons.length,4);
for(const n of [48,96,192,512]){
 const path='/logo-'+n+'x'+n+'.png';
 assert.ok(home.includes(origin+path));
 assert.ok(manifest.icons.some(i=>i.src===path));
 const res=await get(path);assert.equal(res.status,200);
 assert.equal(res.headers.get('content-type'),'image/png');
 const png=Buffer.from(await res.arrayBuffer());
 assert.equal(png.readUInt32BE(16),n);assert.equal(png.readUInt32BE(20),n);
 assert.equal((await get(path,'HEAD')).body,null);
}
const js=await (await get('/seo-title.js')).text();
new Function(js);
for(const term of Object.keys(queries))assert.ok(js.includes(JSON.stringify(term)),term);
assert.ok((await (await get('/robots.txt')).text()).includes('Sitemap: '+origin+'/sitemap.xml'));
assert.ok((await (await get('/sitemap.xml')).text()).includes('<loc>'+origin+'/</loc>'));
for(const q of ['?q=Superwin','?view=games','?signed_out=1']){
 const html=await (await get('/'+q)).text();
 assert.ok(html.includes('noindex, follow'));
 assert.ok(!html.includes('<section class="sw-public-guide"'));
}
console.log('PASS: single identity, structured data, manifest, 4 PNG sizes, search terms, public URLs');
