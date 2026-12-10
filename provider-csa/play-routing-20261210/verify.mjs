import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';

const root=path.dirname(fileURLToPath(import.meta.url));
const runtime=path.join(root,'worker');
const digest=value=>createHash('sha256').update(value).digest('hex');
const manifest=JSON.parse(await fs.readFile(path.join(root,'manifest.json'),'utf8'));
const baseline=JSON.parse(await fs.readFile(path.join(root,'baseline-manifest.json'),'utf8'));
const allowed=new Set(['assets.mjs','dashboard-patch.mjs','play-shell.mjs','readability.mjs','worker.mjs']);
async function walk(dir){
 const out=[];
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
  const p=path.join(dir,entry.name);
  if(entry.isDirectory())out.push(...await walk(p));
  else if(entry.isFile()&&p.endsWith('.mjs')&&!p.endsWith('.test.mjs'))out.push(p);
 }
 return out.sort();
}
const files=await walk(runtime);
assert.equal(files.length,39);
assert.equal(manifest.main_module,'stability-entry.mjs');
assert.equal(manifest.base_commit,'eba94de3cdd57527eabd8f0b731b56448fe3a6d6');
const source=new Map();
for(const file of files){
 const name=path.relative(runtime,file).split(path.sep).join('/');
 const body=await fs.readFile(file,'utf8');source.set(name,body);
 assert.equal(digest(body),manifest.modules[name],name+' manifest');
 if(baseline.modules[name]&&!allowed.has(name))assert.equal(digest(body),baseline.modules[name],name+' retained baseline');
 const syntax=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
 assert.equal(syntax.status,0,name+' syntax: '+syntax.stderr);
}
assert.deepEqual(Object.keys(manifest.modules).sort(),[...source.keys()].sort());
assert.deepEqual([...source.keys()].filter(x=>!baseline.modules[x]).sort(),['provider-session-contract.mjs','wallet-trace.mjs']);
const assets=JSON.parse(source.get('assets.mjs').slice('export const assets='.length).trim().replace(/;$/,''));
for(const[name,version]of Object.entries(manifest.assetVersions)){
 assert.equal(digest(assets[name].body).slice(0,16),version,name+' asset version');
}
for(const name of ['preferences.mjs','play-session-v3.mjs']){
 assert.equal(assets[name].body,await fs.readFile(path.join(root,'client',name),'utf8'),name+' reviewed client source');
}
for(const[name,body]of [...source.entries(),...Object.entries(assets).map(([name,asset])=>['asset:'+name,asset.body])]){
 for(const match of body.matchAll(/\/csa-assets-r[23]\/([A-Za-z0-9_.-]+)\?v=([A-Za-z0-9_-]+)/g)){
  const version=manifest.assetVersions[match[1]];
  if(version)assert.equal(match[2],version,name+' cache reference to '+match[1]);
 }
}
const changed=Object.keys(baseline.modules).filter(name=>digest(source.get(name))!==baseline.modules[name]);
assert.deepEqual(changed.sort(),[...allowed].sort());
console.log(JSON.stringify({base:manifest.base_commit,modules:files.length,retainedOriginalModules:37-changed.length,changedOriginalModules:changed,newModules:2,checkedAssetVersions:Object.keys(manifest.assetVersions).length}));
