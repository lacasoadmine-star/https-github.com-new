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
 function scoped(x,id){
  if(x?.owner!==true||x.actor?.role!=='owner'||x.actor.id!==id||x.currency!=='ETB')throw Error('Check report scope');
 }
 function posted(f,id){
  scoped(f,id);if(f.moneyUnit!=='MINOR')throw Error('Check currency unit');
  const p=f.profit,bets=money(p.bets_minor),wins=money(p.returns_minor),adj=money(p.adjustments_minor),g=money(p.ggr_minor);
  if(g!==bets-wins+adj)throw Error('Unmatched game ledger');
  return {bets,wins,adj,g,rtp:ratio(wins,bets)};
 }
 function results(c,id){
  scoped(c,id);
  const t=c.profit,d=money(t.player_deposits_minor),w=money(t.player_payouts_minor),g=money(t.ggr_minor);
  const comm=money(t.commission_minor),cost=money(t.recorded_costs_minor),cashback=money(t.cashback_minor),net=g-comm-cost-cashback;
  if(net!==money(t.net_after_recorded_costs_minor))throw Error('Unmatched costs');
  return {d,w,g,comm,cost,cashback,net,balance:money(c.treasury.player_liability_minor)};
 }
 function actual(f,c,id){
  const game=posted(f,id),ledger=results(c,id);
  if(Date.parse(f.from)!==Date.parse(c.from)||Date.parse(f.to)!==Date.parse(c.to)||game.g!==ledger.g||ledger.comm!==money(f.profit.commission_minor)||ledger.cost!==money(f.profit.recorded_costs_minor))throw Error('Independent snapshots');
  return {...game,...ledger};
 }
 function period(end,mode){
  if(!/^\d{4}-\d\d-\d\d$/.test(end))throw Error('Select a date');
  const date=new Date(end+'T00:00:00Z');
  if(date.toISOString().slice(0,10)!==end)throw Error('Invalid date');
  if(mode==='week')date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
  if(mode==='month')date.setUTCDate(1);
  return date.toISOString().slice(0,10);
 }
 return {money,ratio,forecast,actual,results,posted,settings,period};
}

export function SWPlan({user}){
 const h=AWEl,[open,toggle]=m.useState(false);
 if(user?.role!=='owner'||!user.id)return null;
 return h('div',{className:'sw-plan'},h('button',{type:'button','aria-expanded':open,onClick:()=>toggle(!open)},open?'Close finance plan':'Finance plan · deposits, commissions & RTP'),open&&h(SWPlanView,{key:user.id,user}));
}

