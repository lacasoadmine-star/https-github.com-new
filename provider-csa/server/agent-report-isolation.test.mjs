import test from 'node:test';
import assert from 'node:assert/strict';
import {createControlCenter} from './control-center.mjs';
import {createOwnerManagement} from './owner-management.mjs';

test('reports use only the dedicated read queue, even on checkout failure',async()=>{
 const calls=[];
 const lane=name=>({async connect(){calls.push(name);throw Error('offline fixture');}});
 const config={pool:lane('write'),reportPool:lane('read')};
 const base='https://agent.superwinn.net';
 const headers={cookie:'sw_session='+'a'.repeat(64),origin:base,'content-type':'application/json'};
 const control=createControlCenter(config);
 await createOwnerManagement(config)(new Request(base+'/api/owner/summary',{headers}));
 await control(new Request(base+'/api/control-center',{headers}));
 await control(new Request(base+'/api/control-center',{headers,method:'POST',body:'{}'}));
 assert.deepEqual(calls,['read','read','write']);
});
