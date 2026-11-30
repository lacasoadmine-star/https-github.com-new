import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require('playwright'),{PNG}=require('pngjs');
const {decodeM40LineArt}=await import('../player-machines/ssg72/multi-hot-40/decode-lines.mjs');
const output=resolve(process.env.SSG72_REFERENCE_OUTPUT||'m40-reference-output');
const url='https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?GameCategory=Slots&GameName=MultiHot40&Token=DEMO&PortalName=demo';
const browser=await chromium.launch({executablePath:process.env.SSG72_BROWSER_BIN,headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1363,height:766}}),page=await context.newPage();
const records=new Map(),retainedImages=new Map(),pending=[],failures=[],demoReceipts=[],actions=[];let status=null,navigationError=null;
page.on('response',response=>{const u=new URL(response.url());if(!u.hostname.endsWith('ssgportal.com')||!(/json/.test(response.headers()['content-type']||'')||/Service|\.asmx|\/api\//i.test(u.pathname)))return;const task=(async()=>{let v;try{v=await response.json();}catch{return;}const visit=(x,depth=0)=>{if(depth>6||!x)return;if(typeof x==='string'&&/^[{\[]/.test(x)){try{visit(JSON.parse(x),depth+1)}catch{}return;}if(typeof x!=='object')return;if(Array.isArray(x.Baraban)&&x.Baraban.length===20&&Number.isInteger(x.Multiplier)&&demoReceipts.length<8){const keys=['Baraban','Multiplier','LinePlay','FoundationBet','ChipCoef','BetPerLine','TotalWin','WinLinesStrips'];demoReceipts.push(Object.fromEntries(keys.filter(k=>k in x).map(k=>[k,x[k]])));return;}for(const v of Object.values(x))if(typeof v==='object'||typeof v==='string')visit(v,depth+1);};visit(v);})().catch(()=>{});pending.push(task);});
page.on('response',response=>{
 const source=new URL(response.url());
 if(source.origin!=='https://static.ssg-public.com'||(!source.pathname.includes('/MultiHot40/')&&!/\.(mp3|ogg|woff2?|ttf)$/i.test(source.pathname))||source.search||
   !/\.(json|png|mp3|ogg|woff2?|ttf|atlas\.txt)$/i.test(source.pathname))return;
 if(response.status()!==200){failures.push({path:source.pathname,status:response.status()});return;}
 const task=(async()=>{
  const body=await response.body(),record={url:source.origin+source.pathname,bytes:body.length,sha256:createHash('sha256').update(body).digest('hex')};
  if(/\.png$/i.test(source.pathname)&&body.length>=24&&body.toString('hex',0,8)==='89504e470d0a1a0a'){record.dimensions={width:body.readUInt32BE(16),height:body.readUInt32BE(20)};if(/\/Images\/Sprites\/Images-[0-3]\.png$/.test(source.pathname))retainedImages.set(record.url,body);}
  if(/\.json$/i.test(source.pathname)){
   let json;try{json=JSON.parse(body.toString('utf8'));}catch{return;}
   if(json.meta?.size)record.atlasSize=json.meta.size;
   if(json.skeleton?.spine){const duration=v=>{if(!v||typeof v!=='object')return 0;return Math.max(Number.isFinite(v.time)?v.time:0,...Object.values(v).filter(x=>x&&typeof x==='object').map(duration));};record.spine={version:json.skeleton.spine,bounds:{x:json.skeleton.x,y:json.skeleton.y,width:json.skeleton.width,height:json.skeleton.height},animations:Object.entries(json.animations||{}).map(([name,timeline])=>({name,duration:duration(timeline)}))};}
   const frames=Object.entries(json.frames||{}).filter(([,value])=>value&&typeof value==='object'&&value.frame);
   if(frames.length)record.visualFrames=frames.map(([name,value])=>({name,frame:value.frame,rotated:value.rotated,trimmed:value.trimmed,spriteSourceSize:value.spriteSourceSize,sourceSize:value.sourceSize}));
  }
  records.set(record.url,record);
 })().catch(()=>failures.push({path:source.pathname,error:'RESOURCE_BODY_UNAVAILABLE'}));pending.push(task);
});
try{
 try{const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});status=response?.status()??null;}
 catch(error){navigationError=error.name;}
 await page.waitForTimeout(12000);
 const frameGeometry=await Promise.all(page.frames().map(async frame=>{try{return await frame.evaluate(()=>({canvases:[...document.querySelectorAll('canvas')].map(c=>{const b=c.getBoundingClientRect();return{width:c.width,height:c.height,rect:{x:b.x,y:b.y,w:b.width,h:b.height}}}),visibleText:(document.body.innerText||'').slice(0,1800)}));}catch{return{inaccessible:true}}}));
 async function click(name,x,y,wait=700){await page.mouse.click(x,y);actions.push({name,x,y});await page.waitForTimeout(wait);}
 await click('open first BET page',1218,523);
 await click('first visible BET choice',1005,224);
 await click('close first BET page',1065,650,300);
 await click('spin public demo round one',1214,388,6000);
 await click('spin public demo round two',1214,388,6000);
 await click('open autoplay controls',1217,258,800);
 await click('dismiss autoplay by backdrop',1065,650,300);
 await click('open menu',58,703,800);
 await Promise.allSettled(pending);
 const list=[...records.values()].sort((a,b)=>a.url.localeCompare(b.url));
 const report={schema:'superwin/ssg72-m40-current-static-observation/v1',observedAtUTC:new Date().toISOString(),
  title:'Multi Hot40',officialProductURL:'https://www.smartsoftgaming.com/games/multi-hot-40',officialDemoURL:url,
  mainStatus:status,navigationError,resources:list,failures,resourceCount:list.length,
  nativeAtlasMetadataObserved:list.some(r=>r.visualFrames?.length),browserMode:'headless Chromium; ordinary public demo',
  controlsClicked:actions.length,actions,frameGeometry,demoReceipts,completedReferenceRounds:Math.max(0,demoReceipts.length-1),privateCapturesPublished:false,providerProgramsSaved:false,
  gameplayVerified:false,interactionCoordinatesNeedVisualConfirmation:true,completedGame:false,productionFinancialActions:0};
 try{report.lineArt=await decodeM40LineArt(report,async pin=>{const body=retainedImages.get(pin.url);if(!body||createHash('sha256').update(body).digest('hex')!==pin.sha256)throw Error('M40_RETAINED_ATLAS_PIN');return PNG.sync.read(body);});}catch(error){report.lineArtError=error.message;}
 await mkdir(output,{recursive:true});await writeFile(resolve(output,'static-reference.json'),JSON.stringify(report,null,2)+'\n');
 console.log('SSG72_M40_STATIC_REFERENCE:'+JSON.stringify(report));
 if(!report.nativeAtlasMetadataObserved||!report.lineArt)process.exitCode=1;
}finally{await context.close();await browser.close();}
