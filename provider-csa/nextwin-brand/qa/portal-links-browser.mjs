// Isolated DOM behavior only. Every browser request is intercepted locally.
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {installPublicPortalLinks,publicPortalTarget} from '../portal-links.mjs';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const worker='https://superwin-player.apdiy61.workers.dev',agent='https://superwin-agent.apdiy61.workers.dev';
const cases=[
 {id:'player',href:worker+'/account?tab=history&currency=ETB#latest',want:'https://superwinn.net/account?tab=history&currency=ETB#latest'},
 {id:'agent',href:agent+'/dashboard?tab=transfers#pending',want:'https://agentsystem.superwinn.net/dashboard?tab=transfers#pending'},
 {id:'protocol-relative',href:'//superwin-player.apdiy61.workers.dev/?view=games#popular',want:'https://superwinn.net/?view=games#popular'},
 {id:'game',href:'/games/csa_58059?mode=real#play'},
 {id:'query',href:'?view=games#popular'},
 {id:'hash',href:'#details'},
 {id:'callback',href:worker+'/api/csa/wallet?receipt=original#callback'},
 {id:'internal',href:worker+'/_csa/patch-app?version=original'},
 {id:'asset',href:worker+'/csa-assets-r3/game.mjs?version=original'},
 {id:'external',href:'https://example.com/original?ref=superwin-player.apdiy61.workers.dev#stay'},
 {id:'download',href:worker+'/statement.csv?currency=ETB#copy',download:true}
];
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();let requests=0;const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const html='<!doctype html><html><body>'+cases.map(item=>'<a id="'+item.id+'" '+(item.download?'download ':'')+'href="'+item.href.replaceAll('&','&amp;')+'">'+item.href+'</a>').join('')+'<input id="original-input" value="'+worker+'/account"><form action="'+worker+'/api/auth/login"><button>Original login</button></form></body></html>';
 await page.route('**/*',route=>{requests++;return route.fulfill({contentType:'text/html',body:html});});
 await page.goto(worker+'/dashboard?original=1');
 await page.evaluate('window.publicPortalTarget='+publicPortalTarget.toString());
 await page.evaluate(installPublicPortalLinks,{redirect:false});
 for(const item of cases)assert.equal(await page.locator('#'+item.id).getAttribute('href'),item.want||item.href,item.id);
 assert.equal(await page.locator('#original-input').inputValue(),worker+'/account');
 assert.equal(await page.locator('form').getAttribute('action'),worker+'/api/auth/login');
 assert.equal(await page.locator('#player').textContent(),'superwinn.net');assert.equal(await page.locator('#agent').textContent(),'agentsystem.superwinn.net');
 await page.evaluate(()=>{const link=document.createElement('a');link.id='dynamic';link.href='https://superwin-agent.apdiy61.workers.dev/reports?day=today#totals';link.textContent='Agent reports';document.body.append(link);});
 await page.waitForFunction(()=>document.querySelector('#dynamic').getAttribute('href')==='https://agentsystem.superwinn.net/reports?day=today#totals');
 await page.locator('#dynamic').evaluate(link=>link.setAttribute('href','https://superwin-player.apdiy61.workers.dev/wallet?tab=history#today'));
 await page.waitForFunction(()=>document.querySelector('#dynamic').getAttribute('href')==='https://superwinn.net/wallet?tab=history#today');
 await page.locator('#dynamic').evaluate(link=>{link.firstChild.nodeValue='https://superwin-player.apdiy61.workers.dev/wallet';});
 await page.waitForFunction(()=>document.querySelector('#dynamic').textContent==='superwinn.net');
 assert.deepEqual(errors,[]);assert.equal(requests,1);
 const result={passed:true,isolated:true,networkRequests:0,productionWrites:0,cases:cases.map(item=>item.id),dynamicAnchor:true,updatedHref:true,inputAndFormUnchanged:true};
 const out=new URL('../evidence/',import.meta.url);await mkdir(out,{recursive:true});await writeFile(new URL('portal-links-browser.json',out),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close();}
