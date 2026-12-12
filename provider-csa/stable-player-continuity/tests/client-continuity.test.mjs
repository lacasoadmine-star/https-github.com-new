import test from'node:test';import assert from'node:assert/strict';import{runInNewContext}from'node:vm';import{pathToFileURL}from'node:url';import{join}from'node:path';import{setImmediate}from'node:timers/promises';
const root=process.env.CSA_CONTINUITY_MODULE_DIR||process.env.CSA_PLAY_FIXTURE_MODULE_DIR;if(!root)throw Error('EXPLICIT_PROVIDER_MODULE_FIXTURE_REQUIRED');
const{assets}=await import(pathToFileURL(join(root,'assets.mjs')));
const source=['play-heartbeat-v3.mjs','play-navigation-v2.mjs','play-session-v3.mjs'].map(name=>assets[name].body.replace(/^import .*;\n/gm,'').replace(/^export function /gm,'function ')).join('\n');
function tab(id,{verified=true,replies=[]}={}){
 const listeners=new Map(),calls=[],timers=new Map(),clock={now:0};let seq=0;
 const listen=(name,fn)=>{if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(fn);};
 const element=name=>({hidden:true,events:{},addEventListener(event,fn){this.events[event]=fn;},removeEventListener(){},setAttribute(){},removeAttribute(){},name});
 const frame={...element('frame'),contentWindow:{},removed:false,inert:false,remove(){this.removed=true;}},exit={...element('exit'),href:'https://superwinn.net/?view=games'},status=element('connection'),resume=element('resume');
 const location={origin:'https://superwinn.net',href:'https://superwinn.net/games/csa_'+id,replace(value){this.href=value;}};
 const window={location,history:{state:null,pushState(value){this.state=value;}},addEventListener:(event,fn)=>listen(event,fn),removeEventListener:(event,fn)=>listeners.set(event,(listeners.get(event)||[]).filter(f=>f!==fn))};
 const document={hidden:false,body:{dataset:{playId:id,sessionChecked:String(verified)}},querySelector:()=>frame,getElementById:name=>({exit,connection:status,'retry-play':resume})[name],addEventListener:(event,fn)=>listen('doc:'+event,fn)};
 const fetch=async(path,options)=>{
  const body=JSON.parse(options.body);calls.push({path,body,headers:options.headers});
  if(path==='/_player/presence')return Response.json({active:true});
  assert.equal(path,'/api/csa/play-session');assert.equal(body.id,id);
  if(body.action==='end')return Response.json({ended:true});
  assert.equal(body.action,'heartbeat');const reply=replies.length?replies.shift():Response.json({active:true,expires:Date.now()+3600000});if(reply instanceof Error)throw reply;return reply;
 };
 runInNewContext(source,{window,document,location,URL,Promise,sessionStorage:{removeItem(){}},performance:{now:()=>clock.now,mark(){}},AbortSignal,fetch,setTimeout(fn,delay){const key=++seq;timers.set(key,{fn,at:clock.now+delay});return key;},clearTimeout:key=>timers.delete(key)});
 const emit=(event,value={})=>{for(const fn of listeners.get(event)||[])fn(value);};
 const tick=async(ms)=>{clock.now+=ms;for(let n=0;n<50;n++){const due=[...timers].find(([,t])=>t.at<=clock.now);if(!due)break;timers.delete(due[0]);due[1].fn();await setImmediate();}await setImmediate();};
 return{document,frame,exit,status,resume,calls,timers,clock,emit,tick};
}
test('actual delivered session assets preserve A/B tabs across hide/show and short outages without login or a new launch',async()=>{
 const a=tab('grant-a',{replies:[new TypeError('isolated offline'),Response.json({active:true})]}),b=tab('grant-b');
 await a.tick(3001);await b.tick(3001);assert(!a.frame.removed);assert(!b.frame.removed);assert(a.status.hidden);assert(a.resume.hidden);
 a.document.hidden=true;a.emit('doc:visibilitychange');a.emit('pagehide');await setImmediate();assert.equal(a.timers.size,0);assert(!a.frame.removed);
 a.clock.now+=3590000;a.document.hidden=false;a.emit('pageshow');a.emit('doc:visibilitychange');a.emit('online');await setImmediate();
 assert(!a.frame.removed);assert(a.status.hidden);assert(a.resume.hidden);assert(!b.frame.removed);
 for(const ui of[a,b]){assert(ui.calls.every(c=>c.path==='/_player/presence'||c.path==='/api/csa/play-session'));assert(ui.calls.every(c=>!['create','open','end'].includes(c.body.action)));}
});
test('explicit Exit ends only its grant while Back pauses the local frame without an end or provider replay',async()=>{
 const a=tab('grant-a'),b=tab('grant-b');await a.tick(3001);await b.tick(3001);
 await a.exit.events.click({preventDefault(){}});assert.equal(a.calls.filter(c=>c.body.action==='end').length,1);assert.equal(a.timers.size,0);assert(!b.frame.removed);assert.equal(b.calls.filter(c=>c.body.action==='end').length,0);
 const c=tab('grant-c');c.emit('popstate');await setImmediate();assert(c.frame.removed);assert.equal(c.calls.filter(c=>c.body.action==='end').length,0);assert.equal(c.timers.size,0);assert(!b.frame.removed);
 assert(a.calls.filter(c=>c.body.action==='end').every(c=>c.headers['x-play-exit']==='explicit'));
});
test('one final revocation or a message from another frame cannot affect a separate game tab',async()=>{
 const a=tab('grant-a',{replies:[Response.json({error:'ACTIVE_PLAYER_SESSION_REQUIRED'},{status:401})]}),b=tab('grant-b');
 b.emit('message',{origin:'https://superwinn.net',source:a.frame.contentWindow,data:{type:'nextwin.exit',id:'grant-a'}});assert(!b.frame.removed);
 await a.tick(3001);assert(a.frame.removed);assert.equal(a.resume.hidden,false);assert.equal(a.timers.size,0);assert(!b.frame.removed);
 const count=a.calls.length;for(const event of['focus','online','pageshow','doc:visibilitychange'])a.emit(event);await setImmediate();assert.equal(a.calls.length,count);assert(!b.frame.removed);
});