export function SWPlanView({user}){
 const h=AWEl,M=SWPlanModel(),D=SWReviewModel(),today=D.day(),F=x=>D.format(x),pct=x=>x===null?'—':D.format(x,'%');
 const [end,date]=m.useState(today),[mode,select]=m.useState('day'),[scope,group]=m.useState('agents'),[page,turn]=m.useState(1);
 const [saved,set]=m.useState(null),[edit,draft]=m.useState(null),[status,say]=m.useState(''),[busy,lock]=m.useState(false);
 const [version,refresh]=m.useState(0),queue=m.useRef(Promise.resolve()),[query,search]=m.useState(''),[q,filter]=m.useState('');
 const api='/assets/agent-reference-v2134.js?panel=finance-plan-v1';
 const btn=(label,fn,disabled=false)=>h('button',{type:'button',onClick:fn,disabled},label);
 const pairs=list=>h('dl',null,list.map(([a,b])=>h('div',{key:a},h('dt',null,a),h('dd',null,b))));
 const from=M.period(end,mode);
 const controls=SWPlanRead('controls',from,end,queue,user.id);

 const accounts=SWReviewRead('owner/performance?'+new URLSearchParams({from,to:end,scope,page:String(page),size:'10',q}),queue);
 const finance=SWPlanRead('finance',from,end,queue,user.id);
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
 let report=null,games=null;
 if(finance.data&&!finance.error)try{
  const {bets,wins,adj,rtp}=M.posted(finance.data,user.id);
  let matched=false;
  if(controls.data&&!controls.error)try{M.actual(finance.data,controls.data,user.id);matched=true}catch{}
  games=h('div',null,h('h3',null,'Posted games · ETB'),
   pairs([['Stakes',F(bets)],['Game payouts',F(wins)],['Refund & rollback adjustments',F(adj)],['Posted RTP',pct(rtp)]]),
   h('p',null,'RTP = posted payouts / stakes. '+(matched?'Game totals reconcile with the financial report.':'Separate ledger snapshot. These figures are not used to calculate net profit.')));
 }catch{games=h('p',null,'Game ledger unavailable')}

 if(controls.data&&!controls.error){
  try{
   const {d,w,g,comm,cost,cashback,net,balance}=M.results(controls.data,user.id);
   let preview;
   if(edit)try{
    const x=M.forecast(edit,d,w,g);
    preview=pairs([['Target net deposits',F(x.target)],['Implied withdrawals',F(x.out)],['Actual net deposits − target',F(x.gap)],['Deposit fee estimate',F(x.dc)],['Withdrawal fee estimate',F(x.wc)],['Combined payment fees',F(x.dc+x.wc)],['Separate GGR estimate',F(x.gc)]]);
   }catch(e){preview=h('p',{role:'alert'},e.message)}
   report=h('div',null,h('h3',null,'All players · ETB'),pairs([['Deposits',F(d)],['Withdrawals',F(w)],['Net deposits',F(d-w)],['Net deposits / deposits',pct(M.ratio(d-w,d))],['Withdrawals / deposits',pct(M.ratio(w,d))],['Current player balances',F(balance)],['Player net (+ win / − loss)',F(-g)],['House GGR',F(g)],['Earned commission',F(comm)],['Cashback',F(cashback)],['Recorded costs',F(cost)],['Net after recorded costs',F(net)]]),
    h('p',null,'GGR includes adjustments. Current balances remain owed to players. Net excludes unrecorded costs.'),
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
  report||(controls.error?h(SWFlowFallback,{key:'flow'+from+end,from,end,user,edit,queue,scope,q,accounts:a}):h('p',null,'Reading ledger…')),
  games||(finance.error?h(SWDayFallback,{key:'games'+from+end,from,end,user,queue,edit}):h('p',null,'Reading posted games…')),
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
   :h('p',null,accounts.error?btn('Retry payment list',accounts.reload):'Reading payments…'));
}

export function SWPlanRead(kind,from,end,queue,id){
 const [revision,reload]=m.useState(0),[state,set]=m.useState(null);
 const key=[kind,from,end,revision,id].join('/');
 m.useEffect(()=>{
  let active=true;
  const M=SWPlanModel(),D=SWReviewModel(),game=kind==='finance';
  async function read(start,last){
   const bounds={from:start+'T00:00:00+03:00',to:last+'T23:59:59.999+03:00'};
   const path=game?'management-finance?'+new URLSearchParams({from:start,to:last}):'control-center?section=controls&'+new URLSearchParams(bounds);
   const data=await ie(path);
   if(Date.parse(data.from)!==Date.parse(bounds.from)||Date.parse(data.to)!==Date.parse(bounds.to))throw Error('Date mismatch');
   if(game)M.posted(data,id);else M.results(data,id);
   return data;
  }
  queue.current=queue.current.then(async()=>{
   if(!active)return;
   try{
    let data;
    try{data=await read(from,end)}
    catch(error){
     if(D.shift(from,7)>end)throw error;
     const fields=game?['bets_minor','returns_minor','adjustments_minor','ggr_minor','commission_minor','recorded_costs_minor']:['player_deposits_minor','player_payouts_minor','ggr_minor','commission_minor','recorded_costs_minor','cashback_minor','net_after_recorded_costs_minor'];
     for(let start=from;start<=end;start=D.shift(start,7)){
      if(!active)return;
      const until=D.shift(start,6),part=await read(start,until<end?until:end);
      const profit=Object.fromEntries(fields.map(k=>[k,String((data?M.money(data.profit[k]):0n)+M.money(part.profit[k]))]));
      data={...part,from:data?.from||part.from,profit};
     }
    }
    if(active)set({key,data});
   }catch{if(active)set({key,error:true})}
  });
  return ()=>{active=false};
 },[key]);
 return {...(state?.key===key?state:{}),reload:()=>reload(v=>v+1)};
}

export function SWFlowFallback({from,end,user,edit,queue,scope,q,accounts}){
 const M=SWPlanModel(),D=SWReviewModel(),h=AWEl,F=v=>D.format(v);
 const month=end===D.day()&&from===end.slice(0,8)+'01';
 const known=scope==='players'&&!q&&accounts?.currency==='ETB'?accounts.totals:null;
 const payments=SWReviewRead(known?null:month?'owner/summary?period=month':'owner/performance?'+new URLSearchParams({scope:'players',from,to:end,size:'10'}),queue);
 const fees=SWReviewRead('control-center?'+new URLSearchParams({section:'commissions',from:from+'T00:00:00+03:00',to:end+'T23:59:59.999+03:00'}),queue);
 let flow,credit;
 try{
  const report=payments.data;
  if(!known&&(report?.currency!=='ETB'||month&&(report.period!=='month'||D.day(Date.parse(report.from))!==from)))throw Error();
  const t=known||(month?report.payment_totals:report.totals);
  const d=M.money(t.deposit_amount),w=M.money(t.withdrawal_amount);
  const pairs=[['Deposits',d],['Withdrawals',w],['Net deposits',d-w]];
  if(edit)try{const x=M.forecast(edit,d,w,0n);pairs.push(['Target net deposits',x.target],['Deposit fee estimate',x.dc],['Withdrawal fee estimate',x.wc])}catch{}
  flow=h('dl',null,pairs.map(([k,v])=>h('div',{key:k},h('dt',null,k),h('dd',null,F(v)))));
 }catch{flow=h('p',null,payments.loading?'Reading payments summary…':'Payment totals unavailable')}
 try{
  const c=fees.data;
  if(c?.actor?.role!=='owner'||c.actor.id!==user.id||c.owner!==true||c.currency!=='ETB'||!Array.isArray(c.commissions)||c.commissions.length>=1000)throw Error();
  credit=h('p',null,'Earned commission · '+F(c.commissions.reduce((n,v)=>n+M.money(v.earned_minor),0n))+' ETB');
 }catch{credit=h('p',null,fees.loading?'Reading commission…':'Commission totals unavailable')}
 return h('div',null,h('h3',null,'Payments & commission · ETB'),flow,credit,h('p',null,'Separate payment and commission reports. Full ledger unavailable. No net profit inferred from deposits.'),
 h('button',{type:'button',onClick:()=>{payments.reload();fees.reload()}},'Refresh summary'));
}

export function SWDayFallback({from,end,user,queue,edit}){
 const h=AWEl,D=SWReviewModel(),M=SWPlanModel();
 const [run,start]=m.useState(0),[state,set]=m.useState(null);
 m.useEffect(()=>{
  if(!run)return;
  let live=true;
  queue.current=queue.current.then(async()=>{
   let bets=0n,wins=0n;
   try{
    for(let day=from;day<=end;day=D.shift(day,1)){
     if(!live)return;
     set({day});
     const data=await ie('control-center?section=game-hours&from='+day);
     const rows=D.check(data,user,day);
     for(const r of rows)if(r.kind==='bet')bets+=r.total;else wins+=r.total;
    }
    if(live)set({bets,wins});
   }catch{if(live)set({error:true})}
  });
  return ()=>{live=false};
 },[run,from,end,user.id]);
 let detail;
 if(state?.bets!=null){
  const {bets,wins}=state,g=bets-wins;
  let forecast;
  if(edit)try{forecast=h('p',null,'Provider GGR fee estimate · '+D.format(M.forecast(edit,0n,0n,g).gc)+' ETB')}catch{}
  detail=h('div',null,h('dl',null,[['Provider bets',D.format(bets)],['Provider payouts',D.format(wins)],['Provider RTP',D.format(M.ratio(wins,bets),'%')],['Provider GGR',D.format(g)],['Player net · provider only',D.format(-g)]].map(([k,v])=>h('div',{key:k},h('dt',null,k),h('dd',null,v)))),forecast);
 }
 return h('div',null,h('h3',null,'Provider games · ETB'),h('p',null,'Full posted ledger unavailable. Read verified provider reports by date. Provider coverage can differ from the wallet ledger.'),detail,
 state?.day?h('p',{role:'status'},'Reading provider report · '+state.day):h('button',{type:'button',onClick:()=>start(run+1)},state?.error?'Incomplete · retry daily reports':'Read daily provider reports'));
}
