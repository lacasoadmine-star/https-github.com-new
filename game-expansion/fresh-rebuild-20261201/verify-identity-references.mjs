import {readFile,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
const root=fileURLToPath(new URL('./',import.meta.url));
const index=JSON.parse(await readFile(new URL('./identity-references-20261201.json',import.meta.url),'utf8'));
const queue=JSON.parse(await readFile(new URL('./queue.json',import.meta.url),'utf8'));
const assert=(ok,reason)=>{if(!ok)throw Error('FRESH_IDENTITIES: '+reason);};
const digest=body=>createHash('sha256').update(body).digest('hex');
const normalize=value=>value.toLowerCase().replace(/[^a-z0-9]/g,'');
const decode=value=>value.replaceAll('&amp;','&').replaceAll('&#038;','&').replaceAll('&quot;','"');
const providers={'SmartSoft Gaming':'smartsoftgaming.com',Amusnet:'amusnet.com','Pragmatic Play':'pragmaticplay.com',Galaxsys:'galaxsys.co','Gaming Corps':'gamingcorps.com',Onlyplay:'onlyplay.com'};
const files=new Set();let verifiedFiles=0,referenceRows=0,unresolvedRows=0;
async function verifyFile(c,machineId){
 assert(c.retrieval==='network-response'&&c.afterUserFreshReferenceDirective===true&&c.localCacheUsed===false,'fresh network provenance');
 assert(/^2026-12-01T.*Z$/.test(c.capturedAt)&&Date.parse(c.capturedAt)<=Date.now()+300000,'UTC capture timestamp');
 for(const address of [c.url,c.finalUrl]){const u=new URL(address);assert(u.protocol==='https:'&&!u.username&&!u.password,'HTTPS public capture URL');}
 assert(c.responseStatus>=100&&c.responseStatus<=599&&Number.isSafeInteger(c.bytes)&&c.bytes>0&&/^[a-f0-9]{64}$/.test(c.sha256),'status/size/hash');
 assert(c.file.startsWith('evidence/'+(machineId??'discovery')+'/')&&!c.file.includes('..')&&!c.file.includes('\\')&&!files.has(c.file),'unique owned evidence path');files.add(c.file);
 const path=await realpath(resolve(root,c.file));assert(path.startsWith(await realpath(root)+sep),'evidence path escape');
 const body=await readFile(path);assert(body.length===c.bytes&&digest(body)===c.sha256,'fresh response digest '+c.file);verifiedFiles++;return body.toString('utf8');
}
assert(index.schema==='superwin/fresh-official-identity-references/v1'&&index.epoch===queue.freshReferencePolicy.epoch,'schema/epoch');
assert(index.entries.length===31&&index.currentM40Untouched===true&&index.productionFinancialActions===0&&index.demoWagers===0,'scope/no wagers');
assert(JSON.stringify(index.protectedTitles)===JSON.stringify(queue.protectedTitles)&&JSON.stringify(index.pausedNotSelected)===JSON.stringify(queue.pausedNotSelected),'protected/paused policy');
for(const c of index.discoveryCaptures)await verifyFile(c);
for(const [i,row]of index.entries.entries()){
 const entry=queue.entries[i+1];assert(row.machineId===entry.machineId&&row.requestedTitle===entry.requestedTitle&&row.queueGroup===entry.queueGroup&&row.groupOrdinal===entry.groupOrdinal,'queue identity/order');
 assert(row.freshDemoVerified===false&&row.referenceReady===false&&row.ownMachineVerified===false&&row.published===false&&row.providerPrivateRngVerified===false&&row.rulesOrMathAdopted===false,'identity capture cannot imply native machine readiness');
 const captures=new Map();for(const c of row.captures){assert(c.machineId===row.machineId&&c.epoch===index.epoch&&c.source==='fresh-own-official-demo'&&['official-product-page','official-demo'].includes(c.role),'capture owner/role');captures.set(c.id,{capture:c,source:await verifyFile(c,row.machineId)});}
 if(row.status.startsWith('official-title')){
  referenceRows++;const page=[...captures.values()].find(v=>v.capture.role==='official-product-page');assert(page?.capture.responseStatus===200,'exact official product response');
  const host=new URL(page.capture.finalUrl).hostname;assert(providers[row.provider]&&(host===providers[row.provider]||host==='www.'+providers[row.provider]),'official provider domain');
  assert(normalize(row.officialProductName)===normalize(row.requestedTitle)||(row.requestedTitle==='JetX'&&new URL(row.officialDemoUrl).searchParams.get('GameName')==='JetX'),'exact requested title mapping');
  assert(page.source.includes(row.officialProductName)||decode(page.source).includes(row.officialProductName),'product title body');
  for(const {capture:c}of captures.values())if(c.role==='official-demo'){
   assert(c.discoveredFromCaptureId===page.capture.id&&c.url===row.officialDemoUrl,'own page to demo chain');
   const tags=[...page.source.matchAll(/<(?:a|iframe)\b[^>]+>/g)].map(v=>v[0]);
   const ownTags=row.provider==='SmartSoft Gaming'?tags.filter(tag=>tag.includes('is-secondary-red')):tags;
   const links=ownTags.flatMap(tag=>[...tag.matchAll(/\b(?:href|src|data-src)=["']([^"']+)["']/g)].map(v=>new URL(decode(v[1]),page.capture.finalUrl).href));
   assert(links.includes(c.url),'exact own primary demo link');
  }
 }else{
  unresolvedRows++;assert(row.captures.length===0&&!row.provider&&!row.officialProductName&&!row.officialDemoUrl,'unresolved identity cannot carry accepted reference');
  if(row.candidate){assert(row.candidate.acceptedForRequestedTitle===false,'candidate not approved');for(const c of row.candidate.captures)await verifyFile(c,row.machineId);}
 }
}
assert(index.proposedQueueReferenceUpdates.length===referenceRows,'partial queue update count');
for(const patch of index.proposedQueueReferenceUpdates){const row=index.entries.find(r=>r.machineId===patch.machineId);assert(row&&JSON.stringify(patch.freshReferences.captures)===JSON.stringify(row.captures)&&patch.freshReferences.freshDemoVerified===false&&patch.freshReferences.referenceReady===false,'queue patch remains partial reference only');}
console.log(JSON.stringify({entries:31,officialIdentityRows:referenceRows,unresolvedRows,verifiedFreshResponseFiles:verifiedFiles,proposedPartialQueueUpdates:index.proposedQueueReferenceUpdates.length,freshVerified:0,published:0,productionFinancialActions:0,demoWagers:0}));
