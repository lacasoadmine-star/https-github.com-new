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
const records=new Map(),retainedImages=new Map(),pending=[],failures=[];let status=null,navigationError=null;
page.on('response',response=>{
 const source=new URL(response.url());
 if(source.origin!=='https://static.ssg-public.com'||!source.pathname.includes('/MultiHot40/')||source.search||
   !/\.(json|png|mp3|atlas\.txt)$/i.test(source.pathname))return;
 if(response.status()!==200){failures.push({path:source.pathname,status:response.status()});return;}
 const task=(async()=>{
  const body=await response.body(),record={url:source.origin+source.pathname,bytes:body.length,sha256:createHash('sha256').update(body).digest('hex')};
  if(/\.png$/i.test(source.pathname)&&body.length>=24&&body.toString('hex',0,8)==='89504e470d0a1a0a'){record.dimensions={width:body.readUInt32BE(16),height:body.readUInt32BE(20)};if(/\/Images\/Sprites\/Images-[0-3]\.png$/.test(source.pathname))retainedImages.set(record.url,body);}
  if(/\.json$/i.test(source.pathname)){
   let json;try{json=JSON.parse(body.toString('utf8'));}catch{return;}
   if(json.meta?.size)record.atlasSize=json.meta.size;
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
 await Promise.allSettled(pending);
 const list=[...records.values()].sort((a,b)=>a.url.localeCompare(b.url));
 const report={schema:'superwin/ssg72-m40-current-static-observation/v1',observedAtUTC:new Date().toISOString(),
  title:'Multi Hot40',officialProductURL:'https://www.smartsoftgaming.com/games/multi-hot-40',officialDemoURL:url,
  mainStatus:status,navigationError,resources:list,failures,resourceCount:list.length,
  nativeAtlasMetadataObserved:list.some(r=>r.visualFrames?.length),browserMode:'headless Chromium; ordinary public demo',
  controlsClicked:0,completedReferenceRounds:0,privateCapturesPublished:false,providerProgramsSaved:false,
  gameplayVerified:false,completedGame:false,productionFinancialActions:0};
 try{report.lineArt=await decodeM40LineArt(report,async pin=>{const body=retainedImages.get(pin.url);if(!body||createHash('sha256').update(body).digest('hex')!==pin.sha256)throw Error('M40_RETAINED_ATLAS_PIN');return PNG.sync.read(body);});}catch(error){report.lineArtError=error.message;}
 await mkdir(output,{recursive:true});await writeFile(resolve(output,'static-reference.json'),JSON.stringify(report,null,2)+'\n');
 console.log('SSG72_M40_STATIC_REFERENCE:'+JSON.stringify(report));
 if(!report.nativeAtlasMetadataObserved||!report.lineArt)process.exitCode=1;
}finally{await context.close();await browser.close();}
