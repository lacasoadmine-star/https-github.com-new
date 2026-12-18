// Apply only to Agent 117. No new ledger, transfer or settlement route.
export function ownerOverview(m){
 const edit=(k,a,b)=>{if(m[k].split(a).length!==2)throw Error('Unexpected '+k+' near '+a.slice(0,50));m[k]=m[k].replace(a,()=>b);};
 const gate='enhancements-20261214/boundary.mjs',ui='owner-management-20261211/ui.mjs';
 const insert="  const walletHistory=!agent&&path==='/api/csa/activity'&&u.searchParams.get('scope')==='wallet';";
 edit(gate,insert,`  if(agent&&path==='/api/owner/provider-credit'){
   if(env.PORTAL!=='agent'||u.search||!['https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev'].includes(u.origin))return failure('NOT_FOUND',404);
   if(request.method!=='GET')return failure('METHOD_NOT_ALLOWED',405);
   try{
    const headers=new Headers(request.headers);
    for(const key of ['content-type','content-length','content-encoding','x-guard-content-length'])headers.delete(key);
    headers.set('accept','application/json');
    const identity=await previous.fetch(new Request(u.origin+'/api/me',{headers}),env,ctx);
    if(!identity.ok)return failure('LOGIN_REQUIRED',[401,403].includes(identity.status)?identity.status:503);
    const user=await identity.json();
    if(user?.role!=='owner'||user.status!=='active')return failure('OWNER_ACCESS_REQUIRED',403);
    const answer=await env.STUDIO_GAMES.fetch(new Request('https://owner.internal/_csa/credit',{headers:{cookie:request.headers.get('cookie')||''}}));
    if(!answer.ok)return failure('CREDIT_UNAVAILABLE',[401,403].includes(answer.status)?answer.status:503);
    const {credit,currency,as_of}=await answer.json();
    if(!Number.isFinite(credit)||!/^[A-Z]{3}$/.test(currency))return failure('CREDIT_UNAVAILABLE',503);
    return Response.json({credit,currency,as_of},{headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
   }catch{return failure('CREDIT_UNAVAILABLE',503);}
  }
`+insert);
 edit('agent-workspace/ui.mjs',"export const WORKSPACE_REVISION = 'superwin-workspace-20261214-r4';","export const WORKSPACE_REVISION = 'superwin-owner-20261218-r1';");
 const anchor=" const [period,setPeriod]=m.useState('day'),load=AWUseLoad(user.role==='owner'?'owner/summary?period='+period:null),d=load.data;\n if(user.role!=='owner')return null;";
 edit(ui,anchor,anchor.split('\n')[0]+`
 const allowed=user.role==='owner'&&user.status!=='blocked';
 const account=AWUseLoad(allowed?'owner/provider-credit':null);
 const ledger=AWUseLoad(allowed?'dashboard/overview?period=month':null);
 const month=new Date(Date.now()+10800000).toISOString().slice(0,7);
 const costs=AWUseLoad(allowed?'control-center?section=controls&from='+encodeURIComponent(month+'-01T00:00:00+03:00'):null);
 if(!allowed)return null;
 const fresh=r=>r.error||r.loading?null:r.data;
 const a=fresh(account),l=fresh(ledger),c=fresh(costs);
 const official=l?.currency==='ETB'&&l.period==='month'&&l.officialBackend?.sourceType==='OFFICIAL_PROVIDER'?l.officialBackend:null;
 const money=v=>typeof v==='string'&&/^-?\\d+$/.test(v)?AWMoney(v)+' ETB':'—';
 const count=v=>/^\\d+$/.test(String(v))?BigInt(v).toLocaleString('en-US'):'—';
 const valid=official&&[official.netBetsMinor,official.netPayoutsMinor,official.netGgrMovementMinor].every(v=>typeof v==='string'&&/^-?\\d+$/.test(v))&&BigInt(official.netBetsMinor)-BigInt(official.netPayoutsMinor)===BigInt(official.netGgrMovementMinor);
 const rows=c?.owner===true&&c.currency==='ETB'&&Array.isArray(c.expenses)?c.expenses:null;
 const sum=list=>list.reduce((s,r)=>s+BigInt(r.amount_minor),0n);
 const complete=rows&&rows.length<500&&rows.every(r=>/^\\d+$/.test(String(r?.amount_minor)))&&String(sum(rows))===c.profit?.recorded_costs_minor;
 const fees=complete?rows.filter(r=>r.category==='provider_fee'):[];
 const credit=Number.isFinite(a?.credit)&&/^[A-Z]{3}$/.test(a.currency)?a.credit.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+a.currency:null;
 const portal=AWEl('a',{href:'https://casinosoftwareaggregator.com/portal/',rel:'noreferrer noopener',target:'_blank'},'Open CSA report ↗');
 const card=(label,value,note)=>AWEl('article',null,AWEl('h3',null,label),AWEl('strong',null,value),AWEl('p',null,note));
 const refreshAll=()=>{load.reload();account.reload();ledger.reload();costs.reload();};
 const monthly=AWEl('section',{className:'sw-csa-month','aria-label':'Superwin monthly overview'},
  card('Credit',credit||(account.loading?'…':'Unavailable'),credit?'CSA prepaid credit · '+AWDisplayDate(a.as_of):portal),
  card('GGR this month',valid?money(official.netGgrMovementMinor):ledger.loading?'…':'Unavailable',valid?'Bets '+money(official.netBetsMinor)+' · Wins '+money(official.netPayoutsMinor):'Monthly provider ledger · Ethiopia time'),
  card('Fees this month',fees.length?money(String(sum(fees))):costs.loading?'…':portal,fees.length?AWEl(m.Fragment,null,'Recorded provider invoices · ',portal):'Check the CSA statement for billed fees.'),
  card('Round IDs this month',official?count(official.roundIdsSeenCount):ledger.loading?'…':'Unavailable',AWEl('button',{type:'button',onClick:()=>navigate('owner-audit')},'View provider rounds')),
  card('Players',d&&!load.error?count(d.counts?.players):load.loading?'…':'Unavailable',AWEl('button',{type:'button',onClick:()=>navigate('players')},'Superwin player accounts')));
`);
 edit(ui,"'aria-label':'Refresh overview',onClick:load.reload,disabled:load.loading","'aria-label':'Refresh overview',onClick:refreshAll,disabled:load.loading||ledger.loading||account.loading||costs.loading");
 edit(ui,"  AWEl(SRTabs,{label:'Overview period'", "  !load.error&&monthly,\n  AWEl(SRTabs,{label:'Overview period'");
 const css='agent-workspace/owner-controls-style.mjs';
 const start='export const ownerControlCss=`';
 edit(css,start,start+`
.om-overview .sw-csa-month{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,248px),1fr));gap:12px;background:#090e1b;padding:14px;border-radius:16px;margin:10px 0 22px;color:#eef2ff;text-align:left}
.om-overview .sw-csa-month article{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;background:#101832;border:1px solid #273258;border-radius:15px;padding:18px;min-width:0;gap:9px;overflow-wrap:anywhere}
.om-overview .sw-csa-month h3{font-size:12px;line-height:1.35;text-transform:uppercase;letter-spacing:1.1px;color:#a9b6d9;margin:0;font-weight:700}
.om-overview .sw-csa-month strong{color:#e5edff;line-height:1.22;font-size:clamp(20px,5.6vw,26px);font-variant-numeric:tabular-nums}
.om-overview .sw-csa-month article:first-child strong{color:#27e2ba}
.om-overview .sw-csa-month p{margin:0;font-size:14px;line-height:1.45;color:#b6c3e0}
.om-overview .sw-csa-month button,.om-overview .sw-csa-month a{color:#79e5d2;background:transparent;font:inherit;padding:0;text-align:left;text-decoration:underline;text-underline-offset:3px;border:0;cursor:pointer}
.om-overview .sw-csa-month strong a{font-size:17px}
@media(max-width:560px){.om-overview .sw-csa-month{grid-template-columns:minmax(0,1fr);padding:10px;gap:10px}}
`);
 return m;
}
