// Presentation-only helpers for the live reference Configs and Limits panels.
// Original j1 exposes `mode` and `epos_enabled`; no verified P2P flag exists.
// Original w1 writes only max_balance/max_deposit/max_withdrawal + public_id.

export function AWAccountPaymentConfigValues(data={}) {
  return {
    mode:['standard','epos'].includes(data.mode)?data.mode:null,
    eposEnabled:typeof data.epos_enabled==='boolean'?data.epos_enabled:null,
    p2pEnabled:null
  };
}

// Use this only in the non-Owner Configs branch of AWPaymentInfo.
// Keep Owner's original j1 component, request contract and editor unchanged.
export function AWPaymentConfigs({data={}}) {
  const values=AWAccountPaymentConfigValues(data);
  const option=(mode,label)=>AWEl('label',{className:'aw-config-radio'},
    AWEl('input',{type:'radio',name:'aw-readonly-payment-mode',checked:values.mode===mode,disabled:true,readOnly:true,'aria-label':label}),
    AWEl('span',null,label),values.mode===null&&AWEl('small',{className:'aw-config-unavailable'},'—'));
  const flag=(label,value)=>AWEl('label',{className:'aw-config-checkbox'},
    AWEl('input',{type:'checkbox',checked:value===true,disabled:true,readOnly:true,'aria-label':label,'aria-checked':value===null?'mixed':value,
      ref:node=>{if(node)node.indeterminate=value===null;}}),
    AWEl('span',null,label),value===null&&AWEl('small',{className:'aw-config-unavailable'},'—'));
  return AWEl('section',{className:'aw-reference-configs','aria-label':'Payment configurations'},
    AWEl('div',{className:'aw-config-mode'},option('standard','Standard')),
    AWEl('div',{className:'aw-config-mode'},option('epos','P2P/Epos'),
      AWEl('div',{className:'aw-config-flags'},flag('EPOS',values.eposEnabled),flag('P2P Transfer',values.p2pEnabled))));
}

export function AWAccountLimitDecimal(value) {
  if(value===null||value===undefined||value==='')return null;
  if(typeof value==='number'&&!Number.isSafeInteger(value))return null;
  if(!/^\d+$/.test(String(value)))return null;
  const minor=BigInt(value);
  return String(minor/100n)+'.'+String(minor%100n).padStart(2,'0');
}

export function AWAccountLimitGroups(detail={}) {
  const limits=detail.operation_limits||{};
  const unknown=(key,label)=>({key,label,source:null,value:null,supported:false});
  const known=(source,label)=>({key:source,label,source,value:AWAccountLimitDecimal(limits[source]),supported:true});
  return [
    {label:'Agents',fields:[
      unknown('positive_credit','Max Positive Credit Line'),
      unknown('positive_credit_subtree','Max Positive Credit Line SubTree'),
      unknown('negative_credit','Max Negative Credit Line'),
      unknown('negative_credit_subtree','Max Negative Credit Line SubTree'),
      known('max_balance','Max Agent Balance'),
      unknown('balance_subtree','Max Agent Balance SubTree')
    ]},
    {label:'EPOS',fields:[known('max_deposit','Max Deposit Amount'),known('max_withdrawal','Max Withdrawal Amount')]}
  ];
}

// Replacement AWAccountLimits. Unsupported reference fields are unnamed,
// disabled and display —, so they cannot enter the existing financial payload.
export function AWAccountLimits({detail,user,action,busy,onSaved}) {
  const canEdit=user.role==='owner'&&['agent','cashier'].includes(detail.user.role);
  const groups=AWAccountLimitGroups(detail);
  const panels=groups.map(group=>AWEl('section',{key:group.label,className:'aw-reference-limit-group','aria-label':group.label+' limits'},
    AWEl('h3',null,group.label),AWEl('div',{className:'aw-reference-limit-fields'},group.fields.map(field=>
      field.supported&&canEdit?AWEl(hl,{key:field.key+':'+field.value,label:field.label,name:field.source,type:'number',min:'0',step:'.01',defaultValue:field.value??'',placeholder:'No account-specific limit'}):
      AWEl('label',{key:field.key,className:'field'},AWEl('span',null,field.label),AWEl('input',{type:'text',value:field.value??'—',disabled:true,readOnly:true,'aria-label':field.label}))
    ))));
  return AWEl('div',{className:'aw-config-panel aw-account-limits aw-reference-limits'},
    AWEl('div',{className:'aw-account-currency'},AWEl('span',null,'ETB')),
    canEdit?AWEl(Vn,{label:'Save limits',busy,onSubmit:async values=>{
      if(await action(()=>ie('account-limits',{...values,public_id:detail.user.public_id})))onSaved();
    }},panels,AWEl('p',{className:'aw-limit-note'},'Limits apply to this Agent’s operations. Leave a field empty for no account-specific cap. Zero disables that operation.')):panels);
}

export const accountConfigLiveHelpers=[AWAccountPaymentConfigValues,AWPaymentConfigs,AWAccountLimitDecimal,AWAccountLimitGroups,AWAccountLimits];

export const accountConfigLiveCss=`
.aw-reference-configs{display:grid;gap:24px;padding:12px 0 20px}.aw-config-mode{display:grid;gap:18px}.aw-config-radio,.aw-config-checkbox{display:flex!important;align-items:center;gap:10px!important;min-height:28px;color:#242335;font-size:14px}.aw-config-radio input,.aw-config-checkbox input{appearance:auto!important;min-height:0!important;min-width:0!important;width:18px!important;height:18px!important;margin:0;padding:0!important;accent-color:#0097c3;opacity:1}.aw-config-flags{display:grid;gap:16px;margin-left:28px}.aw-config-unavailable{margin-left:auto;color:#93909f;font-size:14px}
.aw-reference-limits{padding-bottom:20px}.aw-reference-limits .management-form{padding:0;display:grid;gap:24px}.aw-reference-limit-group{display:grid;gap:14px;margin-top:20px}.aw-reference-limit-group h3{margin:0;color:#0097c3;font-size:15px;font-weight:400}.aw-reference-limit-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 24px}.aw-reference-limit-fields .field{display:grid;gap:8px;min-width:0;color:#93909f;font-size:13px}.aw-reference-limit-fields input{box-sizing:border-box;width:100%;min-width:0;min-height:42px;padding:10px 12px;border:1px solid #ecebf2;border-radius:4px;background:#f7f6fa;color:#302d40;font:inherit}.aw-reference-limit-fields input:disabled{opacity:1;-webkit-text-fill-color:#7d798c}.aw-limit-note{margin:0;color:#898494;font-size:12px;line-height:1.5}
@media(max-width:700px){.aw-reference-limit-fields{grid-template-columns:1fr;gap:16px}.aw-reference-limit-group{gap:16px;margin-top:18px}}
`;
