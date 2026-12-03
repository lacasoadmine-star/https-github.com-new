const {chromium}=await import(process.env.QA_PLAYWRIGHT_MODULE||'playwright');
import {patchOwnerFundingUi} from '../ui-patch.mjs';
import {fileURLToPath} from 'node:url';
const fixtureDir=process.argv[2];if(!fixtureDir)throw Error('Pass the directory containing the downloaded Agent bundle, HTML and CSS fixtures.');
const evidenceDir=fileURLToPath(new URL('../evidence/lacaso-credit-20261203/',import.meta.url));
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import pg from '../../server/node_modules/pg/lib/index.js';
import {createOwnerFunding,AGENT_ORIGIN} from '../../server/owner-funding.mjs';
import assert from 'node:assert/strict';
const pool=new pg.Pool({connectionString:'postgres://postgres:local-test-only@127.0.0.1:55432/funding_qa'}),app=createOwnerFunding({pool});
const script=patchOwnerFundingUi(await readFile(fixtureDir+'/agent-app-live.js','utf8'));
const original=await readFile(fixtureDir+'/superwin-live.html','utf8');
const styles=[...original.matchAll(/href="([^"?]+\.css)/g)].map(x=>x[1]);
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const results=[];
await mkdir(evidenceDir,{recursive:true});
async function fixture(role,width){
 const context=await browser.newContext({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600});
 const page=await context.newPage();let loseResponse=false,posts=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const user={id:role,public_id:role==='owner'?100002:role==='owner2'?100011:100003,username:role==='owner'?'lacaso':role,name:'Test '+role,role:role==='owner2'?'owner':role,status:'active',currency:'ETB',balance:8504000,permissions:{deposits:true,withdrawals:true}};
 if(role==='owner')delete user.status;
 await context.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url()),path=url.pathname;
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">'+styles.map(p=>'<link rel="stylesheet" href="'+p+'">').join('')+'<div id="root"></div><script type="module" src="/app.js"></script>'});
  if(path==='/app.js')return route.fulfill({contentType:'text/javascript',body:script});
  if(path.endsWith('.css')){let body='';try{body=await readFile(fixtureDir+'/funding-assets'+path,'utf8');}catch{}return route.fulfill({contentType:'text/css',body});}
  if(path==='/api/config')return route.fulfill({json:{portal:'agent',games:[],telegram:{connected:false},currencies:['ETB']}});
  if(path==='/api/me'){user.balance=Number((await pool.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[role])).rows[0].balance);return route.fulfill({json:user});}
  if(path==='/api/owner-funding'){
   const req=new Request(AGENT_ORIGIN+path,{method:r.method(),headers:{cookie:'sw_session='+({owner:'1',owner2:'2',agent:'3'}[role]).repeat(64),origin:AGENT_ORIGIN,'content-type':'application/json'},...(r.method()==='POST'?{body:r.postData()}: {})});
   const response=await app(req);if(r.method()==='POST'){posts++;if(loseResponse){loseResponse=false;return route.abort('failed');}}
   return route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  }
  if(path==='/api/sync')return route.fulfill({json:{revision:'fixture-1'}});
  if(path==='/api/operations')return route.fulfill({json:{deposits:[],withdrawals:[],rounds:[],transfers:[]}});
  if(path.startsWith('/api/'))return route.fulfill({json:[]});
  return route.fulfill({status:404,body:''});
 });
 await page.goto('https://funding.test/');await page.getByRole('button',{name:'Open menu',exact:true}).click();await page.getByRole('button',{name:'Dashboard',exact:true}).click();
 return{page,context,errors,get posts(){return posts;},lose(){loseResponse=true;}};
}
try{
 for(const width of [390,1280]){
  const f=await fixture('owner',width),{page}=f;
  await page.getByRole('button',{name:'Abuur credit',exact:true}).waitFor();await page.screenshot({path:evidenceDir+'/dashboard-'+width+'.png',fullPage:true});await page.getByRole('button',{name:'Abuur credit',exact:true}).click();await page.getByRole('heading',{name:'Ku dar credits',exact:true}).waitFor();
  const before=BigInt((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='owner'")).rows[0].balance);
  await page.getByLabel('Tirada lagu darayo (ETB)',{exact:true}).fill('1,000,000');await page.getByLabel('Faahfaahin (ikhtiyaari)',{exact:true}).fill('Browser '+width);
  await page.getByRole('button',{name:'Dib u eeg',exact:true}).click();assert.equal(f.posts,0);
  await page.screenshot({path:evidenceDir+'/review-'+width+'.png',fullPage:true});
  await page.getByRole('button',{name:'Yes, continue',exact:true}).evaluate(button=>{button.click();button.click();});await page.getByRole('heading',{name:'Successful',exact:true}).waitFor();
  assert.equal(BigInt((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='owner'")).rows[0].balance),before+100000000n);assert.equal(f.posts,1);await page.screenshot({path:evidenceDir+'/successful-'+width+'.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole('button',{name:'To Agent',exact:true}).click();await page.locator('input[name="amount"]').waitFor();
  assert.deepEqual(f.errors,[]);results.push({width,dashboardShortcut:true,formattedMillion:true,reviewBeforeWrite:true,doubleClickCreditsOnce:true,confirmed:true,originalTransferSheet:true,noOverflow:true});await f.context.close();
 }
 const f=await fixture('owner',390);await f.page.getByRole('button',{name:'Abuur credit',exact:true}).click();await f.page.getByLabel('Tirada lagu darayo (ETB)').fill('11');await f.page.getByRole('button',{name:'Dib u eeg',exact:true}).click();f.lose();const before=BigInt((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='owner'")).rows[0].balance);await f.page.getByRole('button',{name:'Yes, continue',exact:true}).click();await f.page.getByRole('alert').filter({hasText:'Connection interrupted'}).waitFor();await f.page.reload();await f.page.getByRole('button',{name:'Open menu',exact:true}).click();await f.page.getByRole('button',{name:'Credit maamulka',exact:true}).click();await f.page.getByRole('button',{name:'Yes, continue',exact:true}).click();await f.page.getByRole('heading',{name:'Successful',exact:true}).waitFor();assert.equal(BigInt((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='owner'")).rows[0].balance),before+1100n);results.push({lostResponseReloadRetry:'once only'});await f.context.close();
 for(const role of ['agent','owner2']){const f=await fixture(role,390);assert.equal(await f.page.getByRole('button',{name:'Abuur credit',exact:true}).count(),0);await f.page.getByRole('button',{name:'Open menu',exact:true}).click();assert.equal(await f.page.getByRole('button',{name:'Credit maamulka',exact:true}).count(),0);results.push({role,fundingMenuAndDashboard:'absent'});await f.context.close();}
 await writeFile(evidenceDir+'/browser.json',JSON.stringify({passed:true,productionMoneyMovements:0,results},null,2));console.log(JSON.stringify(results));
}finally{await browser.close();await pool.end();}
