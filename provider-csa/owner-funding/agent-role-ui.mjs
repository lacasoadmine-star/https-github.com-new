export const ROLE_UI_MARKER='/*nextwin-owner-settings-v1*/';
export const agentRoleCss=`
.app.agent .bottom-sheet:has(.balance-summary){max-height:min(320px,70dvh);overflow:auto}
.app.agent .balance-summary{padding:8px 0 16px;min-width:0}
.app.agent .balance-summary>div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.app.agent .balance-summary span{min-width:0;display:grid;gap:4px}
.app.agent .balance-summary label{font-size:12px;color:#8b8c9c}
.app.agent .balance-summary b{font-size:clamp(14px,4vw,19px);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.sw-work-hours{border:1px solid #e6e7ed;border-radius:12px;padding:12px;margin:16px 0;min-width:0}
.sw-work-hours legend{font-weight:700;padding:0 6px}
.sw-schedule-presets,.sw-schedule-bulk{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}
.sw-schedule-presets button{min-height:44px;padding:8px 12px;background:#edf8fa;border:1px solid #d6e9ed;border-radius:8px;color:#087d90}
.sw-schedule-bulk label{display:grid;gap:5px;flex:1 1 110px;min-width:0}
.sw-schedule-row{display:grid;grid-template-columns:minmax(65px,.8fr) minmax(0,1fr) minmax(0,1fr) 44px;gap:8px;align-items:center;margin:10px 0}
.sw-schedule-row input[type=time],.sw-schedule-bulk input{width:100%;min-width:0;box-sizing:border-box;min-height:44px;padding:8px;font-size:16px}
.sw-schedule-row>label:last-child{display:grid;justify-items:center;gap:3px;font-size:10px}
.sw-schedule-row input[type=checkbox]{width:20px;height:20px}
.sw-payment-readonly{padding:12px 0;min-width:0}.sw-payment-readonly dl{display:grid;grid-template-columns:minmax(90px,1fr) minmax(0,1fr);gap:12px}.sw-payment-readonly dt{color:#8b8c9c}.sw-payment-readonly dd{margin:0;overflow-wrap:anywhere}
.app.agent input,.app.agent select,.app.agent textarea{font-size:16px!important}
.app.agent .modal-backdrop,.app.agent .sheet-backdrop{overscroll-behavior:contain}
@media(max-width:380px){.sw-work-hours{padding:8px}.sw-schedule-row{gap:4px;grid-template-columns:64px minmax(0,1fr) minmax(0,1fr) 34px}.sw-schedule-row>span{font-size:12px}}
`;
export function SWAgentAllowedView(view,user){return user?.role==='owner'||['agents','players','payments','cash-withdrawals','reports','performance-report','product-report','bets','profile'].includes(view);}
export function SWAgentRoleSync({user,view,navigate}){
 m.useEffect(()=>{if(user&&user.role!=='owner'&&!SWAgentAllowedView(view,user))navigate('agents');},[user?.id,user?.role,view]);
 return null;
}
export function SWAgentRoleNav(items,user){return user?.role==='owner'?items:items.filter(item=>['agents','players','payments','cash-withdrawals','reports','performance-report','product-report','bets'].includes(item[0]));}
export function SWAgentSchedule({schedule={}}){
 const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
 const copy=()=>Object.fromEntries(days.map(day=>[day,{open:schedule[day]?.open||'',close:schedule[day]?.close||''}]));
 const [hours,setHours]=m.useState(copy),[opening,setOpening]=m.useState('08:00'),[closing,setClosing]=m.useState('22:00');
 m.useEffect(()=>setHours(copy()),[JSON.stringify(schedule)]);
 const preset=(open,close,weekdays=false)=>setHours(Object.fromEntries(days.map((day,index)=>[day,weekdays&&index>4?{open:'',close:''}:{open,close}])));
 const update=(day,key,value)=>setHours(old=>({...old,[day]:{...old[day],[key]:value}}));
 return a.jsxs('fieldset',{className:'sw-work-hours',children:[
  a.jsx('legend',{children:'Work hours · GMT+3'}),
  a.jsxs('div',{className:'sw-schedule-bulk',children:[a.jsxs('label',{children:['Opening time',a.jsx('input',{type:'time',value:opening,onChange:e=>setOpening(e.target.value)})]}),a.jsxs('label',{children:['Closing time',a.jsx('input',{type:'time',value:closing,onChange:e=>setClosing(e.target.value)})]})]}),
  a.jsxs('div',{className:'sw-schedule-presets',children:[a.jsx('button',{type:'button',onClick:()=>preset(opening,closing),children:'Apply to all days'}),a.jsx('button',{type:'button',onClick:()=>preset(opening,closing,true),children:'Weekdays only'}),a.jsx('button',{type:'button',onClick:()=>preset('00:00','23:59'),children:'All day · 00:00–23:59'}),a.jsx('button',{type:'button',onClick:()=>preset('',''),children:'Close all days'})]}),
  ...days.map(day=>a.jsxs('div',{className:'sw-schedule-row',children:[a.jsx('span',{children:day}),a.jsx('input',{'aria-label':day+' opening time',name:day+'_open',type:'time',value:hours[day].open,onChange:e=>update(day,'open',e.target.value)}),a.jsx('input',{'aria-label':day+' closing time',name:day+'_close',type:'time',value:hours[day].close,onChange:e=>update(day,'close',e.target.value)}),a.jsxs('label',{children:[a.jsx('input',{type:'checkbox','aria-label':day+' closed',checked:!hours[day].open&&!hours[day].close,onChange:e=>setHours(old=>({...old,[day]:e.target.checked?{open:'',close:''}:{open:opening,close:closing}}))}),'Closed']})]},day)),
  a.jsx('small',{children:'Changes are applied only when you select Save payment settings.'})
 ]});
}
export function SWAgentPaymentReadOnly({account}){
 const [data,setData]=m.useState(null),[error,setError]=m.useState('');
 m.useEffect(()=>{let active=true;setData(null);setError('');ie('account-payment-settings?id='+encodeURIComponent(account.id)).then(value=>{if(active)setData(value);}).catch(()=>{if(active)setError('Payment information could not load.');});return()=>{active=false;};},[account.id]);
 const row=(label,value)=>a.jsxs(a.Fragment,{children:[a.jsx('dt',{children:label}),a.jsx('dd',{children:value||'—'})]},label);
 return a.jsxs('section',{className:'sw-payment-readonly',children:[a.jsx('h3',{children:'Payment information'}),a.jsx('p',{children:'Managed by your administrator.'}),error&&a.jsx('p',{role:'alert',children:error}),!data&&!error&&a.jsx('p',{role:'status',children:'Loading payment information…'}),data&&a.jsxs(a.Fragment,{children:[a.jsxs('dl',{children:[row('City',data.city),row('Address',data.address),row('Minimum withdrawal',cc(data.min_amount)+' ETB'),row('Maximum withdrawal',cc(data.max_amount)+' ETB')]}),a.jsx('h4',{children:'Work hours · GMT+3'}),a.jsxs('dl',{children:Object.entries(data.schedule||{}).map(([day,time])=>row(day,time.open&&time.close?time.open+' – '+time.close:'Closed'))}),a.jsx('h4',{children:'Contact'}),...(data.channels||[]).map((contact,index)=>a.jsx('p',{children:contact.channel+': '+contact.contact},index))]})]});
}

