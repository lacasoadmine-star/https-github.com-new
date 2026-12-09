import test from'node:test';import assert from'node:assert/strict';import{authRateSubject,repairNativeAuthRate}from'../native-runtime/auth-rate-subject.mjs';
const phone=value=>{const p=String(value).replace(/\D/g,'');return p.startsWith('0')?'251'+p.slice(1):p;};
test('phone aliases share an account budget while distinct accounts on one internet stay separate',()=>{
 const aliases=['0911000000','911000000','+251911000000','251911000000',' +251 911 000 000 '];assert.equal(new Set(aliases.map(x=>authRateSubject(x,phone))).size,1);
 assert.equal(authRateSubject(' Agent_One ',phone),'agent_one');assert.notEqual(authRateSubject('agent251911000000',phone),authRateSubject('+251911000000',phone));
 const ip='192.0.2.3',keys=Array.from({length:100},(_,i)=>ip+'\0'+authRateSubject('account_'+i,phone));assert.equal(new Set(keys).size,100);
});
test('only the two retained native rate keys change; original limits and auth code remain',()=>{
 const before='let f=i.headers.get("cf-connecting-ip")||i.headers.get("x-real-ip")||"unknown";if(await Yt(t,a+":"+re(f)+":"+Math.floor(Date.now()/9e5),a==="login"?20:5)';
 const body=before+';re(String(c.username||"").toLowerCase().slice(0,40));const originalPasswordVerificationRetained=true;';
 const revised=repairNativeAuthRate(body);assert(revised.includes('a==="login"?20:5'));assert(revised.includes('const originalPasswordVerificationRetained=true;'));assert(revised.includes('re(swAuthSubject)'));assert.throws(()=>repairNativeAuthRate(body+body),/SOURCE_DRIFT/);
});
