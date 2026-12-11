import assert from 'node:assert/strict';
import test from 'node:test';
if(!process.env.AGENT_JSDOM)throw Error('Pass the isolated jsdom module using AGENT_JSDOM');
const {JSDOM}=await import(process.env.AGENT_JSDOM);
const {entryPlayScript}=await import('./wrapper.mjs');
const fixture=(action='/games/csa_58069',mode='real',method='post')=>new JSDOM('<form class="play" action="'+action+'" method="'+method+'"><input type="hidden" name="mode" value="'+mode+'"><button type="submit">Play · ETB</button></form>',{url:'https://superwinn.net/games/csa_58069',runScripts:'outside-only'});

test('one explicit real Play remembers only its route, retains the original form POST and stops duplicate submission',()=>{
 const dom=fixture(),{window:w}=dom;w.eval(entryPlayScript);const form=w.document.querySelector('form');
 const first=new w.Event('submit',{bubbles:true,cancelable:true});form.dispatchEvent(first);
 assert.equal(first.defaultPrevented,false);assert.equal(form.method,'post');assert.equal(form.action,'https://superwinn.net/games/csa_58069');
 assert.equal(new w.FormData(form).get('mode'),'real');
 assert.deepEqual(JSON.parse(w.sessionStorage.getItem('nextwin:pending-play:v1')),{path:'/games/csa_58069'});
 assert.equal(form.querySelector('button').disabled,true);
 const second=new w.Event('submit',{bubbles:true,cancelable:true});form.dispatchEvent(second);assert.equal(second.defaultPrevented,true);
 w.dispatchEvent(new w.PageTransitionEvent('pageshow'));assert.equal(form.querySelector('button').disabled,false);dom.window.close();
});

test('a bookmark or page load alone cannot record a pending launch; different browser sessions remain independent',()=>{
 const a=fixture(),b=fixture('/games/csa_58059');a.window.eval(entryPlayScript);b.window.eval(entryPlayScript);
 assert.equal(a.window.sessionStorage.length,0);assert.equal(b.window.sessionStorage.length,0);
 a.window.document.querySelector('form').dispatchEvent(new a.window.Event('submit',{bubbles:true,cancelable:true}));
 assert.equal(b.window.sessionStorage.length,0);a.window.close();b.window.close();
});

test('foreign origins, query credentials, wrong methods, demos and malformed modes cannot become continuation intents',()=>{
 for(const [action,mode,method]of [
  ['https://foreign.test/games/csa_58069','real','post'],['/games/csa_58069?launch=foreign','real','post'],
  ['/games/csa_58069#other','real','post'],['/games/csa_58069','demo','post'],['/games/csa_58069','real','get'],
  ['/api/csa/wallet','real','post'],
 ]){
  const dom=fixture(action,mode,method),w=dom.window;w.eval(entryPlayScript);
  w.document.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  assert.equal(w.sessionStorage.length,0);w.close();
 }
 const dom=fixture(),w=dom.window;w.eval(entryPlayScript);const duplicate=w.document.createElement('input');duplicate.name='mode';duplicate.value='real';w.document.querySelector('form').append(duplicate);
 w.document.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));assert.equal(w.sessionStorage.length,0);w.close();
});

test('unavailable session storage leaves the original form submission available',()=>{
 const dom=fixture(),w=dom.window;Object.defineProperty(w,'sessionStorage',{get(){throw Error('storage blocked');}});w.eval(entryPlayScript);
 const event=new w.Event('submit',{bubbles:true,cancelable:true});w.document.querySelector('form').dispatchEvent(event);assert.equal(event.defaultPrevented,false);w.close();
});