export function SWAgentReadOnlyProfile({user}){return a.jsxs('section',{className:'management-page',children:[a.jsx('h1',{children:'Profile'}),a.jsx('p',{children:'Account details are managed by your administrator.'}),a.jsxs('dl',{className:'sw-payment-readonly',children:[['ID',user.public_id],['Username',user.username],['Name',user.name],['Currency','ETB'],['Status',user.status]].map(([label,value])=>a.jsxs('div',{className:'balance-detail',children:[a.jsx('dt',{children:label}),a.jsx('dd',{children:value||'—'})]},label))})]});}

export function patchAgentRoleUi(source){
 if(source.includes(ROLE_UI_MARKER))return source;
 const changes=[
  ['h==="profile"&&a.jsx(lm,{user:d,action:ve,open:Ee})','h==="profile"&&(d.role==="owner"?a.jsx(lm,{user:d,action:ve,open:Ee}):a.jsx(SWAgentReadOnlyProfile,{user:d}))'],
  ['p.kind==="balance"&&a.jsx(SWAgentFinance,{user:d})','p.kind==="balance"&&a.jsx(q1,{user:d})'],
  ['a.jsx(SWAgentFinance,{user:d,compact:true})','d?.role==="owner"&&a.jsx(SWAgentFinance,{user:d,compact:true})'],
  ['items:SWAgentNav([["agent-finance",Yn,"Balance & commission"],...Sl],d)','items:SWAgentRoleNav([["agent-finance",Yn,"Balance & commission"],...Sl],d)'],
  ['["Deposit","Withdraw","Pay Commission","Give Credit"].map(E=>','["Deposit","Withdraw","Pay Commission","Give Credit"].filter(E=>d?.role==="owner"||["Deposit","Withdraw"].includes(E)).map(E=>'],
  ['x==="Payments"&&(f.role==="owner"||f.id===c.id?a.jsx(j1,{account:v.user,user:f,action:d,busy:r}):a.jsx("p",{children:"Payment settings are managed by the account holder."}))','x==="Payments"&&(f.role==="owner"?a.jsx(j1,{account:v.user,user:f,action:d,busy:r}):a.jsx(SWAgentPaymentReadOnly,{account:v.user}))'],
  ['function Je(E){se(null),v(E),y(!1),G(null),window.scrollTo(0,0)}','function Je(E){if(Re&&d&&!SWAgentAllowedView(E,d)){ot("Owner access required.");return}se(null),v(E),y(!1),G(null),window.scrollTo(0,0)}'],
  ['className:Re?"app agent":"app player",children:[','className:Re?"app agent":"app player",children:[Re&&a.jsx(SWAgentRoleSync,{user:d,view:h,navigate:Je}),'],
  ['b1.map(_=>a.jsxs("div",{className:"schedule-row",children:[a.jsx("span",{children:_}),a.jsx("input",{"aria-label":_+" opening time",name:_+"_open",type:"time",defaultValue:r.schedule[_]?.open||""}),a.jsx("span",{children:"–"}),a.jsx("input",{"aria-label":_+" closing time",name:_+"_close",type:"time",defaultValue:r.schedule[_]?.close||""})]},_))','a.jsx(SWAgentSchedule,{schedule:r.schedule})']
 ];
 for(const [from,to] of changes){if(source.split(from).length!==2)throw Error('AGENT_ROLE_UI_SOURCE_CHANGED:'+from.slice(0,65));source=source.replace(from,to);}
 return source+'\n'+[SWAgentAllowedView,SWAgentRoleSync,SWAgentRoleNav,SWAgentSchedule,SWAgentPaymentReadOnly,SWAgentReadOnlyProfile].map(fn=>fn.toString()).join('\n')+'\n'+ROLE_UI_MARKER+'\n';
}
