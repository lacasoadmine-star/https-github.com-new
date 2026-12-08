import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {AWAccountPaymentConfigValues,AWAccountLimitDecimal,AWAccountLimitGroups,accountConfigLiveHelpers} from '../account-config-live-helpers.mjs';

function context(){
  const calls=[],saved=[];
  const ctx=vm.createContext({
    AWEl:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(value=>value!==false&&value!==null&&value!==undefined)}),
    hl:function OriginalInput(){},Vn:function OriginalForm(){},
    ie:async(path,payload)=>{calls.push({path,payload:JSON.parse(JSON.stringify(payload))});return {ok:true};},
    calls,saved
  });
  vm.runInContext(accountConfigLiveHelpers.map(fn=>fn.toString()).join('\n'),ctx);
  return ctx;
}
function nodes(node){if(typeof node!=='object'||node===null)return [];return [node,...(node.children||[]).flatMap(nodes)];}
const detail={user:{role:'agent',public_id:100200},operation_limits:{max_balance:'1234567',max_deposit:'0',max_withdrawal:null},credit_facility:{capacity:'99999999',outstanding:'88888888',available:'11111111'}};

test('Configs reads only the verified mode and boolean EPOS fields',()=>{
  assert.deepEqual(AWAccountPaymentConfigValues({mode:'standard',epos_enabled:false}),{mode:'standard',eposEnabled:false,p2pEnabled:null});
  assert.deepEqual(AWAccountPaymentConfigValues({mode:'epos',epos_enabled:true}),{mode:'epos',eposEnabled:true,p2pEnabled:null});
  assert.deepEqual(AWAccountPaymentConfigValues({model:'EPOS',epos_enabled:'true',p2p_enabled:true}),{mode:null,eposEnabled:null,p2pEnabled:null});
});

test('non-Owner Configs renders both radios and checkboxes disabled, distinguishing unknown from false',()=>{
  const ctx=context(),view=ctx.AWPaymentConfigs({data:{mode:'epos',epos_enabled:false}}),inputs=nodes(view).filter(node=>node.type==='input');
  assert.deepEqual(inputs.map(node=>node.props['aria-label']),['Standard','P2P/Epos','EPOS','P2P Transfer']);
  assert.ok(inputs.every(node=>node.props.disabled===true&&node.props.readOnly===true));
  assert.deepEqual(inputs.map(node=>node.props.checked),[false,true,false,false]);
  assert.equal(inputs[2].props['aria-checked'],false);assert.equal(inputs[3].props['aria-checked'],'mixed');
  const element={};inputs[3].props.ref(element);assert.equal(element.indeterminate,true);
  assert.ok(nodes(view).every(node=>!node.props.onChange&&!node.props.onSubmit));
});

test('Limits uses the eight exact reference labels but supports only the three known backend fields',()=>{
  const fields=AWAccountLimitGroups(detail).flatMap(group=>group.fields);
  assert.deepEqual(fields.map(field=>field.label),['Max Positive Credit Line','Max Positive Credit Line SubTree','Max Negative Credit Line','Max Negative Credit Line SubTree','Max Agent Balance','Max Agent Balance SubTree','Max Deposit Amount','Max Withdrawal Amount']);
  assert.deepEqual(fields.filter(field=>field.supported).map(field=>field.source),['max_balance','max_deposit','max_withdrawal']);
  assert.equal(fields.filter(field=>!field.supported).length,5);assert.ok(fields.filter(field=>!field.supported).every(field=>field.value===null));
  assert.equal(fields.find(field=>field.source==='max_balance').value,'12345.67');assert.equal(fields.find(field=>field.source==='max_deposit').value,'0.00');
});

test('Limit decimals preserve exact minor units and reject invalid or unsafe numeric inputs',()=>{
  assert.equal(AWAccountLimitDecimal('9007199254740991'),'90071992547409.91');assert.equal(AWAccountLimitDecimal(0),'0.00');
  for(const invalid of [null,undefined,'',-1,'bad','1.25',9007199254740992])assert.equal(AWAccountLimitDecimal(invalid),null);
});

test('non-Owner Limits is fully read-only and does not infer values from credit facility balances',()=>{
  const ctx=context(),view=ctx.AWAccountLimits({detail,user:{role:'agent'},action:()=>assert.fail('unexpected write'),busy:false,onSaved:()=>assert.fail('unexpected save')}),inputs=nodes(view).filter(node=>node.type==='input');
  assert.equal(inputs.length,8);assert.ok(inputs.every(node=>node.props.disabled===true&&!node.props.name));assert.equal(inputs.filter(node=>node.props.value==='—').length,6);
  assert.ok(!nodes(view).some(node=>node.type===ctx.Vn));assert.ok(!JSON.stringify(view).includes('99999999'));
});

test('Owner editor preserves original Vn/hl contracts and sends only the three original limits',async()=>{
  const ctx=context(),view=ctx.AWAccountLimits({detail,user:{role:'owner'},action:fn=>fn(),busy:false,onSaved:()=>ctx.saved.push(true)}),all=nodes(view),form=all.find(node=>node.type===ctx.Vn),fields=all.filter(node=>node.type===ctx.hl),unavailable=all.filter(node=>node.type==='input');
  assert.ok(form);assert.equal(form.props.label,'Save limits');assert.deepEqual(fields.map(node=>node.props.name),['max_balance','max_deposit','max_withdrawal']);assert.deepEqual(fields.map(node=>node.props.defaultValue),['12345.67','0.00','']);
  assert.equal(unavailable.length,5);assert.ok(unavailable.every(node=>node.props.disabled&&!node.props.name&&node.props.value==='—'));
  await form.props.onSubmit({max_balance:'25000.00',max_deposit:'0',max_withdrawal:''});
  assert.deepEqual(ctx.calls,[{path:'account-limits',payload:{max_balance:'25000.00',max_deposit:'0',max_withdrawal:'',public_id:100200}}]);assert.equal(ctx.saved.length,1);
});

test('a failed Owner action does not refresh saved state, and non-Agent target stays read-only',async()=>{
  const ctx=context(),view=ctx.AWAccountLimits({detail,user:{role:'owner'},action:async()=>null,busy:true,onSaved:()=>assert.fail('failed save refreshed')}),form=nodes(view).find(node=>node.type===ctx.Vn);
  assert.equal(form.props.busy,true);await form.props.onSubmit({max_balance:'1'});assert.equal(ctx.calls.length,0);
  const target=ctx.AWAccountLimits({detail:{...detail,user:{role:'player',public_id:100501}},user:{role:'owner'},action:()=>assert.fail('wrong target write'),onSaved:()=>{}});
  assert.ok(!nodes(target).some(node=>node.type===ctx.Vn));assert.ok(nodes(target).filter(node=>node.type==='input').every(node=>node.props.disabled));
});
