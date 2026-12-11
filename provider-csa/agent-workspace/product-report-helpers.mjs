// Candidate helpers for the Agent-only reference presentation. Copy the exported
// functions into agent-workspace/ui.mjs and include every helper in its injection
// registry. They use existing React/UI globals only when a component is rendered.
// No API writes, additional account lookup, or invented report values are used.

export function AWProductReportRows(accounts=[],operations={},filters={},currency=null) {
  const integer=value=>typeof value==='number'&&!Number.isSafeInteger(value)?null:/^-?\d+$/.test(String(value))?BigInt(value):null;
  const text=value=>value===undefined||value===null||value===''?null:String(value);
  const currencyCode=value=>typeof value==='string'&&/^[A-Za-z]{3}$/.test(value)?value.toUpperCase():null;
  const keys=['sport_turnover','sport_win','sport_ggr','sport_ngr','casino_turnover','casino_win','casino_ggr','casino_ngr','total_turnover','total_win','total_ggr','total_ngr'];
  const wallets=new Map(),rows=[];
  // Only accounts already returned by the authenticated account list may appear.
  const seenAccounts=new Set();
  for(const account of accounts) {
    if(!account||!['owner','agent','cashier','player'].includes(account.role))continue;
    const key=text(account.id);
    if(key===null||seenAccounts.has(key))continue;
    seenAccounts.add(key);
    const row={...account,report_wallet:{currency:currencyCode(account.currency)||currencyCode(currency),...Object.fromEntries(keys.map(key=>[key,null]))}};
    rows.push(row);
    wallets.set(row,{currency:row.report_wallet.currency,mixed:false,total:[],sport:[],casino:[]});
  }
  const players=rows.filter(row=>row.role==='player'),agents=rows.filter(row=>row.role!=='player');
  const uniqueMatch=(values,field,value)=>{if(value===null)return null;const matches=values.filter(row=>text(row[field])===value);return matches.length===1?matches[0]:null;};
  function playerFor(round) {
    const id=text(round.user_id??round.player_id);
    if(id!==null)return uniqueMatch(players,'id',id);
    const publicId=text(round.player_public_id??round.player_external_id??round.public_id);
    if(publicId!==null)return uniqueMatch(players,'public_id',publicId);
    return uniqueMatch(players,'username',text(round.player_username??round.username));
  }
  function agentFor(round,player) {
    if(text(round.agent_id)!==null)return uniqueMatch(agents,'id',text(round.agent_id));
    if(text(round.agent_username)!==null)return uniqueMatch(agents,'username',text(round.agent_username));
    return player?uniqueMatch(agents,'id',text(player.parent_id)):null;
  }
  function inRange(round) {
    if(!filters.from&&!filters.to)return true;
    const parsed=Date.parse(round.created_at||'');
    if(!Number.isFinite(parsed))return false;
    const day=new Date(parsed+10800000).toISOString().slice(0,10);
    return (!filters.from||day>=filters.from)&&(!filters.to||day<=filters.to);
  }
  const seenRounds=new Set();
  for(const round of Array.isArray(operations.rounds)?operations.rounds:[]) {
    const id=text(round?.round_id??round?.id);
    const status=String(round?.status??round?.state??'').toLowerCase();
    // Missing/unknown settlement, currency, amount or identity is not zero.
    if(id===null||seenRounds.has(id)||!['settled','completed'].includes(status)||!inRange(round))continue;
    const bet=integer(round.bet),payout=integer(round.payout);
    if(bet===null||bet<0n||payout===null||payout<0n)continue;
    seenRounds.add(id);
    const player=playerFor(round),agent=agentFor(round,player);
    const product=['sport','sports'].includes(String(round.product).toLowerCase())?'sport':String(round.product).toLowerCase()==='casino'?'casino':null;
    const record={bet,payout,ngr:integer(round.ngr)};
    for(const target of [player,agent].filter(Boolean)) {
      const wallet=wallets.get(target),recordCurrency=currencyCode(round.currency)||wallet.currency;
      if(!recordCurrency)continue;
      if(wallet.currency&&wallet.currency!==recordCurrency){wallet.mixed=true;continue;}
      wallet.currency=recordCurrency;
      wallet.total.push(record);
      if(product)wallet[product].push(record);
    }
  }
  for(const row of rows) {
    const source=wallets.get(row),wallet=row.report_wallet;
    wallet.currency=source.mixed?null:source.currency;
    if(source.mixed)continue;
    for(const group of ['sport','casino','total']) {
      const records=source[group];
      if(!records.length)continue;
      const bet=records.reduce((sum,record)=>sum+record.bet,0n),payout=records.reduce((sum,record)=>sum+record.payout,0n);
      wallet[group+'_turnover']=bet.toString();
      wallet[group+'_win']=payout.toString();
      wallet[group+'_ggr']=(bet-payout).toString();
      // Net revenue needs an actual NGR value on every included round. It is
      // never inferred from gross revenue, wallet balance or payment activity.
      wallet[group+'_ngr']=records.every(record=>record.ngr!==null)?records.reduce((sum,record)=>sum+record.ngr,0n).toString():null;
    }
  }
  return {agents,players};
}

