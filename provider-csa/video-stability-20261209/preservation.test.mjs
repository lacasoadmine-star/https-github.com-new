import test from'node:test';import assert from'node:assert/strict';import{readFileSync,readdirSync}from'node:fs';import{join,relative}from'node:path';import{fileURLToPath}from'node:url';import vm from'node:vm';
import{assets as original}from'../releases/backend-stability-20261209/assets.mjs';import{assets}from'../releases/video-stability-20261209/assets.mjs';
const root=fileURLToPath(new URL('../releases/video-stability-20261209/',import.meta.url)),base=fileURLToPath(new URL('../releases/backend-stability-20261209/',import.meta.url)),walk=p=>readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(p,e.name)):[join(p,e.name)]);
test('31 unchanged original Worker modules, every original asset, native phone Login and all dashboard sections remain exact',()=>{
 const changed=['assets.mjs','play-shell.mjs','worker.mjs'];let retained=0;
 for(const path of walk(base).filter(p=>p.endsWith('.mjs'))){const name=relative(base,path);if(!changed.includes(name)){assert.equal(readFileSync(join(root,name),'utf8'),readFileSync(path,'utf8'),name);retained++;}}
 assert.equal(retained,31);for(const[name,value]of Object.entries(original))assert.deepEqual(assets[name],value,name);
 assert.deepEqual(Object.keys(assets).filter(n=>!Object.hasOwn(original,n)),['play-navigation-v2.mjs','play-session-navigation-v2.mjs']);
 assert.deepEqual(walk(root).filter(p=>p.endsWith('.mjs')).map(p=>relative(root,p)).filter(n=>!walk(base).some(p=>relative(base,p)===n)),['play-receipt.mjs']);
});
test('new game history guard creates one entry across iframe load and reload; Back retains the original scoped explicit end',()=>{
 let pushes=0,ended=0,closed=0,target='';const listeners={},win={location:{href:'https://superwinn.net/games/csa_fixture',origin:'https://superwinn.net',replace:x=>target=x},history:{state:null,pushState(state){pushes++;this.state=state;}},addEventListener:(n,f)=>listeners[n]=f,removeEventListener:()=>{}};
 const frame={addEventListener:(n,f)=>listeners['frame:'+n]=f,removeEventListener:()=>{}},scope={URL,Promise};vm.createContext(scope);vm.runInContext(assets['play-navigation-v2.mjs'].body.replace('export function','function')+';this.install=installGameBack;',scope);
 const options={id:'fixture',window:win,frame,exit:{href:'/?view=games'},requestEnd:()=>{ended++;},onClose:()=>closed++};scope.install(options);listeners['frame:load']();scope.install(options);assert.equal(pushes,1);listeners.popstate();assert.equal(ended,1);assert.equal(closed,1);assert.equal(target,'https://superwinn.net/?view=games');
});
