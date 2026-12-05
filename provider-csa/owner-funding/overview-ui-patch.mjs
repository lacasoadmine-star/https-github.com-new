export const OVERVIEW_UI_MARKER='/*nextwin-admin-overview-v1*/';
export function SWOverviewCanView(user){return !!user&&['owner','admin'].includes(user.role)&&(!user.status||user.status==='active');}
export function SWOverviewMoney(value){
 if(typeof value!=='string'||! /^-?\d{1,50}$/.test(value))return '—';
 const v=BigInt(value),n=v<0n?-v:v;return(v<0n?'-':'')+(n/100n).toLocaleString('en-US')+'.'+(n%100n).toString().padStart(2,'0')+' ETB';
}
export function SWOverviewCount(value){return typeof value==='string'&&/^\d{1,50}$/.test(value)?BigInt(value).toLocaleString('en-US'):'—';}
export function SWGameOverview(){
 const[period,setPeriod]=m.useState('day'),[data,setData]=m.useState(null),[busy,setBusy]=m.useState(false),[error,setError]=m.useState('');
 const sequence=m.useRef(0);
 const load=async()=>{const id=++sequence.current;setBusy(true);setError('');try{
  const next=await ie('dashboard/overview?period='+period);
  if(id===sequence.current){if(next?.currency!=='ETB'||next?.moneyUnit!=='MINOR'||next?.minorUnits!==2||next?.officialBackend?.sourceType!=='OFFICIAL_PROVIDER'||!['BENCHMARK_ONLY','ACTUAL_LOCAL_ROUNDS'].includes(next?.localEngine?.mode))throw Error('Overview could not be loaded.');setData(next);}
 }catch(e){if(id===sequence.current)setError(e.status===401?'Sign in to your administrator account.':e.status===403?'Administrator access is required.':'Overview could not be loaded.');}
 finally{if(id===sequence.current)setBusy(false);}};
 m.useEffect(()=>{setData(null);load();return()=>{sequence.current++;};},[period]);
 const row=(label,value)=>a.jsxs('div',{className:'row',style:{justifyContent:'space-between',gap:16,padding:'8px 0',flexWrap:'wrap'},children:[a.jsx('span',{children:label}),a.jsx('strong',{children:value})]});
 const o=data?.period===period?data.officialBackend:null,b=data?.localEngine?.benchmark;
 return a.jsxs('section',{className:'management-page game-overview-page','aria-label':'Game overview',children:[
  a.jsx('h1',{children:'Game overview'}),
  a.jsxs('div',{className:'row',style:{gap:12,flexWrap:'wrap'},children:[a.jsx('button',{className:period==='day'?'teal':'',onClick:()=>setPeriod('day'),disabled:period==='day',children:'Daily'}),a.jsx('button',{className:period==='month'?'teal':'',onClick:()=>setPeriod('month'),disabled:period==='month',children:'Monthly'}),a.jsx('button',{onClick:load,disabled:busy,children:busy?'Loading…':'Refresh'})]}),
  error&&a.jsx('p',{role:'alert',children:error}),
  o&&a.jsxs('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,320px),1fr))',gap:16,marginTop:16},children:[
   a.jsxs('section',{className:'white-card','aria-label':'Official provider',children:[a.jsx('h2',{children:'Official provider'}),a.jsx('small',{children:'OFFICIAL_PROVIDER · Observed movements'}),
    row('Accepted bet movements',SWOverviewCount(o.debitMovementCount)),row('Payout movements',SWOverviewCount(o.creditMovementCount)),row('Financial round IDs seen',SWOverviewCount(o.roundIdsSeenCount)),
    row('Gross bets',SWOverviewMoney(o.grossBetsMinor)),row('Gross payouts',SWOverviewMoney(o.grossPayoutsMinor)),row('Bet refunds',SWOverviewMoney(o.betRefundsMinor)),row('Payout reversals',SWOverviewMoney(o.payoutReversalsMinor)),row('Net GGR movement',SWOverviewMoney(o.netGgrMovementMinor)),
    a.jsx('p',{children:'Final wins and losses require completed provider round history. Payout movements are not a win count.'}),a.jsx('small',{children:'Reporting window includes reversals, even when the original movement was earlier.'})]}),
   a.jsxs('section',{className:'white-card','aria-label':'Local benchmark',children:[a.jsx('h2',{children:'Local benchmark'}),a.jsx('small',{children:'LOCAL_ATOMIC · BENCHMARK ONLY'}),
    row('Model',b.winProbabilityBps/100+'% WIN / '+b.lossProbabilityBps/100+'% LOSS'),row('Gross payout per win',b.grossMultiplier+'x, including stake'),row('Theoretical RTP',b.theoreticalRtpBps/100+'%'),
    a.jsx('h3',{children:'Illustration: 100 bets × 1 ETB'}),row('Expected wins',String(b.example.expectedWins)),row('Expected total payout',SWOverviewMoney(b.example.expectedGrossPayoutMinor)),row('Expected house GGR',SWOverviewMoney(b.example.expectedHouseGgrMinor)),
    data.localEngine.mode==='ACTUAL_LOCAL_ROUNDS'&&a.jsxs('div',{children:[a.jsx('h3',{children:'Actual local rounds'}),row('Completed rounds',SWOverviewCount(data.localEngine.rounds)),row('Wins',SWOverviewCount(data.localEngine.wins)),row('Losses',SWOverviewCount(data.localEngine.losses)),row('Stakes',SWOverviewMoney(data.localEngine.totalBetsMinor)),row('Payouts',SWOverviewMoney(data.localEngine.totalPayoutsMinor))]}),
    a.jsx('p',{children:data.localEngine.mode==='ACTUAL_LOCAL_ROUNDS'?'Benchmark figures are mathematical expectations. Actual local activity is shown separately.':'A mathematical expectation, not a guaranteed result. No local rounds have been recorded.'}),a.jsx('a',{href:'/operations',children:'Open live operations'})]})]}),
  o&&a.jsx('p',{children:'As of '+new Date(data.asOf).toLocaleString()+' · '+data.currency})
 ]});
}
export function patchOverviewUi(source){
 if(source.includes(OVERVIEW_UI_MARKER))return source;
 const changes=[
  ['...d?.role==="owner"?[["tournaments",nc,"Tournaments"]','...SWOverviewCanView(d)?[["game-overview",Yn,"Game overview"]]:[],...d?.role==="owner"?[["tournaments",nc,"Tournaments"]'],
  ['h==="dashboard"&&a.jsxs(a.Fragment,{children:[','h==="dashboard"&&a.jsxs(a.Fragment,{children:[SWOverviewCanView(d)&&a.jsxs("div",{className:"white-card",children:[a.jsx("h2",{children:"Game overview"}),a.jsx("p",{children:"Official provider activity and the local benchmark."}),a.jsx("button",{className:"teal",onClick:()=>Je("game-overview"),children:"Open overview"})]}),'],
  ['h==="credit-lines"&&a.jsx(N1,{user:d,action:ve,busy:D})','h==="game-overview"&&SWOverviewCanView(d)&&a.jsx(SWGameOverview,{}),h==="credit-lines"&&a.jsx(N1,{user:d,action:ve,busy:D})']
 ];
 for(const[from,to]of changes){if(source.split(from).length!==2)throw Error('OVERVIEW_UI_ANCHOR_DRIFT');source=source.replace(from,to);}
 return source+'\n'+[SWOverviewCanView,SWOverviewMoney,SWOverviewCount,SWGameOverview].map(f=>f.toString()).join('\n')+'\n'+OVERVIEW_UI_MARKER+'\n';
}
