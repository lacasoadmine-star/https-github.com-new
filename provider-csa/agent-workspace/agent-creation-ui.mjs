// The server returns the actor's allowed subordinate types. Client labels and
// form fields never confer permission, choose a different parent or fund wallets.
export function AWAgentTier(value){
 return ({owner:'Owner',master_agent:'Master Agent',super_agent:'Super Agent',agent:'Agent',sub_agent:'Sub-Agent'})[value]||AWText(value);
}

export function AWCreateAgent({capabilities,onCreated,onClose,onBusyChange}){
 const [error,setError]=m.useState(''),[submitting,setSubmitting]=m.useState(false),[visible,setVisible]=m.useState(false),[receipt,setReceipt]=m.useState(null),[uncertain,setUncertain]=m.useState(false),lock=m.useRef(false),pending=m.useRef(null);
 const allowed=capabilities?.allowed_tiers||[];
 async function submit(event){
  event.preventDefault();if(lock.current||!capabilities?.can_create_agents)return;
  const form=event.currentTarget,values=Object.fromEntries(new FormData(form));
  if(!pending.current){
   if(values.password!==values.password_repeat){setError('Passwords do not match.');return;}
   pending.current={request_id:crypto.randomUUID(),username:values.username,name:values.name,password:values.password,tier:values.tier,currency:'ETB',phone:values.phone||'',country:values.country||'',address:values.address||''};
  }
  lock.current=true;setSubmitting(true);onBusyChange?.(true);setError('');
  try{
   const result=await ie('agent-creation',pending.current);
   if(!result?.ok||!result.account?.id)throw Error('Account creation is unconfirmed. Retry the same request.');
   pending.current=null;setUncertain(false);form.reset();setReceipt(result);await onCreated(result.account);
  }catch(e){
   if(e.status>=400&&e.status<500){pending.current=null;setUncertain(false);}else setUncertain(true);
   const messages={USERNAME_ALREADY_USED:'This username is already used.',AGENT_HIERARCHY_FORBIDDEN:'This Agent level is no longer available to your account.',PASSWORD_MUST_BE_12_TO_128_CHARACTERS:'Use a password with 12 to 128 characters.',INVALID_AGENT_USERNAME:'Use 3 to 40 letters, numbers, dots, underscores or hyphens.',AGENT_NAME_REQUIRED:'Enter the Agent name.'};
   setError(messages[e.message]||'Account creation could not be confirmed. Retry the same request.');
  }finally{lock.current=false;setSubmitting(false);onBusyChange?.(false);}
 }
 if(receipt)return AWEl('section',{className:'aw-agent-created',role:'status'},
  AWEl('span',{className:'aw-create-success','aria-hidden':true},'✓'),AWEl('h3',null,'Agent created'),
  AWEl(SRFields,{rows:[['Agent ID',receipt.account.public_id],['Username',receipt.account.username],['Agent Level',AWAgentTier(receipt.account.tier)],['Belongs To',receipt.parent.username],['Currency','ETB']]}),
  AWEl('button',{type:'button',className:'teal',onClick:onClose},'Done'));
 return AWEl('form',{className:'aw-create-agent',onSubmit:submit},
  AWEl('p',{className:'aw-create-parent'},'Belongs To ',AWEl('strong',null,capabilities?.actor?.username)),
  error&&AWEl('p',{className:'aw-error',role:'alert'},error),
  AWEl('fieldset',{disabled:submitting||uncertain},
   AWEl('label',null,'Agent Level *',AWEl('select',{name:'tier',required:true,defaultValue:allowed[0]},allowed.map(tier=>AWEl('option',{key:tier,value:tier},AWAgentTier(tier))))),
   AWEl('label',null,'Username *',AWEl('input',{name:'username',required:true,minLength:3,maxLength:40,pattern:'[a-zA-Z0-9_.-]{3,40}',autoComplete:'off',autoCapitalize:'none',spellCheck:false})),
   AWEl('label',null,'Name *',AWEl('input',{name:'name',required:true,maxLength:80,autoComplete:'off'})),
   AWEl('label',null,'Password *',AWEl('input',{name:'password',type:visible?'text':'password',required:true,minLength:12,maxLength:128,autoComplete:'new-password'})),
   AWEl('label',null,'Confirm Password *',AWEl('input',{name:'password_repeat',type:visible?'text':'password',required:true,minLength:12,maxLength:128,autoComplete:'new-password'})),
   AWEl('label',{className:'aw-create-password-toggle'},AWEl('input',{type:'checkbox',checked:visible,onChange:event=>setVisible(event.target.checked)}),'Show passwords'),
   AWEl('label',null,'Phone',AWEl('input',{name:'phone',type:'tel',maxLength:30,autoComplete:'off'})),
   AWEl('label',null,'Country',AWEl('input',{name:'country',maxLength:50,autoComplete:'off'})),
   AWEl('label',null,'Address',AWEl('textarea',{name:'address',maxLength:400,rows:2})),
   AWEl('label',null,'Currency',AWEl('input',{value:'ETB',readOnly:true,disabled:true}))),
  AWEl('footer',null,AWEl('button',{type:'button',disabled:submitting,onClick:onClose},'Cancel'),AWEl('button',{type:'submit',className:'teal',disabled:submitting||!allowed.length},submitting?'Creating…':uncertain?'Retry':'Create Agent')));
}

