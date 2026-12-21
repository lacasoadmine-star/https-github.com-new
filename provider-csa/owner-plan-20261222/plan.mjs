// Serialized into the private, identity-checked Owner panel only.
export function SWPlanModel(){
 const money=x=>{if(!/^-?\d+$/.test(String(x)) || (typeof x==='number'&&!Number.isSafeInteger(x)))throw Error('Missing ledger amount');return BigInt(x)};
 const div=(a,b)=>a<0n?-div(-a,b):(a+b/2n)/b;
 const ratio=(a,b)=>b>0n?div(a*10000n,b):null;
 const rate=x=>{if(!/^\d{1,3}(\.\d{1,2})?$/.test(String(x)))throw Error('Use 0–100 with up to two decimals');const n=BigInt(Math.round(Number(x)*100));if(n>10000n)throw Error('Maximum 100%');return n};
 const settings={target:'56.38',deposit:'8',withdrawal:'5',low:'10',high:'15',threshold:'500000'};
 function forecast(s,d,w,g){
  const b=money(s.threshold)*100n;
  if(b<0n||b>100000000000000n)throw Error('Check GGR threshold');
  const charge=(x,key)=>div(x*rate(s[key]),10000n);
  const target=charge(d,'target'),dc=charge(d,'deposit'),wc=charge(w,'withdrawal');
  const base=g>0n?g:0n, gc=charge(base>b?b:base,'low')+charge(base>b?base-b:0n,'high');
  return {target,out:d-target,gap:d-w-target,dc,wc,gc};
 }
 function actual(f,c,id){
  if(![f,c].every(x=>x?.owner===true&&x.actor?.role==='owner'&&x.actor.id===id&&x.currency==='ETB')||f.moneyUnit!=='MINOR'||Date.parse(f.from)!==Date.parse(c.from)||Date.parse(f.to)!==Date.parse(c.to))throw Error('Check report scope');
  const p=f.profit,t=c.profit;
  const d=money(t.player_deposits_minor),w=money(t.player_payouts_minor),bets=money(p.bets_minor),wins=money(p.returns_minor),adj=money(p.adjustments_minor),g=money(p.ggr_minor);
  const comm=money(p.commission_minor),cost=money(p.recorded_costs_minor),cashback=money(t.cashback_minor),net=g-comm-cost-cashback;
  if(g!==bets-wins+adj||g!==money(t.ggr_minor)||net!==money(t.net_after_recorded_costs_minor)||comm!==money(t.commission_minor)||cost!==money(t.recorded_costs_minor))throw Error('Ledger changed. Refresh for a matched report.');
  return {d,w,bets,wins,adj,g,comm,cost,cashback,net,balance:money(c.treasury.player_liability_minor),rtp:ratio(wins,bets)};
 }
 function period(end,mode){
  if(!/^\d{4}-\d\d-\d\d$/.test(end))throw Error('Select a date');
  const date=new Date(end+'T00:00:00Z');
  if(date.toISOString().slice(0,10)!==end)throw Error('Invalid date');
  if(mode==='week')date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
  if(mode==='month')date.setUTCDate(1);
  return date.toISOString().slice(0,10);
 }
 return {money,ratio,forecast,actual,settings,period};
}

export function SWPlan({user}){
 const h=AWEl,[open,toggle]=m.useState(false);
 if(user?.role!=='owner'||!user.id)return null;
 return h('div',{className:'sw-plan'},h('button',{type:'button','aria-expanded':open,onClick:()=>toggle(!open)},open?'Close finance plan':'Finance plan · deposits, commissions & RTP'),open&&h(SWPlanView,{key:user.id,user}));
}

