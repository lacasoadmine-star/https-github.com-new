// Prepare exact public GET/HEAD checks from the already built releases.
// This script performs no network or wallet operation.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const [dedicatedDirectory,pairDirectory,output]=process.argv.slice(2);
if(!dedicatedDirectory||!pairDirectory||!output)throw Error('Usage: node prepare-live-audit.mjs DEDICATED PAIR OUTPUT');
const sha=value=>createHash('sha256').update(value).digest('hex');
const origin='https://superwin-player.apdiy61.workers.dev';
const assets=new Map(),launches=[];
const addAsset=(pathname,asset,release=null)=>{
 if(!pathname.startsWith('/')||pathname.startsWith('//')||!Number.isSafeInteger(asset.size)||!/^[a-f0-9]{64}$/.test(asset.sha256))throw Error('INVALID_PUBLIC_PIN');
 const pin={path:pathname,size:asset.size,sha256:asset.sha256,type:asset.type,release};
 const previous=assets.get(pathname);
 if(previous&&(previous.size!==pin.size||previous.sha256!==pin.sha256))throw Error('CONFLICTING_PUBLIC_PIN:'+pathname);
 assets.set(pathname,pin);
};
for(const name of ['shared','habesha','deluxe']){
 const manifest=JSON.parse(await readFile(path.join(dedicatedDirectory,name+'-manifest.json')));
 for(const [filename,asset]of Object.entries(manifest.assets))addAsset('/'+manifest.release+'/'+filename,asset,manifest.release);
 if(name!=='shared'){
  const html=await readFile(path.join(dedicatedDirectory,name,'index.html'));
  launches.push({gameId:manifest.gameId,path:'/games/'+manifest.gameId,release:manifest.release,size:html.length,sha256:sha(html)});
 }
}
for(const name of ['mh10','safari']){
 const manifest=JSON.parse(await readFile(path.join(pairDirectory,name+'-manifest.json')));
 for(const [filename,asset]of Object.entries(manifest.assets))addAsset('/'+manifest.release+'/'+filename,asset,manifest.release);
 for(const [pathname,asset]of Object.entries(manifest.externalDependencies))addAsset(pathname,asset);
 const html=Buffer.from(manifest.htmlTemplate);
 launches.push({gameId:manifest.gameId,path:manifest.route,release:manifest.release,size:html.length,sha256:sha(html)});
}
const plan={schema:'zplay/public-release-audit/v1',origin,launches,assets:[...assets.values()],productionTransactions:0};
await writeFile(output,JSON.stringify(plan));
console.log(JSON.stringify({output,launches:launches.length,assets:assets.size,assetBytes:plan.assets.reduce((sum,x)=>sum+x.size,0),productionTransactions:0}));
