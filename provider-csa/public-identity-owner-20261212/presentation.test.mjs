import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const {nextwinDeposit}=await import(pathToFileURL(process.env.SW_PUBLIC_BUILD+'/deposit-ui-patch.mjs'));
const require=createRequire(import.meta.url),{JSDOM}=require(process.env.AGENT_JSDOM||'jsdom');
const source=await readFile(new URL('player-services.mjs',import.meta.url),'utf8');
test('public support has only the official bot, no web chat or payment promotion',()=>{
 const dom=new JSDOM('<html><head></head><body><main class="app player"><header class="player-header"></header><a class="csa-home-telegram" href="https://t.me/SuperWinnerSupport">Old</a><footer class="player-support"><a href="https://t.me/SuperWinnerSupport">Personal</a><div>Old payments</div></footer></main></body></html>',{url:'https://superwinn.net/',runScripts:'outside-only',pretendToBeVisual:true});
 const {window:w}=dom;w.fetch=()=>{throw Error('Unexpected public support request');};w.eval(source.replaceAll('export ','')+'\nwindow.fixture=installPlayerServices();');
 const doc=w.document;assert.equal(doc.querySelector('#sw-support-launcher-r5').tagName,'A');
 for(const a of doc.querySelectorAll('a'))assert.equal(a.href,'https://t.me/SuperwinSupport_bot');
 assert.equal(doc.querySelectorAll('dialog,textarea,.sw-footer-payments').length,0);
 assert.doesNotMatch(doc.querySelector('.sw-support-footer').textContent,/Telebirr|CBE|Owner|Lacaso|Soomaali|AI/i);
 w.fixture.dispose();w.close();
});
test('the public services do not mount on an official game frame',()=>{
 const dom=new JSDOM('<html><body><header class="player-header"></header></body></html>',{url:'https://superwinn.net/games/csa_58874',runScripts:'outside-only',pretendToBeVisual:true});
 dom.window.eval(source.replaceAll('export ','')+'\nwindow.fixture=installPlayerServices();');assert.equal(dom.window.document.querySelectorAll('.sw-support-launcher').length,0);dom.window.fixture.dispose();dom.window.close();
});
test('deposit still offers the existing Agent and Withdrawal paths without bank service choices',()=>{
 const handlers=[],tree=[];const jsx=(type,props)=>{const n={type,...props};tree.push(n);return n;};
 globalThis.h={useState:v=>[v,()=>{}],useRef:v=>({current:v}),useEffect:()=>{}};globalThis.a={jsx,jsxs:jsx,Fragment:'fragment'};
 try{nextwinDeposit({user:{id:'fixture'},config:{telebirr_account:'private',cbebirr_account:'private'},open:x=>handlers.push(x),onBack(){},onGames(){},action(){throw Error('No financial request expected');}});
 const buttons=tree.filter(n=>n.type==='button');assert.equal(buttons.length,4);assert.ok(buttons.some(n=>n.children==='Deposit through your Agent'));
 assert.doesNotMatch(buttons.map(n=>JSON.stringify(n.children)).join(' '),/Telebirr|CBE|private/);
 buttons.find(n=>n.children==='Withdrawal').onClick();assert.deepEqual(handlers,['withdrawal']);
 }finally{delete globalThis.h;delete globalThis.a;}
});
test('only public presentation modules change; all financial, session and provider modules remain exact',async()=>{
 const m=JSON.parse(await readFile(process.env.SW_PUBLIC_BUILD+'/manifest.json','utf8'));
 assert.equal(m.moduleCount,45);assert.equal(m.retained,41);
 assert.deepEqual(m.changed.sort(),['deposit-ui-patch.mjs','player-services/client.mjs','player-services/style.mjs','player-services/wrapper.mjs']);
});