export function AWProductTotals(rows=[]) {
  const keys=['sport_turnover','sport_win','sport_ggr','sport_ngr','casino_turnover','casino_win','casino_ggr','casino_ngr','total_turnover','total_win','total_ggr','total_ngr'];
  const wallets=rows.map(row=>row.report_wallet).filter(Boolean),currencies=[...new Set(wallets.map(wallet=>wallet.currency).filter(Boolean))];
  const totals={currency:currencies.length===1?currencies[0]:null,...Object.fromEntries(keys.map(key=>[key,null]))};
  if(currencies.length!==1)return totals;
  for(const key of keys) {
    const relevant=wallets.filter(wallet=>wallet[key]!==null&&wallet[key]!==undefined);
    if(!relevant.length)continue;
    if(key.endsWith('_ngr')&&wallets.some(wallet=>wallet[key.replace('_ngr','_turnover')]!=null&&wallet[key]==null))continue;
    totals[key]=relevant.reduce((sum,wallet)=>sum+BigInt(wallet[key]),0n).toString();
  }
  return totals;
}

export function AWProductMetricRows(wallet={}) {
  return [['Currency',AWText(wallet.currency)],['Sport Turnover',AWMoney(wallet.sport_turnover)],['Sport Win',AWMoney(wallet.sport_win)],['Sport GGR',AWMoney(wallet.sport_ggr)],['Sport NGR',AWMoney(wallet.sport_ngr)],['Casino Turnover',AWMoney(wallet.casino_turnover)],['Casino Win',AWMoney(wallet.casino_win)],['Casino GGR',AWMoney(wallet.casino_ggr)],['Casino NGR',AWMoney(wallet.casino_ngr)],['Total Turnover',AWMoney(wallet.total_turnover)],['Total Win',AWMoney(wallet.total_win)],['Total GGR',AWMoney(wallet.total_ggr)],['Total NGR',AWMoney(wallet.total_ngr)]];
}

export function AWReportLevel({value}) {
  if(value===null||value===undefined||value==='')return '—';
  return AWEl('span',{className:'aw-report-level',style:{display:'inline-flex',alignItems:'center',gap:6}},
    AWEl('svg',{viewBox:'0 0 24 24',width:18,height:18,fill:'currentColor','aria-hidden':true},AWEl('path',{d:'M9 1h6v6H9zM3 17h6v6H3zM15 17h6v6h-6zM11 7h2v5h6v5h-2v-3H7v3H5v-5h6z'})),AWText(value));
}

export function AWReportAccountDetails(row,scope='agents') {
  return [[scope==='agents'?'Agent ID':'Player ID',AWText(row.public_id)],[scope==='agents'?'Agent Username':'Player Username',AWText(row.username)],...(scope==='agents'?[['Agent Level',AWEl(AWReportLevel,{value:row.level??row.agent_level})]]:[]),['Registration Date',AWDisplayDate(row.created_at)]];
}

export function AWProductDetail({row,scope='agents',onClose}) {
  const [tab,setTab]=m.useState('Details');
  return AWEl(SWStaffSheet,{title:'Full View',onClose},AWEl('div',{className:'aw-report-detail aw-product-detail'},
    AWEl(SRTabs,{label:'Product report details',items:[['Details','Details'],['Wallets','Wallets']],value:tab,onChange:setTab}),
    AWEl(SRFields,{grid:tab==='Wallets',rows:tab==='Wallets'?AWProductMetricRows(row.report_wallet):AWReportAccountDetails(row,scope)})));
}

