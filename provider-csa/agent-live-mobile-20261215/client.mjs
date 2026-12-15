// Runs only inside the authenticated Agent workspace. All mutations use the existing controllers.
export function SWAgentFrame({user,view,groups,wide,setWide,expanded,setExpanded,navigate,setSheet,creation,canCreatePlayer}) {
 const h=AWEl,icon=(name,size=22)=>h(AWIcon,{name,size});
 const [popup,show]=m.useState(null),[mobile,resize]=m.useState(()=>matchMedia('(max-width:699px)').matches);
 const rail=m.useRef(null),menu=m.useRef(null),timer=m.useRef(null),trigger=m.useRef(null);
 const notifications=AWUseLoad(mobile?null:'notifications');
 const count=Array.isArray(notifications.data)?notifications.data.filter(x=>!x.read_at).length:0;
 const close=()=>{clearTimeout(timer.current);show(null)};
 const dismiss=()=>{close();if(mobile)setWide(false)};
 const go=id=>{dismiss();navigate(id)};
 const open=kind=>{dismiss();setSheet({kind})};
 const button=(label,fn,children,props={})=>h('button',{type:'button','aria-label':label,onClick:fn,...props},children);
 m.useEffect(()=>{
  const mq=matchMedia('(max-width:699px)');
  const change=()=>{close();setWide(false);resize(mq.matches)};
  mq.addEventListener('change',change);
  return ()=>{clearTimeout(timer.current);mq.removeEventListener('change',change)};
 },[]);
 m.useEffect(()=>{
  const outside=e=>{if(!menu.current?.contains(e.target)&&!rail.current?.contains(e.target))close()};
  const esc=e=>{if(e.key==='Escape'&&(popup||(mobile&&wide))){dismiss();trigger.current?.focus()}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',esc);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',esc)};
 },[mobile,wide,popup]);
 m.useEffect(()=>{close();if(mobile)setWide(false)},[view]);
 m.useEffect(()=>{
  if(!wide||!mobile)return;
  const el=rail.current;el?.querySelector('.aw-drawer-close')?.focus({preventScroll:true});
  const trap=e=>{if(e.key!=='Tab')return;const buttons=Array.from(el.querySelectorAll('button')).filter(b=>b.offsetWidth&&!b.disabled);
   const start=buttons[0],end=buttons.at(-1);
   if(e.shiftKey&&e.target===start){e.preventDefault();end.focus()}else if(!e.shiftKey&&e.target===end){e.preventDefault();start.focus()}};
  el?.addEventListener('keydown',trap);return ()=>el?.removeEventListener('keydown',trap);
 },[mobile,wide]);
 // Preserve the existing review desk for authorized staff. The API is authoritative.
 const reviews=user.can_review===true||user.can_withdraw===true||user.permissions?.can_review===true||user.permissions?.can_withdraw===true;
 const entries=groups.map(([key,label,g,items])=>[key,label,items.filter(([id])=>id!=='payment-reviews'||reviews)]);
 entries.splice(3,0,['players','Players',[]]);
 const fly=(target,key)=>{if(wide||mobile)return;clearTimeout(timer.current);const r=target.getBoundingClientRect();
  trigger.current=target;show({key,top:Math.min(r.top,innerHeight-160)})};
 const leave=()=>{clearTimeout(timer.current);timer.current=setTimeout(()=>show(null),140)};
 const links=items=>items.map(([id,text])=>button(text,()=>go(id),text,{key:id,className:'aw-rail-child'+(id===view?' selected':''),'aria-current':id===view?'page':undefined}));
 const nav=entries.map(([key,label,items])=>{
  const selected=key===view||items.some(([id])=>id===view);
  const active=items.length>0&&(wide?!!expanded[key]:popup?.key===key);
  return h(m.Fragment,{key},button(label,e=>{
   if(!items.length)return go(key);
   if(!wide&&!mobile)return fly(e.currentTarget,key);
   setExpanded(old=>({...old,[key]:!old[key]}))
  },[h(AWPermissionIcon,{group:key==='system'?'Agents':label}),wide&&h('span',null,label),wide&&!!items.length&&h('small',{className:active?'is-open':''},icon('down',18))],{
   className:'aw-rail-group'+(selected?' selected':''),'aria-expanded':items.length?active:undefined,
   onMouseEnter:e=>items.length?fly(e.currentTarget,key):close(),onMouseLeave:leave
  }),wide&&active&&links(items))
 });
 const money=e=>{
  if(mobile)return open('money');
  const r=e.currentTarget.getBoundingClientRect();
  trigger.current=e.currentTarget;show(popup?.key==='money'?null:{key:'money',right:Math.max(12,innerWidth-r.right-26)})
 };
 const create=creation.data?.can_create_agents||canCreatePlayer;
 return h(m.Fragment,null,
  mobile&&wide&&button('Close menu',dismiss,null,{className:'aw-mobile-scrim',tabIndex:-1}),
  h('aside',{ref:rail,className:'aw-rail','aria-label':'Agent System navigation','aria-hidden':mobile&&!wide,inert:mobile&&!wide?'':undefined},
   mobile&&button('Close menu',dismiss,icon('close',23),{className:'aw-drawer-close'}),
   button('Superwin Agent System',()=>go('agents'),h(AWLogo,{}),{className:'aw-brand'}),
   h('nav',null,nav),h('footer',null,wide&&h(AMMenuClock,null),!mobile&&button(wide?'Collapse navigation':'Expand navigation',()=>{close();setWide(!wide)},icon(wide?'collapse':'expand',20)))),
  popup&&h('div',{ref:menu,className:'sw-fly'+(popup.key==='money'?' sw-money':''),onMouseEnter:()=>clearTimeout(timer.current),onMouseLeave:popup.key==='money'?undefined:leave,
   style:popup.key==='money'?{right:popup.right}:{top:popup.top}},popup.key==='money'?
   h(SWMoneyMenu,{user,creation,open}):
   links(entries.find(([key])=>key===popup.key)?.[2]||[])),
  h('header',{className:'aw-header'},
   mobile&&button('Open navigation',e=>{trigger.current=e.currentTarget;setWide(true)},icon('menu'),{className:'aw-mobile-menu','aria-expanded':wide}),
   h('div',{className:'aw-header-actions'},
    create&&button('Create',()=>open(creation.data?.can_create_agents?'create-menu':'create-player'),[icon('plus',17),'Create'],{className:'aw-create-trigger'}),
    button('Balance',()=>open('balance'),[icon('wallet'),!mobile&&h('b',null,'ETB'),!mobile&&icon('down-small',18)],{className:'aw-balance'}),
    button('Deposit and withdrawal',money,icon('transfer',24),{'aria-expanded':popup?.key==='money'}),
    !mobile&&button('Notifications',()=>open('notifications'),[icon('notification',24),count>0&&h('sup',null,count)],{className:'sw-notify'}),
    button('Account menu',()=>open('menu'),[h('span',{className:'aw-avatar','aria-hidden':true},mobile?h('b',null,(user.username||'').slice(0,2).toUpperCase()):icon('profile',24)),
      !mobile&&h('span',null,h('strong',null,user.username),h('small',null,'ID: '+AWText(user.public_id))),!mobile&&icon('down-small',18)],{className:'aw-account-menu'})
   )))
}
// Read the authenticated wallet, never derive spendable funds from commissions.
export function SWFinanceFields(row) {
 const minor=k=>/^-?\d+$/.test(String(row?.[k]))?BigInt(row[k]):null;
 const due=minor('credit_outstanding_minor');
 return [['Balance',minor('balance_minor')],['Credit',due===null?null:-due],['Credit Line',minor('credit_capacity_minor')]]
}
export function SWOwnWallet({user,mode='balance'}) {
 const h=AWEl,load=AWUseLoad('management-finance?summary=1');
 const data=load.data, wallet=data?.actor?.id===user.id&&data.actor.role==='agent'&&data.currency==='ETB'&&data.moneyUnit==='MINOR'?data.self:null;
 SWRefreshFinance(load.reload);
 if(load.error||(!load.loading&&!wallet))return h('div',{role:'alert'},load.error||'Wallet unavailable',h('button',{type:'button',onClick:load.reload},'Refresh'));
 if(!wallet)return h(AWLoading,{});
 const figures=SWFinanceFields(wallet);
 const show=fields=>h('dl',{className:'sw-wallet-values'},fields.map(([label,value])=>h('div',{key:label},h('dt',null,label),h('dd',null,SRMoney(value)))));
 const summary=h('section',{className:'sw-wallet-card'},h('strong',null,'ETB'),show(figures));
 if(mode==='balance')return summary;
 if(mode==='preview')return h('div',{className:'sw-wallet-preview'},h(SRFields,{grid:true,rows:[['Currency','ETB'],...figures.map(([name,value])=>[name,SRMoney(value)])]}));
 if(mode==='totals')return h('div',{className:'sw-wallet-totals'},h(SRFields,{grid:true,rows:[['Currency','ETB'],...figures.map(([name,value])=>[name,SRMoney(value)])]}));
 if(mode==='account')return h(AWFinanceCards,{wallet});
 return null
}
// Agent sessions can inspect the two payment modes. Settlement and credit
// allocation remain in the existing Owner controls. No submission path here.
export function SWOwnerPaymentView({mode,close}){
 const h=AWEl,pay=mode==='pay-commission',[cash,setCash]=m.useState(false),[credit,setCredit]=m.useState(false);
 const option=(text,value)=>h('label',{className:cash===value?'selected':''},h('input',{type:'radio',name:'transactionSource',checked:cash===value,onChange:()=>setCash(value)}),text);
 const source=(text,value)=>h('label',null,h('input',{type:'radio',name:'paymentSource',checked:credit===value,onChange:()=>setCredit(value)}),text);
 return h('div',{className:'sw-to-agent sw-managed'},
  h('div',{className:'simple-form'},
   pay&&h('div',{className:'sw-source-options'},option('By Cash',true),option('Cashless',false)),
   pay&&!cash&&h('fieldset',null,h('legend',null,'PaymentSource *'),source('From Balance',false),source('From Credit',true)),
   h(Ne,{label:'Agent*'},h('select',{disabled:true,title:'Owner access required.'},h('option',null,'Select Agent'))),
   h(Ne,{label:'Amount to Send (Br) *'},h('input',{placeholder:'Enter Amount',disabled:true})),
   h(Ne,{label:'Notes'},h('textarea',{name:'notes',placeholder:'Enter Notes',disabled:true})),
   h('button',{type:'button',className:'cancel-link',onClick:close},'Cancel'),
   h('div',{className:'sheet-footer'},h('button',{type:'button',disabled:true,className:'teal',title:'Owner access required.'},'Transfer'))))
}
export function SWRefreshFinance(reload){
 const callback=m.useRef(reload);callback.current=reload;
 m.useEffect(()=>{
  let last=Date.now();
  const refresh=()=>{if(!document.hidden&&Date.now()-last>=15000){last=Date.now();callback.current()}};
  const id=setInterval(refresh,60000);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{clearInterval(id);document.removeEventListener('visibilitychange',refresh)};
 },[])
}
export function SWMoneyChoices(user,creation) {
 const choices=[];
 if(AWPlayerPaymentAllowed(user,'deposit')||user.permissions?.deposit_agents===true||['master_agent','super_agent'].includes(creation.data?.actor?.tier))choices.push(['Deposit','deposit-target']);
 if(AWPlayerPaymentAllowed(user,'withdraw')||user.permissions?.withdraw_agents===true)choices.push(['Withdraw','withdraw-target']);
 return [...choices,['Pay Commission','pay-commission'],['Give Credit','give-credit']]
}
export function SWMoneyMenu({user,creation,open}) {
 return SWMoneyChoices(user,creation).map(([label,kind])=>AWEl('button',{key:kind,type:'button',onClick:()=>open(kind)},label))
}
export function SWCommissionRows(data,user) {
 if(user.role!=='agent'||!user.id||!Array.isArray(data?.daily))return [];
 return data.daily.filter(row=>row.agent_id===user.id).map(row=>{
  const source=[Number(row.deposit_minor)>0?'Deposit':'',Number(row.withdrawal_minor)>0?'Withdrawal':''].filter(Boolean).join(' / ');
  return {...row,source:row.source||source||null,commission_name:row.commission_name||row.name||null}
 })
}
// The existing Owner report can have many account pages. Fail closed on a
// changed session, invalid money fields or an incomplete pagination chain.
export async function SWCentralFigures(actor,day,read,active=()=>true) {
 if(actor?.role!=='owner'||!actor.id||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Owner access required.');
 const sums={balance_minor:0n,credit_outstanding_minor:0n,credit_capacity_minor:0n,commission_pending_minor:0n,commission_paid_minor:0n,commission_period_minor:0n};
 let cursor='0';const seen=new Set();
 do{
  const page=await read('management-finance?from='+day+'&to='+day+'&after='+cursor);
  if(!active())return null;
  if(page.owner!==true||page.actor?.role!=='owner'||page.actor.id!==actor.id||page.currency!=='ETB'||page.moneyUnit!=='MINOR'||!Array.isArray(page.accounts))throw Error('Financial report unavailable.');
  for(const row of page.accounts){
   if(row.role!=='agent')continue;
   if(!row.id||seen.has(row.id))throw Error('Account list changed. Refresh the report.');
   seen.add(row.id);
   for(const k of Object.keys(sums)){
    if(!/^-?\d+$/.test(String(row[k])))throw Error('Financial report incomplete.');
    sums[k]+=BigInt(row[k])
   }
  }
  if(page.next===null)break;
  if(!/^\d+$/.test(String(page.next))||BigInt(page.next)<=BigInt(cursor))throw Error('Financial report incomplete.');
  cursor=page.next;
 }while(active());
 return active()?sums:null
}
export function SWCentralReport({actor}){
 const [result,setResult]=m.useState(null),[rev,refresh]=m.useState(0);
 SWRefreshFinance(()=>refresh(n=>n+1));
 m.useEffect(()=>{
  let live=true;
  const day=AWPaymentPresetRange('Today').from.slice(0,10);
  SWCentralFigures(actor,day,ie,()=>live).then(values=>{if(live)setResult({values,day,actor:actor.id})}).catch(()=>{if(live)setResult({error:true})});
  return ()=>{live=false}
 },[actor.id,rev]);
 if(result?.error)return AWEl('p',{role:'alert'},'Financial report unavailable.');
 if(!result||result.actor!==actor.id)return AWEl(AWLoading,{});
 const v=result.values;
 return AWEl(SRFields,{grid:true,rows:[...SWFinanceFields(v).map(([k,n])=>[k,SRMoney(n)]),['Commission · '+result.day,SRMoney(v.commission_period_minor)],['Pending commission',SRMoney(v.commission_pending_minor)],['Paid commission',SRMoney(v.commission_paid_minor)]]})
}
export function SWAgentTargets({sheet,user,creation,setSheet,navigate,close}) {
 const h=AWEl,deposit=sheet.kind==='deposit-target',operation=deposit?'deposit':'withdraw';
 const item=(label,name,fn)=>h('button',{type:'button',onClick:fn},h(AWIcon,{name,size:32}),label);
 return h(m.Fragment,null,h('div',{className:'sw-targets'},
  user.permissions?.[operation+'_agents']===true&&item(deposit?'To Agent':'From Agent','agent',()=>setSheet({kind:deposit?'agent-transfer':'agent-withdraw'})),
  AWPlayerPaymentAllowed(user,operation)&&item(deposit?'To Player':'From Player','player',()=>setSheet({kind:deposit?'deposit':'player-withdraw'})),
  deposit&&['master_agent','super_agent'].includes(creation.data?.actor?.tier)&&item('Deposit Agent Wallet','wallet',()=>navigate('agent-wallet-deposit'))),
  h('footer',{className:'sw-cancel'},h('button',{type:'button',onClick:close},'Cancel')))
}
export function SWDirectoryFilters({value,onApply,onClose,records}){
 const h=AWEl,[draft,edit]=m.useState({...value});
 const change=key=>e=>edit(old=>({...old,[key]:e.target.type==='checkbox'?e.target.checked:e.target.value}));
 const field=(key,label,placeholder)=>h('label',null,label,h('input',{value:draft[key]||'',placeholder,onChange:change(key)}));
 const range=(key,label)=>h('fieldset',null,h('legend',null,label),h('div',{className:'sw-period'},['from','to'].map((side,i)=>{
  const name=key?key+'_'+side:side;
  return h('input',{key:name,type:'date',value:draft[name]||'',min:i?draft[key?key+'_from':'from']:undefined,
   'aria-label':label+(i?' To':' From'),onChange:change(name)})})));
 const list=(key,label,placeholder,values)=>h('label',null,label,h('select',{value:draft[key]||'',onChange:change(key)},h('option',{value:''},placeholder),
  [...new Set(values.filter(Boolean))].map(v=>h('option',{key:v,value:v},String(v).replace(/^./,s=>s.toUpperCase())))));
 const enabled=AWFilterCount(draft)>0,dirty=JSON.stringify(draft)!==JSON.stringify(value);
 return h(SWStaffSheet,{title:'Filters',onClose},h('form',{className:'aw-filter-form sw-directory',onSubmit:e=>{e.preventDefault();onApply(draft);onClose()}},
  range('','Registration Date'),range('login','Last Login Date'),
  list('status','Status','All',records.map(r=>r.status)),list('state','State','All',records.map(r=>r.state??r.status)),
  field('email','Email','Enter Email'),field('parent','Belongs To','Enter Belongs To'),list('country','Country','Select Country',records.map(r=>r.country)),
  h('label',{className:'sw-check'},h('input',{type:'checkbox',checked:!!draft.deleted,onChange:change('deleted')}),'Include Deleted Users'),
  h('footer',null,h('button',{type:'button',disabled:!enabled,onClick:()=>edit({})},'Reset'),h('button',{type:'submit',className:'teal',disabled:!dirty},'Apply'))))
}

// This helper has no write arguments. Retrying it can only issue a GET.
export async function SWOperationsRead(path,read=ie){
 if(path!=='operations'&&path!=='agent-payment-history')throw Error('Unexpected report');
 try{return await read(path)}
 catch(error){
  if(![500,502,503,504].includes(error?.status))throw error;
  await new Promise(done=>setTimeout(done,350+Math.floor(Math.random()*250)));
  return read(path)
 }
}

// Keep the existing server lookup for recipients outside the loaded directory.
export function SWAgentTransfer({accounts,user,busy,onCancel,notify,onTransfer,operation}) {
 const h=AWEl,[manual,lookup]=m.useState(false),[key]=m.useState(()=>crypto.randomUUID());
 const [error,setError]=m.useState(''),pending=m.useRef(null),active=m.useRef(false);
 m.useEffect(()=>{active.current=true;return ()=>{active.current=false}},[]);
 if(user.role!=='agent'||user.permissions?.[operation+'_agents']!==true)return null;
 if(manual)return h(am,{operation,targetRole:'agent',allowCreditLine:false,user,busy,onCancel,notify,onTransfer});
 const eligible=accounts.filter(row=>row.id!==user.id&&['agent','cashier'].includes(row.role)&&row.username&&row.status==='active');
 async function submit(values){
  setError('');
  const agent=eligible.find(row=>row.id===values.agent);
  if(!agent)return setError('Select Agent');
  const payload={recipient:agent.username,amount:values.amount,notes:values.notes||'',funding:'balance',key};
  if(pending.current&&JSON.stringify(pending.current)!==JSON.stringify(payload))return setError('The previous transfer is unconfirmed. Retry the same Agent, amount and notes before changing it.');
  try{
   const match=await ie('lookup?q='+encodeURIComponent(agent.username));
   if(!active.current)return;
   if(!agent.public_id||match.role!==agent.role||match.username!==agent.username||String(match.public_id)!==String(agent.public_id)||match.status!=='active')return setError('Select an assigned agent account');
   pending.current=payload;
   await onTransfer(payload);
  }catch(e){setError(e.message)}
 }
 return h('div',{className:'sw-to-agent'},
  error&&h('p',{role:'alert'},error),
  h(Ct,{busy,button:operation==='withdraw'?'Withdraw':'Transfer',onSubmit:submit},
   h('fieldset',null,h('legend',null,'Source *'),
    h('label',null,h('input',{type:'radio',checked:true,readOnly:true}),'From Balance'),
    h('label',null,h('input',{type:'radio',disabled:true}),'From Credit'),
    h('label',null,h('input',{type:'checkbox',disabled:true}),'Pay Debt')),
   h(Ne,{label:'Agent*'},h('select',{name:'agent',required:true,defaultValue:'',onChange:e=>{if(e.target.value===':find'){active.current=false;lookup(true)}}},
    h('option',{value:'',disabled:true},'Select Agent'),eligible.map(row=>h('option',{value:row.id,key:row.id},row.username+' · '+row.public_id)),h('option',{value:':find'},'Agent ID / Username'))),
   h(Ne,{label:'Amount to Send (Br) *',name:'amount',type:'number',min:'0.01',step:'0.01',required:true,placeholder:'Enter Amount'}),
   h(Ne,{label:'Notes'},h('textarea',{name:'notes',placeholder:'Enter Notes'})),
   h('button',{type:'button',className:'cancel-link',onClick:onCancel},'Cancel')))
}
