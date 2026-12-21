// Run with node panel.test.mjs "$PWD/out". All identities and ledgers are synthetic.
import assert from 'node:assert/strict';
const worker=(await import('file://'+process.argv[2]+'/round-control/entry.mjs')).default;
const user={id:'fixture',role:'owner',status:'active'};
const env={PORTAL:'agent',OWNER_CHECK:{fetch:async()=>Response.json(user)}};
const url='https://agentsystem.superwinn.net/assets/agent-reference-v2134.js?panel=private-v1';
const privateReply=await worker.fetch(new Request(url,{headers:{cookie:'fixture=test'}}),env,{});
assert.equal(privateReply.status,200);
const source=await privateReply.text();
const make=Function(source.replace('export default','return').replace('return SWReviewGate;','return SWPlanView;'))();
const state=[],effects=[],pending=[];
let i=0;
const m={
 useState(v){let n=i++;if(!(n in state))state[n]=v;return [state[n],a=>state[n]=typeof a==='function'?a(state[n]):a]},
 useRef(v){let n=i++;return state[n]??={current:v}},
 useEffect(fn,deps){let n=i++;if(JSON.stringify(state[n])!==JSON.stringify(deps)){state[n]=deps;effects.push(fn)}}
};
const h=(tag,props,...children)=>({tag,props,children});
const requests=[];
globalThis.fetch=async()=>Response.json({owner:user.id,revision:0,plan:null});
const ie=async path=>{
 requests.push(path);
 const p=new URL('https://fixture.invalid/'+path).searchParams;
 const data={owner:true,actor:user,currency:'ETB',moneyUnit:'MINOR',from:p.get('from'),to:p.get('to'),profit:{bets_minor:'10000',returns_minor:'9500',adjustments_minor:'0',commission_minor:'200',recorded_costs_minor:'50',ggr_minor:'500',player_deposits_minor:'6764800',player_payouts_minor:'2317000',cashback_minor:'10',net_after_recorded_costs_minor:'240'},treasury:{player_liability_minor:'12000'}};
 if(path.startsWith('management-finance')){data.from+='T00:00:00+03:00';data.to+='T23:59:59.999+03:00'}
 if(path.startsWith('owner/performance'))return {currency:'ETB',total:1,rows:[{id:'1',username:p.get('scope'),public_id:'42',deposit_count:'1',withdrawal_count:'1',deposit_amount:'6764800',withdrawal_amount:'2317000'}]};
 return data;
};
const View=make({m,AWEl:h,ie});
async function render(){
 let tree;for(let k=0;k<3;k++){i=0;tree=View({user});for(const fn of effects.splice(0))fn();await new Promise(resolve=>setImmediate(resolve))}
 return tree;
}
function click(node,label){
 if(!node||typeof node!=='object')return false;
 if(node.tag==='button'&&node.children[0]===label){node.props.onClick();return true}
 return (Array.isArray(node)?node:node.children||[]).some(child=>click(child,label));
}
let tree=await render();
for(const label of ['5,411.84','1,158.50','95.00%','2.40','agents · 42','120.00'])assert.ok(JSON.stringify(tree).includes(label),label);
assert.ok(click(tree,'Players'));tree=await render();assert.ok(JSON.stringify(tree).includes('players · 42'));
assert.ok(click(tree,'Daily'));tree=await render();assert.ok(JSON.stringify(tree).includes('95.00%'));
assert.ok(requests.every(r=>/^(control-center|management-finance|owner\/performance)\?/.test(r)));
console.log('Private panel render, joined ETB totals, Owner scope switch and date refresh passed');
for(const kind of ['finance','controls']){
 let windows=[],result;
 const fake={useState:()=>[null,v=>result=v],useEffect:f=>f()};
 const get=async path=>{
  const p=new URL('https://example.invalid/'+path).searchParams;
  windows.push([p.get('from').slice(0,10),p.get('to').slice(0,10)]);
  if(windows.length===1)throw Error('Timeout');
  return ie(path);
 };
 const queue={current:Promise.resolve()};
 Function('m','ie',source.replace('export default','return').replace('return SWReviewGate;','return SWPlanRead;'))(fake,get)({m:fake,ie:get})(kind,'2026-12-01','2026-12-22',queue,user.id);
 await queue.current;
 assert.deepEqual(windows.slice(1),[['01','07'],['08','14'],['15','21'],['22','22']].map(pair=>pair.map(v=>'2026-12-'+v)));
 assert.equal(result.data.profit.ggr_minor,'2000');
 if(kind==='controls')assert.equal(result.data.treasury.player_liability_minor,'12000');
}
console.log('Long period fallback reconciles four windows without duplicating wallet balances');
const alternate=Function(source.replace('export default','return').replace('return SWReviewGate;','return {SWFlowFallback,SWDayFallback};'))()({m,AWEl:h,ie:async path=>{
 if(path.includes('performance'))return {currency:'ETB',totals:{deposit_amount:'20000',withdrawal_amount:'4000'}};
 return {actor:user,owner:true,currency:'ETB',commissions:[{earned_minor:'1800'}]};
}});
state.length=0;
const props={from:'2025-01-01',end:'2025-01-02',user,queue:{current:Promise.resolve()}};
i=0;alternate.SWFlowFallback(props);effects.splice(0).forEach(f=>f());await props.queue.current;
i=0;const summary=JSON.stringify(alternate.SWFlowFallback(props));assert.match(summary,/160.00/);assert.match(summary,/18.00 ETB/);
state.length=0;i=0;assert.match(JSON.stringify(alternate.SWDayFallback(props)),/Read daily provider reports/);
console.log('Fallback payment and commission sources passed');