export function SWPlanView({user}){
 const h=AWEl,M=SWPlanModel(),D=SWReviewModel(),today=D.day(),F=x=>D.format(x),pct=x=>x===null?'—':D.format(x,'%');
 const [end,date]=m.useState(today),[mode,select]=m.useState('month'),[scope,group]=m.useState('agents'),[page,turn]=m.useState(1);
 const [saved,set]=m.useState(null),[edit,draft]=m.useState(null),[status,say]=m.useState(''),[busy,lock]=m.useState(false);
 const [version,refresh]=m.useState(0),queue=m.useRef(Promise.resolve()),[query,search]=m.useState(''),[q,filter]=m.useState('');
 const api='/assets/agent-reference-v2134.js?panel=finance-plan-v1';
 const btn=(label,fn,disabled=false)=>h('button',{type:'button',onClick:fn,disabled},label);
 const pairs=list=>h('dl',null,list.map(([a,b])=>h('div',{key:a},h('dt',null,a),h('dd',null,b))));
 const from=M.period(end,mode),dates=new URLSearchParams({from,to:end}),bounds=new URLSearchParams({from:from+'T00:00:00+03:00',to:end+'T23:59:59.999+03:00'});
 const finance=SWReviewRead('management-finance?'+dates,queue);
 const controls=SWReviewRead('control-center?section=controls&'+bounds,queue);
 const accounts=SWReviewRead('owner/performance?'+new URLSearchParams({from,to:end,scope,page:String(page),size:'10',q}),queue);
 const endpoint=async body=>{
  const r=await fetch(api,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{'X-Owner-Plan':'1',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  if(!r.ok)throw Error(r.status===409?'Plan changed elsewhere. Reload saved plan.':'Unable to verify saved plan.');
  const v=await r.json();if(v.owner!==user.id)throw Error('Session changed');return v;
 };
 m.useEffect(()=>{let live=true;set(null);draft(null);say('Loading plan…');
  endpoint().then(v=>{if(live){set(v);draft(v.plan||M.settings);say(v.plan?'Saved plan · '+v.at:'Example rates · not saved')}}).catch(e=>{if(live)say(e.message)});
  return ()=>{live=false};
 },[version,user.id]);
 async function save(){
  lock(true);
  try{M.forecast(edit,0n,0n,0n);const v=await endpoint({revision:saved.revision,plan:edit,owner:user.id});set(v);draft(v.plan);say('Saved plan · '+v.at)}
  catch(e){say(e.message)}finally{lock(false)}
 }
 const labels={target:'Net deposits target %',deposit:'Deposit fee %',withdrawal:'Withdrawal fee %',low:'GGR first tier %',high:'GGR excess %',threshold:'GGR threshold · whole ETB'};
 let report=null;
 if(finance.data&&controls.data&&!finance.error&&!controls.error){
  try{
   const {d,w,bets,wins,adj,g,comm,cost,cashback,net,balance,rtp}=M.actual(finance.data,controls.data,user.id);
   let preview;
   if(edit)try{
    const x=M.forecast(edit,d,w,g);
    preview=pairs([['Target net deposits',F(x.target)],['Implied withdrawals',F(x.out)],['Actual net deposits − target',F(x.gap)],['Deposit fee estimate',F(x.dc)],['Withdrawal fee estimate',F(x.wc)],['Combined payment fees',F(x.dc+x.wc)],['Separate GGR estimate',F(x.gc)]]);
   }catch(e){preview=h('p',{role:'alert'},e.message)}
   report=h('div',null,h('h3',null,'All players · ETB'),pairs([['Deposits',F(d)],['Withdrawals',F(w)],['Net deposits',F(d-w)],['Net deposits / deposits',pct(M.ratio(d-w,d))],['Withdrawals / deposits',pct(M.ratio(w,d))],['Current player balances',F(balance)],['Stakes',F(bets)],['Game payouts',F(wins)],['Posted RTP',pct(rtp)],['Refund & rollback adjustments',F(adj)],['Player net (+ win / − loss)',F(-g)],['House GGR',F(g)],['Earned commission',F(comm)],['Cashback',F(cashback)],['Recorded costs',F(cost)],['Net after recorded costs',F(net)]]),
    h('p',null,'RTP = posted payouts / stakes. Adjustments enter GGR separately. Current balances remain owed to players. Net excludes unrecorded costs.'),
    h('h3',null,'Planning only · selected period'),preview);
  }catch(e){report=h('p',{role:'alert'},e.message)}
 }
 const a=accounts.error?null:accounts.data;
 return h('section',{'aria-label':'Owner finance planning'},
  h('style',null,'.sw-plan{padding:12px 0;color:inherit}.sw-plan section{padding:14px;background:#fff;color:#142340;border:1px solid #b5cadd;border-radius:14px;margin:8px 0}.sw-plan dl,.sw-plan .inputs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(185px,100%),1fr));gap:9px}.sw-plan dl div{padding:10px;background:#edf5fb;border-radius:9px;overflow-wrap:anywhere}.sw-plan dd{margin:4px 0;font-weight:700;font-variant-numeric:tabular-nums}.sw-plan label{display:block;font-size:13px}.sw-plan button,.sw-plan input{max-width:100%;margin:4px 3px;padding:9px;border:1px solid #7793af;border-radius:7px;background:white;color:#173759}.sw-plan button:disabled{background:#164863;color:white;opacity:1}.sw-plan .inputs input{width:95%}.sw-plan p{line-height:1.5}.sw-plan table{white-space:nowrap}.sw-plan td,.sw-plan th{padding:8px}'),
  h('h2',null,'Finance plan & results'),h('p',null,from+' – '+end+' · Ethiopia time · through selected date'),
  ...['day','week','month'].map((k,i)=>btn(['Daily','Week from Monday','Month to date'][i],()=>{select(k);turn(1)},mode===k)),
  h('label',null,'Through ',h('input',{type:'date',value:end,max:today,onChange:e=>{const v=e.target.value;if(v&&v<=today){date(v);turn(1)}}})),
  btn('Refresh totals',()=>{finance.reload();controls.reload();accounts.reload()}),
  report||h('p',null,finance.error||controls.error?'Ledger unavailable. Refresh totals.':'Reading ledger…'),
  h('p',null,'One planning assumption for all agents and players. GGR tiers apply progressively to positive period GGR. Estimates never change payouts, wallet balances, credit or booked commissions.'),
  edit&&h('div',{className:'inputs'},Object.entries(labels).map(([k,label])=>h('label',{key:k},label,h('input',{inputMode:'decimal',value:edit[k],disabled:busy,onChange:e=>{draft({...edit,[k]:e.target.value});say('Unsaved preview')}})))),
  h('p',{role:'status'},status),btn('Save owner plan',save,!edit||busy),btn('Reload saved plan',()=>refresh(version+1),busy),
  h('h3',null,'Payment detail · ETB'),...['agents','players'].map(k=>btn(k==='agents'?'Agents':'Players',()=>{group(k);turn(1);filter('');search('')},scope===k)),
  h('form',{onSubmit:e=>{e.preventDefault();filter(query.trim());turn(1)}},h('input',{'aria-label':'Username or ID',maxLength:80,placeholder:'Username or ID',value:query,onChange:e=>search(e.target.value)}),h('button',{type:'submit'},'Search')),
  a?.currency==='ETB'&&Array.isArray(a.rows)?h('div',null,h('div',{style:{overflowX:'auto'}},h('table',null,
   h('thead',null,h('tr',null,...['Account','Deposits #','Deposits','Withdrawals #','Withdrawals','Net deposits','Target net','Gap'].map(x=>h('th',{key:x},x)))),
   h('tbody',null,a.rows.map(r=>{try{
    const d=M.money(r.deposit_amount),w=M.money(r.withdrawal_amount);let x;try{if(edit)x=M.forecast(edit,d,w,0n)}catch{}
    return h('tr',{key:r.id},...[r.username+' · '+r.public_id,r.deposit_count,F(d),r.withdrawal_count,F(w),F(d-w),x?F(x.target):'—',x?F(x.gap):'—'].map((v,i)=>h('td',{key:i},v)));
   }catch{return h('tr',{key:r.id},h('td',{colSpan:8},'Amounts unavailable'))}})))),
   btn('Previous',()=>turn(page-1),page===1),' '+page+' / '+Math.max(1,Math.ceil(Number(a.total)/10))+' ',btn('Next',()=>turn(page+1),page*10>=Number(a.total)))
   :h('p',null,accounts.error?'Payment list unavailable':'Reading payments…'));
}