export function AWProductReport({user,accounts=[],operations={},loading=false,onRefresh}) {
  const [scope,setScope]=m.useState('agents'),[query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[selected,setSelected]=m.useState(null);
  const report=AWProductReportRows(accounts,operations,filters,user?.currency),rows=report[scope];
  const columns=[AWColumn('id',scope==='agents'?'Agent ID':'Player ID',row=>row.public_id,{required:true,copy:true}),AWColumn('username',scope==='agents'?'Agent Username':'Player Username',row=>row.username,{required:true}),...(scope==='agents'?[AWColumn('level','Agent Level',row=>row.level??row.agent_level,{render:row=>AWEl(AWReportLevel,{value:row.level??row.agent_level})})]:[]),AWColumn('registration','Registration Date',row=>AWDisplayDate(row.created_at))];
  const totalsLabels=['Currency','Sport Turnover','Sport GGR','Sport NGR','Casino Turnover','Casino GGR'];
  return AWEl('section',{className:'aw-product-report'},
    AWEl(AWTable,{key:scope,name:'Product Report',searchPlaceholder:(scope==='agents'?'Agent':'Player')+' Username or ID',columns,mobileColumns:columns.map(column=>column.id),rows,query,setQuery,loading,onRefresh,onView:setSelected,
      beforeRows:AWEl(SRTabs,{label:'Account type',items:[['agents','Agent'],['players','Player']],value:scope,onChange:value=>{setScope(value);setQuery('');setSelected(null);}}),
      totals:items=>AWProductMetricRows(AWProductTotals(items)).filter(([label])=>totalsLabels.includes(label)),totalsNote:'Totals cover available records. Unavailable values are shown as —.',
      tools:AWEl(AWFilterButton,{filters,expanded:showFilter,onClick:()=>setFilter(true)})}),
    showFilter&&AWEl(AWFilters,{value:filters,onApply:setFilters,onClose:()=>setFilter(false),fields:[{id:'from',label:'From · Addis Ababa',type:'date'},{id:'to',label:'To · Addis Ababa',type:'date'}]}),
    selected&&AWEl(AWProductDetail,{row:selected,scope,onClose:()=>setSelected(null)}));
}

export function AWPerformanceDetail({row,scope='agents',onClose}) {
  const [tab,setTab]=m.useState('Details');
  const detail=[...AWReportAccountDetails(row,scope),['Player Signups',AWText(row.signups)],['FTD Count',AWText(row.ftd_count)],['Deposit Count',AWText(row.deposit_count)],['Withdraw Count',AWText(row.withdrawal_count)],['Deposit Amount',AWMoney(row.deposit_amount)],['Withdrawal Amount',AWMoney(row.withdrawal_amount)],['Net Deposit Amount',row.deposit_amount!=null&&row.withdrawal_amount!=null?AWMoney(BigInt(row.deposit_amount)-BigInt(row.withdrawal_amount)):'—']];
  const additional=[['Currency',AWText(row.currency)],['Player Signups',AWText(row.signups)],['Deposit Count',AWText(row.deposit_count)],['Deposit Amount',AWMoney(row.deposit_amount)],['Withdraw Count',AWText(row.withdrawal_count)],['Withdraw Amount',AWMoney(row.withdrawal_amount)]];
  return AWEl(SWStaffSheet,{title:'Full View',onClose},AWEl('div',{className:'aw-report-detail aw-performance-detail'},
    AWEl(SRTabs,{label:'Performance report details',items:[['Details','Details'],['Additional','Additional']],value:tab,onChange:setTab}),AWEl(SRFields,{grid:tab==='Additional',rows:tab==='Additional'?additional:detail})));
}

export function AWCommissionDetail({row,onClose}) {
  const amount=value=>/^-?\d+$/.test(String(value))?BigInt(value):null;
  const deposit=amount(row.deposit_minor),withdrawal=amount(row.withdrawal_minor);
  const sourceAmount=row.source_amount??row.source_minor??(deposit!==null&&withdrawal!==null?(deposit+withdrawal).toString():null);
  const providers=Array.isArray(row.online_providers)?row.online_providers.length:row.online_provider_count??row.online_providers_count;
  const agents=Array.isArray(row.agents)?row.agents.map(agent=>typeof agent==='string'?agent:agent.username||agent.public_id).filter(value=>value!=null).join(', '):row.agents??row.agent_username??row.username;
  const fields=[['Calculation ID',AWText(row.calculation_id??row.id)],['Commission Name',AWText(row.name??row.commission_name)],['From',AWText(row.from??row.day)],['To',AWText(row.to??row.day)],['Source',AWText(row.source)],['Source Amount',AWMoney(sourceAmount)],['Calculated At',AWDisplayDate(row.calculated_at??row.created_at)],['Calculated Amount',AWMoney(row.calculated_amount??row.earned_minor)],['Currency',AWText(row.currency)],['Source Direction',AWText(row.source_direction)],['Income Type',AWText(row.income_type)],['Online Providers',AWText(providers)],['Agents',AWText(agents)]];
  return AWEl(SWStaffSheet,{title:'Full View',onClose},AWEl('div',{className:'aw-report-detail aw-commission-detail'},AWEl(SRFields,{rows:fields})));
}
