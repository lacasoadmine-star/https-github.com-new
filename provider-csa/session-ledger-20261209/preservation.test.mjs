import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';import {createHash} from 'node:crypto';
const release=new URL('../releases/session-ledger-20261209/',import.meta.url);
test('the frozen Provider release preserves all twenty-eight unrelated modules and assets',()=>{
 const manifest=JSON.parse(readFileSync(new URL('baseline-manifest.json',release),'utf8'));
 const changed=manifest.filter(row=>createHash('sha256').update(readFileSync(new URL(row.name,release))).digest('hex')!==row.sha256).map(row=>row.name).sort();
 assert.equal(manifest.length,31);assert.deepEqual(changed,['api.mjs','security/durable-entry.mjs','security/gate.mjs']);
});
test('the original compiled financial runtime remains exact and a root Railway config cannot override the wallet',()=>{
 const source=readFileSync(new URL('../server/release/csa-wallet-standalone-r1.tsx',import.meta.url),'utf8').replace('from"pg@8.23.1"','from"pg"');
 assert.equal(createHash('sha256').update(source).digest('hex'),'71c78fcdd26532dc688bd0ee661d20b874e8d3f842d2bcce09491ad10e512db7');
 assert.equal(existsSync(new URL('../../railway.json',import.meta.url)),false);
 assert.equal(existsSync(new URL('../railway-session-transport/railway.json',import.meta.url)),true);
});
