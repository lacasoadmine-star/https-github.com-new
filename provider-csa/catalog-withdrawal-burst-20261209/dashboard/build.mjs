// Rebuild only the three owned public dashboard assets. All other retained
// assets, including one-use Play and native authentication, stay byte exact.
import {readFile,writeFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
import {assets} from '../../releases/catalog-withdrawal-20261209/assets.mjs';
const baseline=JSON.parse(await readFile(new URL('./assets-baseline.json',import.meta.url),'utf8'));
const owned=new Set(['dashboard-r3.mjs','dashboard-r3.css','dashboard-live.mjs']);
for(const a of baseline)if(!owned.has(a.name)&&createHash('sha256').update(assets[a.name].body).digest('hex')!==a.sha256)throw Error('UNRELATED_ASSET_DRIFT:'+a.name);
for(const name of owned)assets[name]={type:name.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8',body:await readFile(new URL('./'+name,import.meta.url),'utf8')};
await writeFile(new URL('../../releases/catalog-withdrawal-20261209/assets.mjs',import.meta.url),'export const assets='+JSON.stringify(assets)+';\n');
console.log(JSON.stringify({ownedAssets:[...owned],unrelatedAssetsExact:17}));
