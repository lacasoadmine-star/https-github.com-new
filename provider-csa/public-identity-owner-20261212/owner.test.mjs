import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SWOwnerFunding,SWCanFund} from '../owner-funding/ui-patch.mjs';
test('visitors, Players, Agents and other accounts receive no Owner funding UI or effects',()=>{
 for(const user of [null,{},...['player','agent','cashier'].map(role=>({role,username:'lacaso',public_id:100002})),{role:'owner',username:'other',public_id:999},{role:'owner',username:'lacaso',public_id:100002,status:'blocked'}]){
  assert.equal(SWCanFund(user),false);assert.equal(SWOwnerFunding({user}),null);
 }
});
test('the authorized Owner receives the provider packages and existing admin credit form without a write',()=>{
 const nodes=[],jsx=(type,props)=>{const node={type,...props};nodes.push(node);return node;};
 const user={id:'fixture-owner',role:'owner',status:'active',username:'lacaso',public_id:'100002'};
 globalThis.a={jsx,jsxs:jsx,Fragment:'fragment'};globalThis.m={useState:v=>[v,()=>{}],useRef:v=>({current:v}),useEffect:()=>{}};globalThis.Pl=()=>{};
 try{SWOwnerFunding({user,refresh:()=>{throw Error('Unexpected balance mutation');},onTransfer:()=>{throw Error('Unexpected transfer');}});
 const portal=nodes.find(n=>n.type==='a'&&n.href==='https://casinosoftwareaggregator.com/portal/');assert.ok(portal);assert.equal(portal.rel,'noopener noreferrer');
 assert.ok(nodes.some(n=>n.type==='a'&&n.href==='#page=owner-audit'));assert.ok(nodes.some(n=>n.type==='h1'&&n.children==='Admin credit'));
 assert.ok(nodes.some(n=>n.type==='p'&&/separately from prepaid provider funds/.test(n.children)));
 }finally{delete globalThis.a;delete globalThis.m;delete globalThis.Pl;}
});
