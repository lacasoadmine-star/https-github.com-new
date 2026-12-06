import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script,runInNewContext} from 'node:vm';
import {AMNetwork,AMFilterForm,AMBetHistory,marker,patchAgentMobile} from './workflows.mjs';
import {patchAgentWrapper} from './release.mjs';

const [appPath,wrapperPath] = process.argv.slice(2);
const app = await readFile(appPath,'utf8');
const wrapper = await readFile(wrapperPath,'utf8');
const patched = patchAgentMobile(app);
new Script(patched);
new Script(patched.slice(patched.indexOf('function AMNetwork')));
assert.equal(patchAgentMobile(patched),patched);
assert.match(patched,/h==="network-overview"&&a.jsx\(AMNetwork/);
assert.match(patched,/h==="bets"&&a.jsx\(AMBetHistory/);
assert.equal(patched.split('filter&&a.jsx(AMFilterSheet,').length,4);
assert.ok(patched.endsWith(marker));
const nextWrapper = patchAgentWrapper(wrapper);
assert.match(nextWrapper,/patchAgentMobile\(patchAgentReferenceUi/);
assert.match(nextWrapper,/agent-reference-v2134/);
assert.match(nextWrapper,/agent-brand-20261206-r8/);
assert.match(patched,/className:"am-drawer-brand",children:"Superwinnbet"/);
assert.doesNotMatch(patched,/className:"am-drawer-brand",role:"img"/);
assert.match(patched,/Re&&a.jsx\(AMMenuClock/);
assert.equal(nextWrapper.split('// The nested read')[1].split('const response=await previous.fetch(request,env,ctx)')[0],
  wrapper.split('// The nested read')[1].split('const response=await previous.fetch(request,env,ctx)')[0]);

const make = (type,props) => ({type,props});
const fixture = {
  a:{jsx:make,jsxs:make}, SRTabs:'tabs', SRFields:'fields', nm:'rows', SRMoney:String,
};
function ui(component,props) {
  const state=[];
  let position=0;
  const sandbox={...fixture,m:{useState(initial){
    const index=position++;
    if (!(index in state)) state[index]=initial;
    return [state[index],value=>{state[index]=typeof value==='function'?value(state[index]):value;}];
  }}};
  const call=runInNewContext('('+component.toString()+')',sandbox);
  return ()=>{position=0;return call(props);};
}
function find(node,predicate){
  if(!node||typeof node!=='object')return [];
  if(Array.isArray(node))return node.flatMap(child=>find(child,predicate));
  return [...(predicate(node)?[node]:[]),...find(node.props?.children,predicate)];
}
const user={id:'agent',role:'agent',username:'Test Agent'}, player={id:'player',role:'player',username:'Test Player',public_id:100009,parent_id:'agent'};
let opened;
const network=ui(AMNetwork,{accounts:[user,player],user,open:(name,p)=>{opened=[name,p.account.id];}});
assert.equal(find(network(),n=>n.type==='li').length,1);
find(network(),n=>n.type==='tabs')[0].props.onChange('player');
find(network(),n=>n.type==='input')[0].props.onChange({target:{value:'100009'}});
find(network(),n=>n.type==='button')[0].props.onClick();
assert.deepEqual(opened,['details','player']);
find(network(),n=>n.type==='input')[0].props.onChange({target:{value:'unknown'}});
assert.equal(find(network(),n=>n.type==='li').length,0);

const changes=[];
const filter=ui(AMFilterForm,{from:'2026-12-01',to:'2026-12-06',status:'All',
  setFrom:v=>changes.push(v),setTo:v=>changes.push(v),setStatus:v=>changes.push(v),onClose:()=>changes.push('closed')});
const inputs=()=>find(filter(),n=>n.type==='input');
inputs()[0].props.onChange({target:{value:'2026-12-07'}});
filter().props.onSubmit({preventDefault(){}});
assert.deepEqual(changes,[]);
inputs()[1].props.onChange({target:{value:'2026-12-08'}});
filter().props.onSubmit({preventDefault(){}});
assert.deepEqual(changes,['2026-12-07','2026-12-08','All','closed']);

const bets=ui(AMBetHistory,{rows:[{username:'Test Player',bet:100,payout:200},{username:'Other',bet:'50',payout:0}]});
find(bets(),n=>n.type==='button')[0].props.onClick();
find(bets(),n=>n.type==='input')[0].props.onChange({target:{value:'Test Player'}});
find(bets(),n=>n.props?.children==='Totals')[0].props.onClick();
const fields=find(bets(),n=>n.type==='fields')[0];
assert.deepEqual(JSON.parse(JSON.stringify(fields.props.rows)),[['Currency','ETB'],['Bets',1],['Stake','100'],['Return','200']]);
console.log('PASS: active Agent wiring, account navigation, draft filters, bet search and scoped totals.');
