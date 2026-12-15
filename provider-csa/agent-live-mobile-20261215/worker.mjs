import previous from '../video-parity-20261214/release/worker.mjs';
import * as client from './client.mjs';
import {css} from './style.mjs';
const revision='agent-workspace-20261215-r5';
function once(s,token,replacement){
 const i=s.indexOf(token);
 if(i<0||s.indexOf(token,i+token.length)!==-1)throw Error('Unexpected component boundary '+token.slice(0,32));
 return s.slice(0,i)+replacement+s.slice(i+token.length)
}
function between(s,start,end,replacement){
 const a=s.indexOf(start),b=s.indexOf(end,a+start.length);
 if(a<0||b<a)throw Error('Unexpected component range');
 return once(s,s.slice(a,b),replacement)
}
function component(s,name){
 const start=s.indexOf('function '+name+'('),end=s.indexOf('\n}',start);
 if(start<0||end<start)throw Error('Missing '+name);
 return s.slice(start,end+2).replace('function '+name+'(','function SWLive'+name+'(')
}
export function upgrade(s){
 if(!s.includes('/* agent-account-actions-20261215 */')||s.includes(revision))return s;
 // Leave the Owner and Cashier component trees intact. Fork the authenticated
 // Agent renderer from the current bundle to retain its data and action closures.
 let app=component(s,'AWApp');
 app=once(app,'aw-app zp-dashboard','aw-app zp-dashboard sw-workspace');
 app=between(app,"    wide&&AWEl('button'","    AWEl('main'",'    AWEl(SWAgentFrame,{user,view,groups,wide,setWide,expanded,setExpanded,navigate,setSheet,creation,canCreatePlayer}),\n');
 app=between(app,"        sheet.kind==='deposit-target'","        ['agent-transfer','agent-withdraw']", "        ['deposit-target','withdraw-target'].includes(sheet.kind)&&AWEl(SWAgentTargets,{sheet,user,creation,setSheet,navigate,close}),\n");
 app=between(app,"        sheet.kind==='money'","        ['deposit-target','withdraw-target']",`        sheet.kind==='money'&&AWEl('div',{className:'aw-action-menu sw-agent-money'},AWEl(SWMoneyMenu,{user,creation,open})),
        ['pay-commission','give-credit'].includes(sheet.kind)&&AWEl(SWOwnWallet,{user,mode:sheet.kind,close,navigate}),
`);
 app=once(app,"money:'',menu:''","money:'','pay-commission':'Pay Commission','give-credit':'Give Credit',menu:''");
 app=once(app,"AWEl(AWBalanceSummary,{user})","AWEl(SWOwnWallet,{user})");
 app=once(app,"AWEl(AWAccount,{key:currentAccount.id","AWEl(SWLiveAWAccount,{key:currentAccount.id");
 app=once(app,"!owner&&AWEl(am,{operation:","!owner&&AWEl(SWAgentTransfer,{accounts:all,operation:");
 app=once(app,"AWEl(AWNetwork,{accounts:all,","AWEl(AWNetwork,{accounts:all.filter(row=>row.role!=='owner'),");
 let account=component(s,'AWAccount');

 account=once(account,"'Sessions','Payments'];","'Sessions','Payments'].filter(id=>account.role!=='agent'||account.id===user.id||!['Wallets','Commission Plans'].includes(id));");
 account=once(account,"AWEl(AWAccountWallet,{account:data.user})","(account.role==='agent'?account.id===user.id&&AWEl(SWOwnWallet,{user,mode:'account'}):AWEl(AWAccountWallet,{account:data.user}))");
 let preview=component(s,'AWAccountPreview');
 preview=once(preview,"{account,row,columns=[]","{user,account,row,columns=[]");
 preview=once(preview,"['Details','Details'],['Wallets','Wallets']","['Details','Details'],...(player||source.id===user.id?[['Wallets','Wallets']]:[])");
 preview=once(preview,"AWEl(AWAccountWallet,{account:record})","(player?AWEl(AWAccountWallet,{account:record}):source.id===user.id&&AWEl(SWOwnWallet,{user,mode:'preview'}))");
 preview=once(preview,"detail?.parent?.username??record.parent_username??previousValue('parent')","detail?.parent?.role==='owner'?null:previousValue('parent')");
 app=once(app,"view=route.view;", "view=route.view==='agent-wallet-deposit'&&!creation.loading&&!['master_agent','super_agent'].includes(creation.data?.actor?.tier)?'agents':route.view;");
 app=once(app,"else if(view==='owner-overview')","else if(view==='agent-wallet-deposit')content=AWEl(AWLoading,{});\n  else if(view==='owner-overview')");
 app=once(app,"'data-agent-role':user.role","'data-agent-role':user.role,'data-workspace':"+JSON.stringify(revision)+",'data-page':view");
 app=once(app,"ie('operations'),ie(owner?'owner/payment-history':'agent-payment-history')","SWOperationsRead('operations'),SWOperationsRead('agent-payment-history')");
 let directory=component(s,'AWAccounts');
 directory=once(directory,'AWEl(AWTable,{key:kind,',"AWEl(SWLiveAWTable,{key:kind,searchPlaceholder:players?'Username or Id':'Username Or Id',");
 directory=once(directory,"(!filters.status||row.status===filters.status)",`(players||((filters.deleted||!(row.deleted_at||row.status==='deleted'))&&
   (!filters.state||filters.state===(row.state??row.status))&&
   (!filters.login_from||(row.last_login||row.last_login_at)&&SRDate(row.last_login||row.last_login_at).slice(0,10)>=filters.login_from)&&
   (!filters.login_to||(row.last_login||row.last_login_at)&&SRDate(row.last_login||row.last_login_at).slice(0,10)<=filters.login_to)))&&
    (!filters.status||row.status===filters.status)`);
 directory=once(directory,'showFilter&&AWEl(AWFilters,','showFilter&&!players&&AWEl(SWDirectoryFilters,{records:accounts.filter(r=>r.role!==\'player\'),value:filters,onApply:setFilters,onClose:()=>setFilter(false)}),\n    showFilter&&players&&AWEl(AWFilters,');
 directory=once(directory,"row=>byId.get(String(row.parent_id))?.username||row.parent_username","row=>byId.get(String(row.parent_id))?.role==='owner'?null:byId.get(String(row.parent_id))?.username");
 directory=once(directory,"['agent','cashier','owner'].includes(row.role)","['agent','cashier'].includes(row.role)");
 directory=between(directory,'    toolbarExtra:players&&','    tools:AWEl(m.Fragment', '');
 directory=once(directory,"AWEl(AWAccountPreview,{columns","AWEl(SWLiveAWAccountPreview,{user,columns");
 directory=once(directory,"expand:row=>AWEl(AWAccountWallet,{account:row})","expand:players?row=>AWEl(AWAccountWallet,{account:row}):undefined");
 directory=once(directory,"totals:players?undefined:rows=>[['Accounts',rows.length],['Currency','ETB']]","totals:players?undefined:()=>user");
 directory=once(directory,"'Active':AWText(row.status)","'Active':row.status==='blocked'?'Blocked':AWText(row.status)");
 let table=component(s,'AWTable');
 table=once(table,"showTotals&&AWEl(SRFields,{grid:true,rows:totals(shown)})","showTotals&&AWEl(SWOwnWallet,{user:totals(),mode:'totals'})");
 table=once(table,"AWEl('span',{className:'aw-sr-only'},'Expand')","AWEl(AWIcon,{name:'expend',size:20})");
 table=once(table,"open?'⌃':'⌄'","AWEl(AWIcon,{name:open?'up':'down',size:20})");
 table=once(table,"AWEl('span',{'aria-hidden':true},' ↕')","['id','username','registration','login','status'].includes(column.id)&&AWEl(AWIcon,{name:sort?.id===column.id&&sort.direction==='desc'?'sort-up':'sort-down',size:18})");
 let transactions=component(s,'AWTransactions');
 transactions=once(transactions,'afterToolbar:', 'toolbarExtra:');
 transactions=once(transactions,"row=>row.kind==='agent_transfer'?", "row=>row.kind==='commission_payment'?'Commission Payout':row.kind==='agent_transfer'?");
 transactions=once(transactions,"{sortValue:row=>row.amount}","{sortValue:row=>row.amount,render:row=>AWEl('span',{className:/withdraw/.test(row.kind)?'sw-debit':''},AWMoney(row.amount))}");
 transactions=once(transactions,"AWEl(SWStaffTransactionDetail,{id:selected","AWEl(SWLiveSWStaffTransactionDetail,{user,id:selected");
 let detail=component(s,'SWStaffTransactionDetail');
 detail=once(detail,'{id,onClose}','{user,id,onClose}');
 detail=once(detail,"const label=tx?.kind==='agent_transfer'?", "const label=tx?.kind==='commission_payment'?'Pay Commission':tx?.kind==='agent_transfer'?");
 detail=between(detail," const operator="," return a.jsxs(SWStaffSheet"," const operator=participants.find(r=>r.wallet_id===tx?.actor&&r.role!=='owner')?.username;\n");
 detail=once(detail,"...participants.map(row=>","...participants.filter(row=>row.role==='player'||row.wallet_id===user.id).map(row=>");
 let reports=component(s,'AWReports');

 reports=once(reports,"const commission=type==='commissions',","const anchor=m.useRef(null),[date,pick]=m.useState(false);const commission=type==='commissions',");
 reports=once(reports,"SRMatches({...row,created_at:row.day},'',filters.from,filters.to)","SRMatches({...row,created_at:row.day},'',filters.from?.slice(0,10),filters.to?.slice(0,10))");
 reports=between(reports,"  if(commission&&commissionView===","!commission&&!product&&AWEl(SRTabs",`  SWRefreshFinance(()=>{if(commission)load.reload()});
  return AWEl(m.Fragment,null,commission&&date&&AWEl(AWPaymentRangePicker,{title:'Date range',anchorRef:anchor,from:filters.from,to:filters.to,onApply:values=>setFilters(previous=>({...previous,...values})),onClose:()=>pick(false)}),`);
 reports=once(reports,"commission?load.data?.daily:","commission?SWCommissionRows(load.data,user):");
 reports=once(reports,"totals:items=>complete?","totals:commission?undefined:items=>complete?");
 reports=once(reports,"['Accounts',items.length]","['Currency','ETB'],['Player Signups',AWSum(items,'signups').toString()],['Deposit Count',AWSum(items,'deposit_count').toString()],['Withdraw Count',AWSum(items,'withdrawal_count').toString()]");

 reports=once(reports,'key:title+scope,name:title,',`key:title+scope,name:title,toolbarExtra:commission&&AWEl('div',{ref:anchor},AWEl(SRRange,{from:filters.from?.replace('T',' '),to:filters.to?.replace('T',' '),onClick:()=>pick(true)})),`);
 reports=once(reports,"AWColumn('calculated','Calculated Amount'", "AWColumn('calculatedAt','Calculated At',row=>AWDisplayDate(row.calculated_at)),AWColumn('calculated','Calculated Amount'");
 reports=once(reports,"AWColumn('agent','Agent Username',row=>row.username),AWColumn('pending','Pending Amount'", "AWColumn('sourceDirection','Source Direction',row=>row.source_direction),AWColumn('incomeType','Income Type',row=>row.income_type),AWColumn('providers','Online Providers',row=>row.online_providers),AWColumn('agents','Agents',row=>row.agents??row.username),AWColumn('pending','Pending Amount'");
 let player=component(s,'AWTransferToPlayer');
 player=once(player,"if(finding||!query.trim())return;","if(finding)return;if(!query.trim()){setError('The field is required');return;}");
 player=once(player,"maxLength:100,required:true","maxLength:100,required:true,onInvalid:e=>{e.preventDefault();setError(e.target.validationMessage&&e.target.validity.valueMissing?'The field is required':e.target.validationMessage)}");
 for(const name of ['AWAccounts','AWTransferToPlayer','AWTransactions','AWReports'])app=once(app,'AWEl('+name+',','AWEl(SWLive'+name+',');
 const entry='function SWStaffApp(props){return AWEl(AWApp,';
 const extension=[...Object.values(client).map(fn=>fn.toString()),account,preview,table,directory,player,detail,transactions,reports,app].join('\n');
 // Extend only the expanded Totals in the existing commission report.
 // The Owner shell, navigation, controls and settlement actions are unchanged.
 s=once(s,"function AWTable({name,columns,", "function AWTable({centralActor,name,columns,");
 s=once(s,"showTotals&&totalsNote&&AWEl(", "showTotals&&centralActor?.role==='owner'&&AWEl(SWCentralReport,{actor:centralActor}),showTotals&&totalsNote&&AWEl(");
 s=once(s,"key:title+scope,name:title,toolbarInPanel:!commission","key:title+scope,name:title,centralActor:commission&&user.role==='owner'?user:null,toolbarInPanel:!commission");
 const init=JSON.stringify(css);
 return once(s,entry,`function SWStaffApp(props){if(props.user?.role==='agent'&&!document.getElementById('${revision}')){const style=document.createElement('style');style.id='${revision}';style.textContent=${init};document.head.append(style)}return AWEl(props.user?.role==='agent'?SWLiveAWApp:AWApp,` )+'\n'+extension+'\n';
}
export default {async fetch(request,env,ctx){
 const url=new URL(request.url);
 const probe=request.method==='HEAD';
 const response=await previous.fetch(probe?new Request(request,{method:'GET'}):request,env,ctx);
 if(response.status!==200||url.pathname!=='/assets/agent-reference-v2134.js'||!response.headers.has('x-sw-agent-actions'))return probe?new Response(null,response):response;
 const body=await response.text();
 let next=body;
 try{next=upgrade(body)}catch{console.warn('Agent workspace source changed')}
 const out=new Headers(response.headers);
 out.delete('content-length');
 if(next!==body)out.set('x-sw-workspace',revision);
 return new Response(probe?null:next,{headers:out})
}};
