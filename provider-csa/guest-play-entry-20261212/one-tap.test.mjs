import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {oneTapPreferences, oneTapDashboard} from '../restore-games-20261215/one-tap.mjs';

function fixture() {
  const code = oneTapPreferences(`
    let installed=false, playInFlight=1;
    for(const event of ['pagehide','pageshow'])window.addEventListener(event,()=>{playInFlight=null;});
    installed=true;window.addEventListener('pageshow',()=>{
      button.disabled=false;
    });
    function refused(){button.textContent='Try again';}
    window.current=()=>playInFlight;
    window.refuse=refused;
  `);
  const window = new EventTarget();
  const button = {disabled:true, busy:true, removeAttribute(name){
    assert.equal(name,'aria-busy');
    this.busy=false;
  }};
  runInNewContext(code,{window,button});
  return {window, button, show:persisted=>window.dispatchEvent(Object.assign(new Event('pageshow'),{persisted}))};
}

test('a tap before initial pageshow keeps the launch and the disabled button', () => {
  const {show,window,button}=fixture();
  show(false);
  assert.equal(window.current(),1);
  assert.equal(button.disabled,true);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(window.current(),null);
  show(true);
  assert.equal(button.disabled,false);
});

test('a confirmed failure ends the busy indicator during the existing retry delay', () => {
  const {window,button}=fixture();
  window.refuse();
  assert.equal(button.busy,false);
  assert.equal(button.textContent,'Try again');
  assert.equal(button.disabled,true);
});

test('unexpected input cannot silently change Play or the provider', () => {
  assert.throws(()=>oneTapPreferences('other version'),/Unexpected source/);
  assert.throws(()=>oneTapDashboard({'worker.mjs':'unreviewed'}),/Recheck/);
});
