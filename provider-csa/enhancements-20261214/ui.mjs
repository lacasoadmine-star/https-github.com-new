export function AWDepositWallet({user,action}){
 const meta=AWUseLoad('self-deposit'),[error,setError]=m.useState(''),[result,setResult]=m.useState(null),[busy,setBusy]=m.useState(false),pending=m.useRef(null),lock=m.useRef(false);
 const [selected,setSelected]=m.useState(null),[copied,setCopied]=m.useState(null);
 const statusLabel=row=>({credited:'Approved',pending:'Pending',rejected:'Rejected'})[row.status]||'Pending';
 const history=meta.data?.history??[];
 const viewed=history.find(row=>row.id===selected);
 async function copy(value,id){
  try{await navigator.clipboard.writeText(String(value));setCopied(id);setError('');}
  catch{setError('Select the number and copy it.');}
 }
 async function submit(e){
  e.preventDefault();
  if(lock.current)return;
  lock.current=true;
  setBusy(true);
  setError('');
  const form=new FormData(e.currentTarget);
  const input={purpose:'agent',amount:String(form.get('amount')),receipt:String(form.get('receipt'))};
  try{
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
   const sig=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
   if(pending.current?.sig!==sig){
    let saved;
    try{saved=JSON.parse(sessionStorage.getItem('sw-agent-deposit:'+user.id)||'null');}catch{}
    pending.current=saved?.sig===sig?saved:{sig,key:crypto.randomUUID()};
    try{sessionStorage.setItem('sw-agent-deposit:'+user.id,JSON.stringify(pending.current));}catch{}
   }
   const value=await action(()=>ie('self-deposit',{...input,key:pending.current.key}));
   if(value?.status==='credited')setResult(value);
   else setError('Payment is not confirmed. Check the deposit status below.');
  }catch(e){
   setError(e.message||'Payment is not confirmed. Check the deposit status below.');
  }finally{
   meta.reload();
   lock.current=false;
   setBusy(false);
  }
 }
 return AWEl('section',{className:'sw-finance-page'},AWEl('h1',null,'Deposit Agent Wallet'),
 meta.error&&AWEl('p',{role:'alert'},meta.error),!meta.data&&meta.loading&&AWEl(AWLoading,{}),meta.data&&AWEl(m.Fragment,null,
 AWEl('div',{className:'sw-payment-destination'},AWEl('small',null,'Telebirr · Superwin'),AWEl('strong',null,meta.data.account),AWEl('button',{type:'button',onClick:()=>copy(meta.data.account,'account')},copied==='account'?'Copied':'Copy number'),AWEl('p',null,'10 000 – 10 000 000 ETB')),
 result?AWEl('div',{role:'status',className:'sw-success'},AWEl('h2',null,'Deposit confirmed'),AWEl('strong',null,AWMoney(result.amount_minor)),AWEl('p',null,'Added to your Agent wallet.'),AWEl('button',{onClick:()=>{setResult(null);pending.current=null;}},'New deposit')):
 AWEl('form',{onSubmit:submit,className:'sw-finance-form'},AWEl('label',null,'Paste Telebirr SMS or receipt link',AWEl('textarea',{name:'receipt',required:true,maxLength:4000,rows:5,disabled:busy,autoComplete:'off'})),AWEl('button',{type:'button',disabled:busy,onClick:async e=>{const form=e.currentTarget.form;try{form.elements.receipt.value=await navigator.clipboard.readText();}catch{setError('Tap and hold in the message box, then Paste.');}}},'Paste SMS / link'),AWEl('label',null,'Amount (ETB)',AWEl('input',{name:'amount',type:'number',inputMode:'decimal',min:'10000',max:'10000000',step:'0.01',required:true,disabled:busy})),AWEl('button',{type:'submit',disabled:busy||!meta.data.available,className:'aw-primary'},busy?'Verifying payment…':'Verify and deposit')),
 error&&AWEl('p',{role:'alert'},error),
 AWEl('h2',null,'My deposits'),AWEl('div',{className:'sw-finance-records'},history.map(row=>AWEl('article',{key:row.id},
  AWEl('b',null,AWMoney(row.amount_minor)+' ETB'),AWEl('span',null,statusLabel(row)),
  AWEl('small',null,'Tx ID '+row.reference),AWEl('time',null,AWDisplayDate(row.created_at)),
  AWEl('button',{type:'button','aria-label':'Copy transaction ID '+row.reference,onClick:()=>copy(row.reference,row.id)},copied===row.id?'Copied':'Copy'),
  AWEl('button',{type:'button',onClick:()=>setSelected(row.id)},'View Receipt')))),
 viewed&&AWEl(SWStaffSheet,{title:'View Receipt',onClose:()=>setSelected(null)},AWEl(SRFields,{rows:[
  ['Tx ID',viewed.reference],['Status',statusLabel(viewed)],
  ['Amount',AWMoney(viewed.amount_minor)+' ETB'],['Receiver',meta.data.account],
  [viewed.transaction_date?'Transaction Date':'Submitted',AWDisplayDate(viewed.transaction_date||viewed.created_at)]
 ]}))));
}
export function AWControlCenter({user}){
 const [dates,setDates]=m.useState({from:'',to:''}),[error,setError]=m.useState(''),[notice,setNotice]=m.useState('');
 const p=new URLSearchParams({section:'controls',...dates.from?{from:dates.from+'T00:00:00+03:00'}:{},...dates.to?{to:dates.to+'T23:59:59.999+03:00'}:{}}),read=AWUseLoad('control-center'+(p.size?'?'+p:'')),data=read.data,owner=data?.owner===true;
 const planRead=AWUseLoad(user.role==='owner'?'control-center?section=owner-plan':null),[planError,setPlanError]=m.useState(''),[planBusy,setPlanBusy]=m.useState(false);
 const planLock=m.useRef(false),planRetry=m.useRef(null),ps=planRead.data?.mode==='forecast_only'?planRead.data:null,plan=ps?.plan,calc=ps?.projection;
 async function changePlan(operation,input={}){
  if(planLock.current||!ps||planRead.loading)return;
  const payload={operation,expectedRevision:ps.revision,...input},signature=JSON.stringify(payload);
  if(planRetry.current?.signature!==signature)planRetry.current={signature,key:crypto.randomUUID()};
  planLock.current=true;setPlanBusy(true);setPlanError('');
  try{const result=await ie('control-center?section=owner-plan',{...payload,key:planRetry.current.key});if(!result?.ok)throw Error('Plan not confirmed.');planRetry.current=null;planRead.reload();}
  catch(e){setPlanError(e.message||'Plan not confirmed. Retry same action.');if(e.status===409)planRead.reload();}
  finally{planLock.current=false;setPlanBusy(false);}
 }
 function planSubmit(e){
  e.preventDefault();const f=new FormData(e.currentTarget);
  const minor=k=>{const x=String(f.get(k));if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(x))throw Error('Invalid ETB amount');const[a,b='']=x.split('.');return String(BigInt(a)*100n+BigInt(b.padEnd(2,'0')));};
  const pct=k=>{const x=String(f.get(k));if(!/^\d{1,4}(?:\.\d{1,2})?$/.test(x))throw Error('Invalid percentage');const[a,b='']=x.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));};
  try{const p={period:String(f.get('period')),rounds:Number(f.get('rounds')),winBps:pct('winBps'),lossBps:pct('lossBps'),rtpBps:pct('rtpBps'),feeBps:pct('feeBps')};if(p.winBps+p.lossBps>10000)throw Error('WIN + LOST must not exceed 100%');for(const k of ['betsMinor','profitTargetMinor','winTimeMinor','cashbackMinor','commissionMinor','operatingMinor'])p[k]=minor(k);void changePlan('save',{plan:p});}catch(e){setPlanError(e.message);}
 }
 const etb=v=>v==null?'':String(BigInt(v)/100n)+'.'+String(BigInt(v)%100n).padStart(2,'0');
 const field=(name,label,val,max,step)=>AWEl('label',{key:name},label,AWEl('input',{name,type:'number',min:name==='rounds'?1:0,max,step,required:true,defaultValue:val,disabled:planBusy||planRead.loading}));
 const planSection=owner&&user.role==='owner'&&AWEl('section',{'aria-label':'Owner round and financial planning'},
  AWEl('h2',null,'Owner Round & Financial Planning'),
  AWEl('p',{className:'sw-finance-note'},'Forecast only. Editing this plan does not alter official results, wallets or promotions.'),
  (planError||planRead.error)&&AWEl('p',{role:'alert'},planError||planRead.error),
  !ps&&planRead.loading&&AWEl(AWLoading,{label:'Loading plan'}),
  ps&&AWEl(m.Fragment,null,
   AWEl('p',{role:'status'},'Plan: '+ps.state+' · Revision '+ps.revision),
   AWEl('form',{key:ps.revision,className:'sw-finance-form',onSubmit:planSubmit},
    AWEl('label',null,'Period',AWEl('select',{name:'period',defaultValue:plan?.period||'daily'},...['daily','weekly','monthly'].map(v=>AWEl('option',{key:v,value:v},v)))),
    field('rounds','Total rounds forecast',plan?.rounds??10000,1000000000,1),
    field('winBps','WIN forecast %',plan?plan.winBps/100:50,100,.01),
    field('lossBps','LOST forecast %',plan?plan.lossBps/100:20,100,.01),
    field('rtpBps','RTP forecast %',plan?plan.rtpBps/100:95,1000,.01),
    field('feeBps','Provider fee estimate %',plan?plan.feeBps/100:17,100,.01),
    ...[['betsMinor','Total bets forecast','100000.00'],['profitTargetMinor','Profit target','2150.00'],['winTimeMinor','Win Time budget','1000.00'],['cashbackMinor','Cashback budget','0.00'],['commissionMinor','Commission budget','0.00'],['operatingMinor','Other operating expenses (excludes above)','1000.00']].map(([k,label,d])=>field(k,label+' ETB',etb(plan?.[k])||d,'999999999999.99',.01)),
    AWEl('button',{type:'submit',className:'aw-primary',disabled:planBusy||planRead.loading},planBusy?'Saving…':plan?'Save / Update plan':'Save plan')),
   calc&&AWEl('div',{className:'sw-finance-cards'},...[['WIN forecast rounds',calc.roundsWin],['LOST forecast rounds',calc.roundsLoss],['Other forecast rounds',calc.roundsOther],['Expected payouts ETB',AWMoney(calc.winsMinor)],['GGR ETB',AWMoney(calc.ggrMinor)],['Estimated fee ETB',AWMoney(calc.feeMinor)],['Total expenses ETB',AWMoney(calc.costsMinor)],['Projected profit ETB',AWMoney(calc.profitMinor)],['Forecast status',calc.forecastStatus]].map(([k,v])=>AWEl('article',{key:k},AWEl('small',null,k),AWEl('strong',null,String(v))))),
   plan&&AWEl('div',{className:'sw-finance-filters'},...[['saved','start','Start monitoring'],['stopped','start','Start monitoring'],['monitoring','pause','Pause'],['paused','resume','Resume'],['monitoring','stop','Stop'],['paused','stop','Stop']].filter(([s])=>s===ps.state).map(([,op,label])=>AWEl('button',{key:op,type:'button',disabled:planBusy||planRead.loading,onClick:()=>changePlan(op)},label)),AWEl('button',{type:'button',onClick:planRead.reload,disabled:planBusy},'Refresh plan')),
   AWEl('p',{className:'sw-finance-note'},'Monitoring state is saved; no independent background enforcement or automated payout action is enabled. Compare with the existing official financial report.'),
   AWEl('details',null,AWEl('summary',null,'Plan audit history'),...(ps.history||[]).map(r=>AWEl('p',{key:r.revision},'#'+r.revision+' · '+r.operation+' · '+r.state+' · '+AWDisplayDate(r.updatedAt))))));
 const pending=m.useRef(new Map()),running=m.useRef(new Set()),[working,setWorking]=m.useState({});
 async function write(name,fn){
  if(running.current.has(name))return;
  running.current.add(name);
  setWorking(previous=>({...previous,[name]:true}));
  setError('');setNotice('');
  try{
   const result=await fn();
   if(!result?.ok)throw Error('Change is not confirmed. Retry the same action.');
   pending.current.delete(name);
   read.reload();
   setNotice('Saved.');
  }catch(error){setError(error.message||'Change is not confirmed. Retry the same action.');}
  finally{
   running.current.delete(name);
   setWorking(previous=>({...previous,[name]:false}));
  }
 }
 function keyed(name,value){const text=JSON.stringify(value),old=pending.current.get(name);if(old?.text===text)return old.body;const body={...value,key:crypto.randomUUID()};pending.current.set(name,{text,body});return body;}
 return AWEl('section',{className:'sw-finance-page'},AWEl('h2',null,'Revenue & service controls'),
 AWEl('form',{className:'sw-finance-filters',onSubmit:e=>{e.preventDefault();const f=new FormData(e.currentTarget);setDates({from:String(f.get('from')),to:String(f.get('to'))});}},AWEl('label',null,'From',AWEl('input',{name:'from',type:'date'})),AWEl('label',null,'To',AWEl('input',{name:'to',type:'date'})),AWEl('button',{type:'submit'},'Apply'),AWEl('button',{type:'button',onClick:()=>setDates({from:'1970-01-01',to:''})},'All time'),AWEl('button',{type:'button',onClick:read.reload},'Refresh')),
 (error||read.error)&&AWEl('p',{role:'alert'},error||read.error),notice&&AWEl('p',{role:'status'},notice),read.loading&&!data&&AWEl(AWLoading,{}),data&&AWEl(m.Fragment,null,
 owner&&data.profit&&AWEl('section',{'aria-label':'System profit'},AWEl('p',{className:'sw-finance-note'},AWDisplayDate(data.from)+' – '+AWDisplayDate(data.to)),AWEl('div',{className:'sw-finance-cards'},[['Game debits',data.profit.bets_minor],['Game credits',data.profit.wins_minor],['Game revenue (GGR)',data.profit.ggr_minor],['Earned commission',data.profit.commission_minor],['Recorded costs',data.profit.recorded_costs_minor],['Net after recorded costs',data.profit.net_after_recorded_costs_minor]].map(([label,value])=>AWEl('article',{key:label},AWEl('small',null,label),AWEl('strong',null,AWMoney(value))))),AWEl('p',{className:'sw-finance-note'},data.profit.basis),AWEl('p',{className:'sw-finance-note'},data.profit.provider_fee_status)),
 planSection,
 owner&&data.treasury&&AWEl('section',{'aria-label':'Treasury and profit allocation'},
 AWEl('h2',null,'Treasury'),
 AWEl('div',{className:'sw-finance-cards'},[
  ['Player wallet liability',data.treasury.player_liability_minor],
  ['Reserve target · 35%',data.treasury.reserve_target_minor],
  ['Owner operating balance',data.treasury.owner_balance_minor],
  ['Paid cashback',data.treasury.cashback_minor],
  ['Projected profit share',data.treasury.projected_owner_share_minor],
  ['Projected reinvestment',data.treasury.projected_reinvest_minor]
 ].map(([label,value])=>AWEl('article',{key:label},AWEl('small',null,label),AWEl('strong',null,AWFinanceMoney(value))))),
 AWEl('form',{className:'sw-finance-filters',onSubmit:event=>{
  event.preventDefault();const form=new FormData(event.currentTarget);
  const percentage=Number(form.get('percentage'));
  void write('profit-policy',()=>ie('control-center',keyed('profit-policy',{operation:'profit-policy',percentage})));
 }},AWEl('label',null,'Owner share (%)',AWEl('input',{name:'percentage',type:'number',min:'0',max:'100',step:'1',
  required:true,defaultValue:data.treasury.percentage,key:data.treasury.percentage})),
  AWEl('button',{type:'submit',disabled:working['profit-policy']},working['profit-policy']?'Saving…':'Apply %')),
 data.treasury.defense_mode&&AWEl('p',{role:'status'},'Defense mode · Scheduled Telegram promotions paused.'),
 AWEl('p',{className:'sw-finance-note'},'Projected amounts are limited to recorded surplus and net gaming revenue.')),
 owner&&AWEl('section',null,AWEl('h2',null,'Service permissions'),Object.entries(data.controls||{}).map(([key,value])=>AWEl('div',{key,className:'sw-control-row'},AWEl('span',null,{self_deposit_player:'Player self deposit',self_deposit_agent:'Master / Super Agent self deposit',daily_promotions:'Daily Telegram promotions'}[key]||key),AWEl('button',{type:'button',disabled:working[key]===true,'aria-pressed':value,onClick:()=>write(key,()=>ie('control-center',keyed(key,{operation:'control',action:key,value:!value})))},working[key]?'Saving…':value?'Don’t allow':'Allow')))),
 owner&&AWEl('section',null,AWEl('h2',null,'Telegram channel & group'),AWEl('p',{className:'sw-finance-note'},'Daily images at 18:00 Ethiopia time. Add the existing Superwin bot as an administrator to publish in your channel or group.'),AWEl('form',{className:'sw-finance-form',onSubmit:e=>{e.preventDefault();const f=new FormData(e.currentTarget);void write('telegram',()=>ie('control-center',keyed('telegram',{operation:'telegram',channel:String(f.get('channel')).trim(),group:String(f.get('group')).trim()})));}},AWEl('label',null,'Channel username or chat ID',AWEl('input',{name:'channel',defaultValue:data.telegram?.channel||'',placeholder:'@your_channel',maxLength:40})),AWEl('label',null,'Group username or chat ID',AWEl('input',{name:'group',defaultValue:data.telegram?.group||'',placeholder:'@your_group',maxLength:40})),AWEl('button',{type:'submit',disabled:working.telegram},working.telegram?'Saving…':'Save Telegram links'))),
 owner&&AWEl('section',null,AWEl('h2',null,'Record a cost'),AWEl('form',{className:'sw-finance-form',onSubmit:e=>{e.preventDefault();const f=new FormData(e.currentTarget),value={operation:'expense',amount:String(f.get('amount')),category:String(f.get('category')),description:String(f.get('description'))};void write('expense',()=>ie('control-center',keyed('expense',value)));}},AWEl('label',null,'Category',AWEl('select',{name:'category'},AWEl('option',{value:'provider_fee'},'Provider invoice'),AWEl('option',{value:'operating_cost'},'Operating cost'),AWEl('option',{value:'other'},'Other'))),AWEl('label',null,'Amount (ETB)',AWEl('input',{name:'amount',type:'number',min:'0.01',max:'9999999999',step:'0.01',required:true})),AWEl('label',null,'Description / invoice reference',AWEl('input',{name:'description',required:true,maxLength:300})),AWEl('p',{className:'sw-finance-note'},'An accounting record only; this does not move wallet funds.'),AWEl('button',{type:'submit',disabled:working.expense},working.expense?'Saving…':'Save cost')),AWEl('div',{className:'sw-finance-records'},data.expenses.map(row=>AWEl('article',{key:row.id},AWEl('b',null,row.category.replaceAll('_',' ')),AWEl('span',null,AWMoney(row.amount_minor)),AWEl('small',null,row.description))))),
 owner&&AWEl('section',null,AWEl('h2',null,'Verified deposit activity'),AWEl('div',{className:'sw-finance-records'},data.activity.map(row=>AWEl('article',{key:row.id},AWEl('b',null,row.username+' · '+row.public_id),AWEl('span',null,row.purpose+' · '+AWMoney(row.amount_minor)),AWEl('small',null,row.reference),AWEl('span',null,row.status)))))));
}
export const financeCss=`
.sw-finance-page { max-width: 1100px; margin: 0 auto; padding: 12px; color: #191e2e; }
.sw-finance-page h1 { font-size: 18px; line-height: 24px; margin: 0 0 12px; }
.sw-finance-page h2 { font-size: 15px; line-height: 21px; margin: 14px 0 7px; }
.sw-finance-page label { display: grid; gap: 4px; font-weight: 500; font-size: 13px; }
.sw-finance-form { display: grid; gap: 8px; max-width: 620px; }
.sw-finance-page input,.sw-finance-page textarea,.sw-finance-page select {
 box-sizing: border-box; min-width: 0; width: 100%; min-height: 36px; padding: 6px 8px;
 border: 1px solid #dce2e8; border-radius: 5px; background: #fff; font: inherit; font-size: 16px;
}
.sw-finance-page button {
 min-height: 36px; padding: 6px 10px; border: 1px solid #0c8097; border-radius: 5px;
 color: #09667a; background: #f0fafb; font: inherit; font-size: 13px; cursor: pointer;
}
.sw-finance-page button:disabled { opacity: .62; }
.sw-finance-page button.aw-primary { background: #057d98; color: #fff; }
.sw-payment-destination { display: grid; gap: 5px; padding: 10px; margin: 0 0 12px; max-width: 580px; background: #eef7f9; border-radius: 6px; }
.sw-payment-destination button { justify-self: start; }
.sw-payment-destination p { margin: 0; }
.sw-payment-destination strong { font-size: 18px; letter-spacing: .3px; font-variant-numeric: tabular-nums; }
.sw-finance-cards { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(135px,100%),1fr)); gap: 6px; }
.sw-finance-cards article { min-width: 0; display: grid; gap: 3px; padding: 8px; background: #f7fafc; border: 1px solid #e4e7ed; border-radius: 6px; }
.sw-finance-cards strong { font-size: 14px; line-height: 20px; color: #09667a; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.sw-finance-note { color: #5d6273; font-size: 12px; line-height: 1.45; margin-block: 6px; }
.sw-finance-records { display: grid; gap: 5px; }
.sw-finance-records article { display: flex; flex-wrap: wrap; align-items: baseline; gap: 5px 10px; padding: 8px; border: 1px solid #e5e8ef; border-radius: 5px; overflow-wrap: anywhere; }
.sw-control-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 0; border-bottom: 1px solid #e5e8ef; }
.sw-control-row button { flex-shrink: 0; }
.sw-finance-filters { display: flex; align-items: end; flex-wrap: wrap; gap: 7px; margin: 8px 0; }
.sw-finance-filters label { flex: 1 1 130px; max-width: 210px; }
.sw-success { padding: 12px; background: #eafbf0; border: 1px solid #a0d7b4; border-radius: 6px; }
.om-directory-filters,.om-directory-counts { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin: 8px 0; }
.om-directory-counts { font-size: 12px; font-variant-numeric: tabular-nums; }
.om-directory-filters select { min-height: 36px; font: inherit; padding: 3px 7px; }
@media(max-width:699px) {
 .sw-finance-page { padding: 10px; }
 .sw-finance-page button { min-height: 40px; }
 .sw-finance-cards strong { font-size: 13px; }
}
`;


