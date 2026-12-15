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
 const canFund=['master_agent','super_agent'].includes(creation.data?.actor?.tier);
 const canDeposit=canFund||user.permissions?.deposit_agents===true||AWPlayerPaymentAllowed(user,'deposit');
 const canWithdraw=user.permissions?.withdraw_agents===true||AWPlayerPaymentAllowed(user,'withdraw');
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
   [canDeposit&&button('Deposit',()=>open('deposit-target'),'Deposit'),canWithdraw&&button('Withdraw',()=>open('withdraw-target'),'Withdraw')]:
   links(entries.find(([key])=>key===popup.key)?.[2]||[])),
  h('header',{className:'aw-header'},
   mobile&&button('Open navigation',e=>{trigger.current=e.currentTarget;setWide(true)},icon('menu'),{className:'aw-mobile-menu','aria-expanded':wide}),
   h('div',{className:'aw-header-actions'},
    create&&button('Create',()=>open(creation.data?.can_create_agents?'create-menu':'create-player'),[icon('plus',17),'Create'],{className:'aw-create-trigger'}),
    button('Balance',()=>open('balance'),[icon('wallet'),!mobile&&h('b',null,'ETB'),!mobile&&icon('down-small',18)],{className:'aw-balance'}),
    (canDeposit||canWithdraw)&&button('Deposit and withdrawal',money,icon('transfer',24),{'aria-expanded':popup?.key==='money'}),
    !mobile&&button('Notifications',()=>open('notifications'),[icon('notification',24),count>0&&h('sup',null,count)],{className:'sw-notify'}),
    button('Account menu',()=>open('menu'),[h('span',{className:'aw-avatar','aria-hidden':true},mobile?h('b',null,(user.username||'').slice(0,2).toUpperCase()):icon('profile',24)),
      !mobile&&h('span',null,h('strong',null,user.username),h('small',null,'ID: '+AWText(user.public_id))),!mobile&&icon('down-small',18)],{className:'aw-account-menu'})
   )))
}
export function SWAgentTotals({rows}) {
 const h=AWEl,[state,update]=m.useState(null);
 const ids=JSON.stringify(rows.map(r=>String(r.id)).sort());
 m.useEffect(()=>{
  if(!rows.length)return;
  let live=true;
  const load=async()=>{
   const wanted=new Set(JSON.parse(ids)),values=[];
   let cursor='';
   try{
    do {
     const path=wanted.size===1?'?account_id='+encodeURIComponent([...wanted][0]):cursor?'?after='+encodeURIComponent(cursor):'';
     const data=await ie('management-finance'+path);
     if(!live)return;
     for(const row of data.accounts||[])if(wanted.delete(String(row.id)))values.push(row);
     if(!data.next||!wanted.size||BigInt(data.next)<=BigInt(cursor||'0'))break;
     cursor=data.next;
    }while(live);
    if(live)update({ids,values:wanted.size?null:values});
   }catch(e){if(live)update({ids,error:e.message})}
  };
  void load();return ()=>{live=false};
 },[ids,rows.map(r=>r.balance).join(',')]);
 if(!rows.length)return h(AWEmpty,{});
 if(state?.ids!==ids)return h(AWLoading,{});
 if(state.error)return h('p',{role:'alert'},state.error);
 const values=state.values||[{}];
 const sum=(key,sign=1n)=>values.every(row=>/^-?\d+$/.test(String(row[key])))?SRMoney(values.reduce((n,row)=>n+sign*BigInt(row[key]),0n)):null;
 const fields=[['Currency','ETB'],['Balance',sum('balance_minor')],['Credit',sum('credit_outstanding_minor',-1n)],['Credit Line',sum('credit_capacity_minor')]];
 return h('dl',{className:'sw-figures'},fields.map(([k,v])=>h('div',{key:k},h('dt',null,k),h('dd',null,v??'—'))))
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