export const agentCreationCss=`
.app.agent.aw-app .aw-header-actions>.aw-create-trigger{width:auto;min-width:0;display:flex;align-items:center;gap:6px;color:#009bbd;background:#122638;border:0;border-radius:8px;min-height:44px;padding:10px 18px;font-weight:500;font-size:16px;white-space:nowrap;transition:background .16s,transform .16s}
.aw-header .aw-create-trigger:hover{background:#193449}.aw-header .aw-create-trigger:active{transform:scale(.96)}
.aw-create-trigger:focus-visible,.aw-create-agent :focus-visible{outline:2px solid #009fc0;outline-offset:3px}
.aw-create-trigger svg{width:22px;height:22px}.aw-create-agent{padding:0 16px 16px}.aw-create-agent fieldset{border:0;margin:0;padding:0;display:grid;gap:16px}
.aw-create-agent label{display:grid;gap:8px;color:#4a4a60;font-weight:500;font-size:14px}.aw-create-agent input:not([type=checkbox]),.aw-create-agent select,.aw-create-agent textarea{box-sizing:border-box;width:100%;min-width:0;border:1px solid transparent;border-radius:8px;background:#f5f5f9;padding:12px 14px;min-height:44px;color:#191927;font:inherit;font-size:16px}
.aw-create-agent .aw-create-password-toggle{display:flex;align-items:center;gap:10px}.aw-create-agent input[type=checkbox]{width:20px;height:20px;accent-color:#009fc0}.aw-create-parent{color:#77788e}.aw-create-parent strong{color:#171727}
.aw-create-agent footer{display:flex;justify-content:flex-end;gap:16px;padding-top:22px;background:#fff}.aw-create-agent footer button,.aw-agent-created>button{min-height:44px;min-width:100px;border-radius:8px;padding:12px 18px;border:0;cursor:pointer}.aw-create-agent footer .teal,.aw-agent-created>.teal{background:#009fc0;color:white;font-weight:500}.aw-create-agent button:disabled{opacity:.6;cursor:default}
.aw-agent-created{padding:0 16px 20px}.aw-create-success{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:#e0f7f1;color:#00b38e;font-size:26px;margin:0 auto 12px}.aw-agent-created h3{text-align:center}
dialog.sw-staff-sheet:has(.aw-create-agent):not(.sw-closing),dialog.sw-staff-sheet:has(.aw-agent-created):not(.sw-closing){animation:aw-create-enter .2s ease-out}dialog.sw-staff-sheet::backdrop{animation:aw-create-backdrop .2s ease-out}
@keyframes aw-create-enter{from{transform:translateY(22px);opacity:.5}to{transform:translateY(0);opacity:1}}@keyframes aw-create-backdrop{from{opacity:0}to{opacity:1}}
@media(max-width:699px){.app.agent.aw-app .aw-header-actions>.aw-create-trigger{min-height:40px;padding:8px 12px;font-size:16px}.aw-header-actions{gap:8px!important}.aw-header .aw-create-trigger svg{width:20px;height:20px}.aw-header-actions>[aria-label=Notifications]{display:none}.aw-create-agent{padding:0 16px 20px}}
@media(prefers-reduced-motion:reduce){.aw-create-trigger,dialog.sw-staff-sheet,dialog.sw-staff-sheet::backdrop{animation:none!important;transition:none!important}}
`;
