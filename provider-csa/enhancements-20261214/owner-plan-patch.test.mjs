import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {patchOwnerPlanWorker} from './owner-plan-patch.mjs';
const planning=readFileSync(new URL('./ui.mjs',import.meta.url),'utf8');
const pending=' const pending=m.useRef(new Map()),running=m.useRef(new Set()),[working,setWorking]=m.useState({});';
const start=planning.indexOf(' const planRead='),end=planning.indexOf(pending,start);
const old=planning.slice(0,start)+planning.slice(end);
const active={
 'enhancements-20261214/ui.mjs':old.replace(' planSection,\n','')+'\n// Later unrelated active change remains.\n',
 'agent-workspace/ui.mjs':"export const WORKSPACE_REVISION = 'current-live';\n// existing active workspace\n",
 'worker.mjs':'existing private worker',
 'owner-management-20261211/ui.mjs':'latest active owner overview',
 'enhancements-20261214/boundary.mjs':'existing permissions and transport'
};
test('only the two planning presentation modules change and later active code remains intact',()=>{
 const result=patchOwnerPlanWorker(active,planning);
 assert.deepEqual(result.changed.sort(),['agent-workspace/ui.mjs','enhancements-20261214/ui.mjs']);
 assert.ok(result.modules['enhancements-20261214/ui.mjs'].endsWith('// Later unrelated active change remains.\n'));
 for(const name of ['worker.mjs','owner-management-20261211/ui.mjs','enhancements-20261214/boundary.mjs'])assert.equal(result.modules[name],active[name]);
 assert.equal(active['agent-workspace/ui.mjs'].includes('current-live'),true);
 assert.match(result.modules['enhancements-20261214/ui.mjs'],/Owner Round & Financial Planning/);
 assert.throws(()=>patchOwnerPlanWorker(result.modules,planning),/ALREADY_PRESENT/);
});
test('unknown active shapes fail before returning an upload candidate',()=>{
 assert.throws(()=>patchOwnerPlanWorker({...active,'enhancements-20261214/ui.mjs':'different live shape'},planning),/ANCHOR_CHANGED/);
 assert.throws(()=>patchOwnerPlanWorker({...active,'agent-workspace/ui.mjs':'different revision shape'},planning),/REVISION_CHANGED/);
});
