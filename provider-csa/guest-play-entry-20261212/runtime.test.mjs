import assert from 'node:assert/strict';
import test from 'node:test';
if(!process.env.MINIFLARE_MODULE)throw Error('Pass the isolated Miniflare module using MINIFLARE_MODULE');
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE);
const {build}=await import(process.env.CSA_ESBUILD_MODULE||new URL('../server/node_modules/esbuild/lib/main.js',import.meta.url).href);

test('actual workerd preserves the original POST body and authorization while patching only the deep-game presentation',async()=>{
 const bundled=await build({entryPoints:[new URL('./runtime.fixture.mjs',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'browser'});
 const options={workers:[{name:'guest-entry-fixture',modules:true,script:bundled.outputFiles[0].text,
  compatibilityDate:'2026-12-01',compatibilityFlags:['global_fetch_strictly_public','fetch_redirect_error']}]};
 const mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
 try{
  const html=await mf.dispatchFetch('https://superwinn.net/games/csa_58069');
  assert.equal(html.status,200);assert((await html.text()).includes('guest-login-20261212-r1'));
  const script=await mf.dispatchFetch('https://superwinn.net/csa-assets-r3/catalogue-directory.mjs?v=guest-login-20261212-r1');
  assert.equal(script.status,200);assert.equal(script.headers.get('etag'),null);assert((await script.text()).includes('rememberEntryPlay(form);'));
  const post=await mf.dispatchFetch('https://superwinn.net/games/csa_58069',{method:'POST',body:'mode=real'});
  assert.equal(post.status,401);assert.deepEqual(await post.json(),{error:'ORIGINAL_AUTHORIZATION',body:'mode=real'});
  assert.equal(await(await mf.dispatchFetch('https://superwinn.net/')).text(),'original result');
 }finally{await mf.dispose();}
});
