import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {revision} from '../restore-games-20261215/continuity.mjs';
import {withGuestEntryPlay, originalDirectoryScript} from './wrapper.mjs';

// A fresh directory script must continue to work after Back in the same tab.
// Execute only the local, repository-supplied script. No browser or provider calls.
test('Dec 15 directory remembers only explicit Play and accepts a new title after Back',async()=>{
  const origin='https://superwinn.net';
  const app=withGuestEntryPlay({fetch:()=>new Response(originalDirectoryScript,
    {headers:{'content-type':'application/javascript'}})});
  const response=await app.fetch(new Request(origin+'/csa-assets-r3/catalogue-directory.mjs?v='+revision));
  const button={disabled:false}, pending=[], events={};
  const form={matches:s=>s==='form.play',method:'post',action:origin+'/games/csa_58069',
    querySelector:()=>button};
  const window={location:new URL(form.action),FormData:class {getAll(key){return key==='mode'?['real']:[]}},
    sessionStorage:{setItem(key,val){assert.equal(key,'nextwin:pending-play:v1');pending.push(JSON.parse(val));}},
    addEventListener:(key,callback)=>{events[key]=callback}};
  const document={querySelectorAll:()=>button.disabled?[button]:[],addEventListener:window.addEventListener};
  runInNewContext(await response.text(),{window,document,URL});
  function submit(){let blocked=false;events.submit({target:form,preventDefault:()=>{blocked=true}});return !blocked;}
  assert.equal(submit(),true);
  form.action=origin+'/games/csa_58051';
  assert.equal(submit(),false);
  assert.deepEqual(pending,[{path:'/games/csa_58069'}]);
  events.pageshow({persisted:true});
  assert.equal(button.disabled,false);
  assert.equal(pending.length,1);
  assert.equal(submit(),true);
  assert.deepEqual(pending,[{path:'/games/csa_58069'},{path:'/games/csa_58051'}]);
});
