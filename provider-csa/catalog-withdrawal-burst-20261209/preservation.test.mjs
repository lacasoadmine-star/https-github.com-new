import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {createHash} from 'node:crypto';
const root=new URL('../releases/catalog-withdrawal-20261209/',import.meta.url);
test('the new provider release changes only presentation/catalogue and scoped quota modules from Provider130',()=>{
 const manifest=JSON.parse(readFileSync(new URL('baseline-manifest.json',root),'utf8'));assert.equal(manifest.length,31);
 const changed=manifest.filter(m=>createHash('sha256').update(readFileSync(new URL(m.name,root))).digest('hex')!==m.sha256).map(m=>m.name).sort();assert.deepEqual(changed,['api.mjs','security/gate.mjs','withdrawal-code/durable-bridge.mjs','worker.mjs']);
 const names=new Set(manifest.map(m=>m.name));const extra=readdirSync(root,{recursive:true}).filter(name=>name.endsWith('.mjs')&&!names.has(name)).sort();assert.deepEqual(extra,['catalogue-snapshot.mjs','readability.mjs']);
});
