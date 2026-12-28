// Inject into both existing React workspaces. The server still checks each
// session, actor, requested tier, target, balance and request ID independently.
function AgentManagement({creation,user,refresh}){
 const h=AWEl,owner=user.role==='owner',rights=creation.data;
 const [opened,show]=m.useState(false),[list,setList]=m.useState([]),[next,more]=m.useState(null);
 const [query,search]=m.useState(''),[selected,select]=m.useState(null),[mode,choose]=m.useState('');
 const [msg,note]=m.useState(''),[busy,wait]=m.useState(false),[uncertain,retry]=m.useState(false);
 const lock=m.useRef(false),pending=m.useRef(null);
 const [register,registerAdmin]=m.useState(false);
 if(!rights?.agent_management||rights.actor?.id!==user.id)return null;
 const cash=n=>(BigInt(n)/100n)+'.'+String(BigInt(n)%100n).padStart(2,'0');
 const minor=s=>{
  if(!/^\d{1,11}(\.\d{1,2})?$/.test(s))throw Error('INVALID_AMOUNT');
  const [whole,fraction='']=s.split('.');
  return String(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')));
 };
 const button=(label,fn,disabled=false)=>h('button',{type:'button',disabled:busy||disabled,onClick:fn},label);
 async function load(q='',after='0'){
  if(lock.current)return;
  lock.current=true;wait(true);note('');select(null);choose('');search(q);
  try{
   const result=await ie('agent-creation',{action:'directory',q,after});
   if(!Array.isArray(result.accounts))throw Error();
   setList(result.accounts);more(result.next);if(!result.accounts.length)note('No active agents found.');
  }catch{setList([]);more(null);note('Could not load agents. Refresh and try again.')}
  finally{lock.current=false;wait(false)}
 }
 function close(){
  if(lock.current)return;
  if(uncertain&&!confirm('This request is unconfirmed. Check the account history before sending a new request. Close anyway?'))return;
  pending.current=null;retry(false);show(false);select(null);choose('');note('');setList([]);more(null);
 }
 const row=selected;
 const messages={deposit:'Deposit',credit:'Set credit line',rates:'Commission rates',pay:'Pay commission',registration:row?.registration?'Disable agent creation':'Allow agent creation'};
 async function save(event){
  event.preventDefault();if(lock.current)return;
  const data=new FormData(event.currentTarget);
  lock.current=true;wait(true);note('');
  try{
   if(!pending.current){
    const b={action:mode,request_id:crypto.randomUUID(),public_id:row.public_id,username:row.username};
    if(mode==='registration')b.allowed=!row.registration;
    if(mode==='deposit')b.amount=minor(data.get('amount'));
    if(mode==='credit'){b.previous=row.capacity;b.limit=minor(data.get('limit'))}
    if(mode==='rates'){b.deposit=Number(minor(data.get('deposit')));b.withdrawal=Number(minor(data.get('withdrawal')));b.policy=row.policy}
    if(mode==='pay')b.amount=row.pending;
    pending.current=b;
   }
   const b=pending.current,result=await ie('agent-creation',b);
   if(!result?.ok||result.request_id!==b.request_id||result.public_id!==row.public_id)throw Error();
   pending.current=null;retry(false);note(messages[mode]+' · '+row.username+' · Completed');
   choose('done');creation.reload();void refresh();
  }catch(e){
   if(!pending.current||[400,401,403,404,409].includes(e.status)){
    retry(false);pending.current=null;
    const errors={INSUFFICIENT_BALANCE:'Insufficient wallet balance.',CREDIT_IN_USE:'The limit must cover used credit.',AGENT_TRANSFER_LIMIT:'Maximum deposit is 1,000,000 ETB.',ACCOUNT_LIMIT:'The account limit would be exceeded.',INVALID_AMOUNT:'Enter a valid amount with up to two decimal places.'};
    note(errors[e.message]||(e.status===403?'Access denied.':e.status===409?'The account changed. Reload the agent.':'Check the amount and try again.'));
   }else{retry(true);note('Unconfirmed. Retry this same request or check the account history.')}
  }finally{lock.current=false;wait(false)}
 }
 const field=(name,label,value,max)=>h('label',null,label,h('input',{type:'number',inputMode:'decimal',min:name==='amount'?'0.01':'0',step:'0.01',name,required:true,defaultValue:value,max}));
 const back=()=>{choose('');note('')};
 return h('div',{className:'am-open'},
  button(owner?'Agent access & finance':'Manage all agents',()=>{show(true);void load()}),
  owner&&rights.allowed_tiers?.includes('super_admin')&&button('Create Super Admin',()=>registerAdmin(true)),
  register&&owner&&h(SWStaffSheet,{title:'Create Super Admin',busy,onClose:()=>registerAdmin(false)},
   h(AWCreateAgent,{capabilities:{...rights,allowed_tiers:['super_admin']},onBusyChange:wait,onClose:()=>registerAdmin(false),onCreated:()=>{creation.reload();return refresh()}})),
  opened&&h(SWStaffSheet,{title:mode&&mode!=='done'?messages[mode]:'Agent management',busy,onClose:close},
   h('div',{className:'am-body'},
    row&&h('strong',null,row.username,' · ',row.public_id,' · ',AWAgentTier(row.tier)),
    msg&&h('p',{role:'status'},msg),
    !row?h(m.Fragment,null,
     h('form',{className:'am-find',onSubmit:e=>{e.preventDefault();void load(new FormData(e.currentTarget).get('q'))}},
      h('input',{type:'search',name:'q',placeholder:'Username or Agent ID','aria-label':'Username or Agent ID',maxLength:60,defaultValue:query}),
      h('button',{disabled:busy},'Search')),
     busy?h(AWLoading,{}):list.map(r=>h('button',{key:r.public_id,type:'button',onClick:()=>{select(r);note('')}},
      h('b',null,r.username,' · ',r.public_id),h('small',null,AWAgentTier(r.tier)))),
     next&&button('Next agents',()=>load(query,next))):
    mode==='done'?button('Done',close):!mode?h(m.Fragment,null,
     h('p',null,'Credit line ',cash(row.capacity),' ETB · Used ',cash(row.used),' ETB'),
     h('p',null,'Commission ',row.deposit_bps/100,'% / ',row.withdrawal_bps/100,'% · Pending ',cash(row.pending),' ETB'),
     ...['deposit','credit','rates','pay',...(owner&&['master_agent','super_agent','agent'].includes(row.tier)?['registration']:[])].map(key=>
      h('button',{key,type:'button',disabled:key==='pay'&&row.pending==='0',onClick:()=>choose(key)},messages[key])),
     button('Back to agents',()=>load(query))):
    h('form',{onSubmit:save},h('fieldset',{disabled:busy||uncertain},
     mode==='deposit'&&field('amount','Deposit from my balance (ETB)',undefined,owner?10000000000:1000000),
     mode==='pay'&&h('p',null,'Pay all pending commission from my balance · ',cash(row.pending),' ETB'),
     mode==='credit'&&h(m.Fragment,null,h('p',null,'Used credit · ',cash(row.used),' ETB. Increases use your balance. Reductions return unused credit to the original funder.'),field('limit','New credit line (ETB)',cash(row.capacity),owner?10000000000:1000000)),
     mode==='rates'&&h(m.Fragment,null,h('p',null,'New rates apply to future transactions.'),field('deposit','Deposit (%)',row.deposit_bps/100,100),field('withdrawal','Withdrawal (%)',row.withdrawal_bps/100,100)),
     mode==='registration'&&h('p',null,'Existing accounts and their parent agents stay unchanged.'),
     h('label',null,h('input',{type:'checkbox',required:true}),' Confirm for ',row.username,' · ',row.public_id)),
     h('button',{disabled:busy,type:'submit'},busy?'Saving…':uncertain?'Retry same request':messages[mode]),
     !uncertain&&button('Back',back)))));
}
const style=`
.am-open{display:flex;gap:8px;flex-wrap:wrap;padding:8px 12px}.am-open>button,.am-body button{cursor:pointer;background:#007e98;color:white;border:0;border-radius:8px;min-height:44px;font:inherit;padding:10px 14px}
.am-body{display:grid;gap:10px;padding:12px 16px 24px;overflow:auto;max-height:72dvh;overflow-wrap:anywhere;color:#1b2030}
.am-body fieldset,.am-body form{margin:0;min-width:0;display:grid;gap:12px;padding:0;border:0}
.am-body .am-find{grid-template-columns:minmax(0,1fr) auto}
.am-body input:not([type=checkbox]){display:block;box-sizing:border-box;width:100%;min-width:0;border-radius:7px;border:1px solid #c6ced8;padding:10px;min-height:44px;font-size:16px;color:#171727;background:white}
.am-body input[type=checkbox]{accent-color:#007e98;width:18px;height:18px}
.am-body button:disabled{opacity:.55}.am-body p{margin:4px 0}.am-body small{display:block}.am-body button:has(small){text-align:left;background:#eff4f8;color:#1b2030}
`;
export function applyAccess(source){
 if(source.includes('function AgentManagement('))return source;
 function replace(from,to,count=1){
  if(source.split(from).length!==count+1)throw Error('Agent workspace changed: '+from);
  source=source.replaceAll(from,()=>to);
 }
 replace("owner:'Owner',master_agent:'Master Agent'","owner:'Owner',super_admin:'Super Admin',master_agent:'Master Agent'");
 const tierMap='const tierById=new Map((creation.data?.agent_tiers||[]).map(row=>[row.id,row.tier]));';
 replace(tierMap,tierMap+`
  m.useEffect(()=>{
   if(user.role!=='agent')return;
   const update=()=>{if(!document.hidden)creation.reload()};
   const timer=setInterval(update,60000);
   document.addEventListener('visibilitychange',update);
   return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update)};
  },[user.id,user.role]);`,2);
 // A Super Admin works in the existing agent list and account menu. Keep
 // player onboarding and the legacy cash operations off this tier's screen.
 replace("const canCreatePlayer=user.role==='agent'&&", "const canCreatePlayer=creation.data?.actor?.tier!=='super_admin'&&user.role==='agent'&&",2);
 replace("entries.splice(3,0,['players','Players',[]]);","if(creation.data?.actor?.tier==='super_admin')entries.splice(1);else entries.splice(3,0,['players','Players',[]]);");
 replace("button('Deposit and withdrawal',money,", "creation.data?.actor?.tier!=='super_admin'&&button('Deposit and withdrawal',money,");
 replace("view=route.view==='agent-wallet-deposit'&&", "view=creation.data?.actor?.tier==='super_admin'&&!['agents','permissions','network','profile'].includes(route.view)?'agents':route.view==='agent-wallet-deposit'&&");
 const anchor="AWEl('main',{className:'agent-main aw-main'},";
 const insert="view==='agents'&&!currentAccount&&AWEl(AgentManagement,{creation,user,refresh}),";
 replace(anchor,anchor+insert,2);
 // Preserve player onboarding independently of the Create Agent menu.
 replace("const create=creation.data?.can_create_agents||canCreatePlayer;","const create=creation.data?.can_create_agents;");
 replace("create&&button('Create',","!create&&canCreatePlayer&&button('Create Player',()=>open('create-player'),'Player'),create&&button('Create',");
 replace("(canCreatePlayer||creation.data?.can_create_agents)&&AWEl('button'", "canCreatePlayer&&!creation.data?.can_create_agents&&AWEl('button',{type:'button','aria-label':'Create Player',onClick:()=>setSheet({kind:'create-player'})},'Player'),creation.data?.can_create_agents&&AWEl('button'");
 return source+'\n'+AgentManagement.toString()+'\n{const s=document.createElement("style");s.textContent='+JSON.stringify(style)+';document.head.append(s)}\n';
}
