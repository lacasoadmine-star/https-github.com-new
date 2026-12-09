import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {createHash} from 'node:crypto';
const root=new URL('../releases/catalog-withdrawal-20261209/',import.meta.url);
test('the new provider release changes only presentation/catalogue and scoped quota modules from Provider130',()=>{
 const manifest=JSON.parse(readFileSync(new URL('baseline-manifest.json',root),'utf8'));assert.equal(manifest.length,31);
 const changed=manifest.filter(m=>createHash('sha256').update(readFileSync(new URL(m.name,root))).digest('hex')!==m.sha256).map(m=>m.name).sort();assert.deepEqual(changed,['api.mjs','assets.mjs','catalogue.mjs','dashboard-patch.mjs','player-activity-ui.mjs','security/gate.mjs','wallet-backend.mjs','withdrawal-code/durable-bridge.mjs','worker.mjs']);
 const names=new Set(manifest.map(m=>m.name));const extra=readdirSync(root,{recursive:true}).filter(name=>name.endsWith('.mjs')&&!names.has(name)).sort();assert.deepEqual(extra,['catalogue-snapshot.mjs','readability.mjs']);
});

test('all seventeen unrelated public assets retain the original one-use Play and session code exactly',async()=>{
 const {assets}=await import('../releases/catalog-withdrawal-20261209/assets.mjs');
 const manifest=JSON.parse(readFileSync(new URL('./dashboard/assets-baseline.json',import.meta.url),'utf8'));
 assert.equal(manifest.length,19);assert.equal(Object.keys(assets).length,20);
 for(const a of manifest)if(!['dashboard-r3.mjs','dashboard-r3.css'].includes(a.name)){
  assert.equal(assets[a.name].type,a.type);assert.equal(createHash('sha256').update(assets[a.name].body).digest('hex'),a.sha256,a.name);
 }
 for(const n of ['dashboard-r3.mjs','dashboard-r3.css','dashboard-live.mjs'])assert.equal(assets[n].body,readFileSync(new URL('./dashboard/'+n,import.meta.url),'utf8'));
});
