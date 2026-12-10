import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const own=path.dirname(fileURLToPath(import.meta.url));
const target=path.resolve(process.argv[2]||path.join(own,'runtime'));
const hash=text=>createHash('sha256').update(text).digest('hex');
const prefix='export const assets=';
const assetPath=path.join(target,'assets.mjs');
const text=await fs.readFile(assetPath,'utf8');
if(!text.startsWith(prefix))throw Error('Unexpected assets module format');
const assets=JSON.parse(text.slice(prefix.length).trim().replace(/;$/,''));
const beforeAssets=structuredClone(assets),beforeFiles=new Map();
async function files(dir){
 const output=[];
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
  const name=path.join(dir,entry.name);
  if(entry.isDirectory())output.push(...await files(name));else if(entry.isFile()&&name.endsWith('.mjs'))output.push(name);
 }
 return output;
}
const moduleFiles=await files(target);
for(const file of moduleFiles)beforeFiles.set(file,await fs.readFile(file,'utf8'));
const sources=[
 ['preferences.mjs','9ac021627818343ffaca3ae74c45149c09f5a1899cf9c1b467ac76db6a6e2c87'],
 ['play-session-v3.mjs','92fde0e738879d361eee9a0a349a4e1ad6eb68003532bfc144b0420d16ec6123'],
];
for(const[name,expected]of sources){
 const replacement=await fs.readFile(path.join(own,name),'utf8');
 if(!assets[name]||![expected,hash(replacement)].includes(hash(assets[name].body)))throw Error('Source changed; review before replacing '+name);
 assets[name].body=replacement;
}

const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function versions(){return Object.fromEntries(Object.entries(assets).filter(([name,asset])=>asset.body!==beforeAssets[name].body).map(([name,asset])=>[name,hash(asset.body).slice(0,16)]));}
function updateReferences(source,map){
 let updated=source;
 for(const[name,version]of Object.entries(map)){
  const pattern=new RegExp('(/csa-assets-r[23]/'+escape(name)+')\\?v=[A-Za-z0-9_-]+','g');
  updated=updated.replace(pattern,'$1?v='+version);
 }
 return updated;
}
// Changed imports also change their importing asset's hash. Continue through
// the acyclic asset graph so a cached parent cannot import the obsolete child.
let stable=false;
for(let pass=0;pass<20;pass++){
 const map=versions();let changed=false;
 for(const asset of Object.values(assets)){
  const updated=updateReferences(asset.body,map);
  if(updated!==asset.body){asset.body=updated;changed=true;}
 }
 if(!changed){stable=true;break;}
}
if(!stable)throw Error('Asset version graph did not converge');
const map=versions();
await fs.writeFile(assetPath,prefix+JSON.stringify(assets)+';\n');
for(const file of moduleFiles){
 if(file===assetPath)continue;
 const old=beforeFiles.get(file),updated=updateReferences(old,map);
 if(updated!==old)await fs.writeFile(file,updated);
}
const changed=[];
for(const file of moduleFiles){
 const after=await fs.readFile(file,'utf8'),before=beforeFiles.get(file);
 if(after!==before)changed.push({module:path.relative(target,file),before:hash(before),after:hash(after)});
}
const report={target,modules:moduleFiles.length,changed,assetVersions:map};
await fs.writeFile(path.join(own,'integration-manifest.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
