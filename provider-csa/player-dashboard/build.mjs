import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {Script} from 'node:vm';

const [source,out]=process.argv.slice(2);
if (!source || !out || source===out) throw Error('Supply separate active module and output directories');
const digests={
  'worker.mjs':'f3913b6e7cc4b2c31072884bb917b3b9388f36807c29e212cc282ac80fd689cb',
  'identity.mjs':'6b35c22e636cd972ed8e5de71ad246953c76b9828f15596ac8b26d3eb87d691d'
};
function baseline(name){
  const s=read(join(source,name),'utf8');
  if(createHash('sha256').update(s).digest('hex')!==digests[name]) throw Error('Baseline changed: '+name);
  return s;
}
const identity=baseline('identity.mjs');
const css=read(new URL('./dashboard.css',import.meta.url),'utf8');
const client=read(new URL('./dashboard.js',import.meta.url),'utf8').replace("'__CSS__'",()=>JSON.stringify(css));
new Script(client);
// Serve the exact payment API via the existing Player binding. The original
// edge adapter and wallet both authenticate the session. Keep all other paths unchanged.
const boundary=read(new URL('../enhancements-20261214/boundary.mjs',import.meta.url),'utf8');
const services=read(new URL('./services.mjs',import.meta.url),'utf8');
const worker=services+'\n'+boundary+'\n'+baseline('worker.mjs')
  .replace('const url = new URL(request.url);',`const url = new URL(request.url);
    if(url.pathname.startsWith('/csa-assets-r3/player-services.mjs'))return url.pathname==='/csa-assets-r3/player-services.mjs'?services(request,env):env.PLAYER.fetch(request);
    if(url.pathname==='/api/self-deposit'){
      if(url.origin!=='https://superwinn.net')return Response.json({error:'ORIGIN_NOT_ALLOWED'},{status:403});
      return enhancedBoundary({fetch:req=>env.PLAYER.fetch(req)}).fetch(request,env,ctx);
    }`)
  .replace('<script defer src="/seo-title.js?v=brand-20261214-r2">','<link rel="preload" as="image" href="/assets/player-v2137/hero.webp"><script defer src="/seo-title.js">')
  .replace('return staticResponse(TITLE_JS, "application/javascript; charset=utf-8", request);',()=>
    '{const response=staticResponse(TITLE_JS+"\\n"+'+JSON.stringify(client)+', "application/javascript; charset=utf-8", request);response.headers.set("cache-control","public, max-age=120, must-revalidate");return response;}');
if(!worker.includes('swDashboard')||worker.includes('src="/seo-title.js?')) throw Error('Missing integration');
mkdirSync(out,{recursive:true});
write(join(out,'worker.mjs'),worker);
write(join(out,'identity.mjs'),identity);
write(join(out,'client.js'),client);
