import {readFile,realpath} from 'node:fs/promises';
import {resolve,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const root=fileURLToPath(new URL('./',import.meta.url));
const primary=['MultiHot40','MultiHot100','MultiHotWildWays','MultiHot5Wild','MultiHot5SuperWilds','MultiHotDeluxe','BurningIce','BurningIce10','BurningIce40','SafariSimba','Moonstone','MagicGarden','BookOfMagic','DarkHorus','Samurai','VegasNights','Assassins','TowerX','TowerRush','EgyptianLegends','OlympianLegends','CoinMiner','Balloon','FootballX'];
const extras=['JetX','CricketCrash','Cappadocia','SpinX','CaribbeanHoldem','Baccarat','EuropeanRoulette','Blackjack'];
const protectedTitles=['HabeshaFortune5','MultiHot5','FoxyHot20'];
const requiredRoles=['official-product-page','official-demo','artwork','audio','animation','controls','rules'];
const epoch='fresh-rebuild-20261201-v1';
const fail=message=>{throw Error('FRESH_QUEUE: '+message);};
const requireThat=(condition,message)=>{if(!condition)fail(message);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const https=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function validateQueue(queue,{evidenceRoot=root}={}){
 requireThat(queue?.schema==='superwin/fresh-title-isolated-batch-queue/v1','schema');
 requireThat(same(queue.primaryNames,primary)&&same(queue.earlierExtraNames,extras),'exact primary/extras membership or order');
 requireThat(same(queue.protectedTitles,protectedTitles)&&same(queue.pausedNotSelected,['PlinkoX']),'protected or paused titles');
 requireThat(queue.currentFirstTitle==='MultiHot40','current first title');
 requireThat(queue.earlier19Names?.length===19&&new Set(queue.earlier19Names).size===19,'earlier19 exact distinct count');
 requireThat(same(queue.earlier19Names.filter(name=>!primary.includes(name)),extras),'earlier extras provenance');
 const expectedCounts={retainedOriginalList:25,protectedExcludedFromOriginal:1,primaryIncludingM40:24,primaryAfterM40:23,earlierList:19,earlierOverlapsPrimary:11,earlierDistinctExtras:8,distinctRegisteredIncludingM40:32,distinctRegisteredAfterM40:31};
 requireThat(Object.keys(queue.counts||{}).length===Object.keys(expectedCounts).length&&Object.entries(expectedCounts).every(([key,value])=>queue.counts[key]===value),'separate queue counts');
 const policy=queue.freshReferencePolicy;
 requireThat(policy?.epoch===epoch&&policy.notBeforeDate==='2026-12-01'&&policy.requiresCaptureAfterUserFreshReferenceDirective===true,'fresh reference epoch');
 for(const key of ['historicalArtworkAllowed','historicalAudioAllowed','historicalRulesOrMathAllowed','historicalCacheReuseAllowed'])requireThat(policy[key]===false,'historical reference permission '+key);
 requireThat(same(policy.requiredRoles,requiredRoles),'required own-demo evidence roles');
 requireThat(Array.isArray(queue.entries)&&queue.entries.length===32,'32 distinct registered titles');
 const names=new Set(),ids=new Set();let freshVerified=0,eligible=0;
 for(let index=0;index<queue.entries.length;index++){
  const entry=queue.entries[index],current=entry.requestedTitle==='MultiHot40',group=index<24?'primary':'earlier-extra',ordinal=index<24?index+1:index-23;
  const entryKeys=['requestedTitle','queueGroup','groupOrdinal','machineId','reservedRoute','reservationIsNotLiveAdmission','providerSeed','unverifiedUrlSeeds','titleResolution','freshReferences','implementation','publication','eligibleToPublish'];
  requireThat(Object.keys(entry).every(key=>entryKeys.includes(key)),'unexpected entry/reference field; historical assets cannot be attached outside fresh captures');
  requireThat(entry.requestedTitle===[...primary,...extras][index]&&entry.queueGroup===group&&entry.groupOrdinal===ordinal,'entry title/order/group');
  requireThat(!names.has(entry.requestedTitle)&&!protectedTitles.includes(entry.requestedTitle)&&entry.requestedTitle!=='PlinkoX','duplicate/protected/paused title');names.add(entry.requestedTitle);
  requireThat(typeof entry.machineId==='string'&&!ids.has(entry.machineId),'unique machine identity');ids.add(entry.machineId);
  requireThat(current?entry.machineId==='ssg72_multi_hot_40_v1':/^fresh_20261201_[a-z0-9_]+_v1$/.test(entry.machineId),'new independent identity');
  requireThat(entry.reservedRoute==='/games/'+entry.machineId&&entry.reservationIsNotLiveAdmission===true,'reserved route is not live admission');
  requireThat(entry.providerSeed?.verificationStatus==='unverified'&&Array.isArray(entry.unverifiedUrlSeeds),'unverified discovery seeds');
  for(const seed of entry.unverifiedUrlSeeds)requireThat(https(seed.url)&&seed.verificationStatus==='unverified'&&seed.isReferenceEvidence===false,'seed presented as reference proof');
  const fresh=entry.freshReferences;
  requireThat(fresh?.epoch===epoch&&Array.isArray(fresh.captures),'per-title fresh evidence');
  const captures=new Map();
  for(const capture of fresh.captures){
   requireThat(typeof capture.id==='string'&&capture.id&&!captures.has(capture.id),'unique capture id');captures.set(capture.id,capture);
   requireThat(capture.machineId===entry.machineId&&capture.epoch===epoch,'capture belongs to own machine/epoch');
   requireThat(capture.source==='fresh-own-official-demo'&&capture.retrieval==='network-response'&&capture.afterUserFreshReferenceDirective===true&&capture.historicalOrCached!==true,'historical/cached reference');
   requireThat(requiredRoles.includes(capture.role)&&https(capture.url)&&https(capture.finalUrl),'capture URL/role');
   requireThat(typeof capture.capturedAt==='string'&&/^\d{4}-\d{2}-\d{2}T.*Z$/.test(capture.capturedAt)&&Number.isFinite(Date.parse(capture.capturedAt))&&capture.capturedAt.slice(0,10)>=policy.notBeforeDate&&Date.parse(capture.capturedAt)<=Date.now()+300000,'fresh UTC capture timestamp');
   requireThat(Number.isInteger(capture.responseStatus)&&capture.responseStatus>=100&&capture.responseStatus<=599&&Number.isSafeInteger(capture.bytes)&&capture.bytes>0&&/^[a-f0-9]{64}$/.test(capture.sha256),'HTTP/byte/hash provenance');
   const prefix='evidence/'+entry.machineId+'/';
   requireThat(typeof capture.file==='string'&&capture.file.startsWith(prefix)&&!capture.file.includes('\\')&&!capture.file.split('/').includes('..'),'fresh evidence file path');
   const directory=await realpath(evidenceRoot),file=await realpath(resolve(evidenceRoot,capture.file));
   requireThat(file.startsWith(directory+sep)&&!relative(directory,file).startsWith('..'),'evidence file escapes fresh directory');
   const bytes=await readFile(file);requireThat(bytes.length===capture.bytes&&hash(bytes)===capture.sha256,'actual fresh response bytes/hash');
  }
  if(fresh.freshDemoVerified||fresh.referenceReady||entry.eligibleToPublish||entry.publication?.published===true){
   for(const role of requiredRoles)requireThat([...captures.values()].some(c=>c.role===role&&c.responseStatus===200),'fresh proof missing '+entry.requestedTitle+'/'+role);
   requireThat(entry.titleResolution?.status==='verified-own-title'&&typeof entry.titleResolution.officialProductName==='string'&&entry.titleResolution.officialProductName,'own official title not resolved');
   const demo=captures.get(entry.titleResolution.officialDemoCaptureId);requireThat(demo?.role==='official-demo'&&demo.responseStatus===200,'own demo capture');
   const page=captures.get(demo.discoveredFromCaptureId);requireThat(page?.role==='official-product-page'&&page.responseStatus===200,'official page → own demo discovery');
   for(const capture of captures.values()){
    if(capture.role==='official-product-page')continue;
    let cursor=capture,seen=new Set();
    while(cursor.id!==demo.id){requireThat(!seen.has(cursor.id),'capture discovery cycle');seen.add(cursor.id);cursor=captures.get(cursor.discoveredFromCaptureId);requireThat(cursor,'resource not discovered from own demo');}
   }
   requireThat(fresh.freshDemoVerified===true,'reference readiness without fresh own demo');freshVerified++;
  }
  const implementation=entry.implementation,publication=entry.publication;
  requireThat(implementation&&publication&&Array.isArray(implementation.testEvidence),'separate implementation/publication readiness');
  if(implementation.state==='not-started')requireThat(implementation.built===false&&implementation.verified===false&&implementation.ownMachineVerified===false&&publication.published===false,'unbuilt title claimed complete');
  if(entry.eligibleToPublish||publication.published===true){
   requireThat(fresh.referenceReady===true&&implementation.built===true&&implementation.verified===true&&implementation.ownMachineVerified===true&&implementation.testEvidence.length>0,'publication without own implementation/reference verification');eligible++;
  }
  if(publication.published===true)requireThat(typeof publication.releaseId==='string'&&publication.releaseId&&publication.liveVerified===true&&publication.lobbyEntryVerified===true&&publication.dashboardEntryVerified===true,'publication missing live/lobby/dashboard proof');
 }
 return {registered:32,primary:24,earlierExtras:8,remainingAfterM40:31,freshVerified,eligibleToPublish:eligible};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{console.log(JSON.stringify(await validateQueue(JSON.parse(await readFile(new URL('./queue.json',import.meta.url),'utf8')))));}
 catch(error){console.error(error.message);process.exitCode=1;}
}
