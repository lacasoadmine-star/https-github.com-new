import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {patchAgentWorkspace} from '../ui.mjs';
import {workspaceCss} from '../style.mjs';
import {liveReferenceFontAssets} from '../reference-assets.mjs';
const baseline=resolve(process.env.AGENT_BASELINE_DIR||'agent-baseline');
const fromBaseline=name=>import(pathToFileURL(join(baseline,name)));
const [{staffAgentCss,staffMotionCss,staffDetailCss},{agentReferenceCss,compactReferenceCss},{mobileWorkflowCss},{staffRecordsCss}]=await Promise.all([
 fromBaseline('staff-agent-dashboard.mjs'),fromBaseline('owner-funding/agent-reference-ui.mjs'),fromBaseline('owner-funding/agent-mobile/style.mjs'),fromBaseline('staff-agent-records.mjs')
]);
const root=resolve(process.env.AGENT_STATIC_BASELINE||'agent-static-baseline');
const candidate=patchAgentWorkspace(await readFile(process.env.AGENT_BASELINE_JS||'agent-current-app.js','utf8'));
// The compiled candidate is retained only in the isolated process.
const styles=agentReferenceCss+compactReferenceCss+mobileWorkflowCss+staffRecordsCss+staffAgentCss+staffMotionCss+staffDetailCss+workspaceCss;
// The captured live HTML already carries r12 workspace styles. Remove that
// block before inserting the candidate so visual checks never stack revisions.
const baselineHtml=(await readFile(join(root,'index.html'),'utf8')).replace(/<style\b[^>]*\bdata-agent-workspace=(?:"[^"]*"|'[^']*')[^>]*>[\s\S]*?<\/style>/gi,'');
const html=baselineHtml.replace('</head>','<style data-agent-qa="candidate">'+styles+'</style></head>');
const base={id:'fixture-agent',public_id:100100,username:'QA_Agent',name:'Isolated QA Agent',role:'agent',status:'active',balance:'100000',currency:'ETB',created_at:'2026-12-01T08:00:00Z',credit_facility:{outstanding:'0',available:'0'},permissions:{deposit_players:true,withdraw_players:true,view_reports:true,create_agents:false}};
const accounts=[base,...Array.from({length:24},(_,i)=>({...base,id:'fixture-agent-'+i,public_id:100200+i,username:'QA_Agent_'+String(i+1).padStart(2,'0'),parent_id:base.id,balance:String((i+1)*12345),created_at:'2026-12-02T08:00:00Z'})),{...base,id:'fixture-player',public_id:100501,username:'QA_Player',name:'Isolated QA Player',role:'player',parent_id:base.id,balance:'23400'}];
const external={...accounts.at(-1),id:'fixture-external-player',public_id:100777,username:'QA_External_Player'};
const deposits=Array.from({length:12},(_,i)=>({id:'qa-deposit-'+i,transfer_id:'qa-transfer-'+i,transaction_id:'qa-transaction-'+i,request_id:'qa-request-'+i,user_id:'fixture-player',username:'QA_Player',public_id:100501,currency:'ETB',amount:String(1000+i*100),method:'agent',status:'completed',agent_username:'QA_Agent',created_at:'2026-12-06T08:00:00Z',notes:'Isolated QA record'}));
const withdrawals=[{...deposits[0],id:'qa-withdrawal-1',status:'pending'}];
const transactions=deposits.map((row,i)=>({...row,id:'qa-tx-'+i,group_id:'qa-group-'+i,kind:'agent_transfer',participant_count:2,amount:row.amount}));
const rounds=[{id:'qa-round-1',user_id:'fixture-player',username:'QA_Player',public_id:100501,game:'Isolated QA Game',bet:'100',payout:'0',product:'casino',status:'settled',created_at:'2026-12-06T08:00:00Z'}];
const calls=[];
export const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost:4183');
  const font=Object.values(liveReferenceFontAssets).find(asset=>asset.path===url.pathname);
  if(font){res.setHeader('content-type',font.contentType);return res.end(Buffer.from(font.base64,'base64'));}
  if(url.pathname==='/__qa_layout'){
    res.setHeader('content-type','text/html');
    const page=encodeURIComponent(url.searchParams.get('page')||'agents');
    return res.end('<!doctype html><title>Isolated Agent layout checks</title><style>body{margin:16px;font:14px Arial;display:flex;gap:20px;align-items:start}section{flex:none}iframe{border:1px solid #bbb;height:780px}</style>'+[360,390,430].map(width=>'<section><h1>'+width+' px</h1><iframe title="Agent '+width+' px" src="/?qa-role=agent#page='+page+'" style="width:'+width+'px"></iframe></section>').join(''));
  }
  if(url.pathname==='/__qa_calls'){res.setHeader('content-type','application/json');return res.end(JSON.stringify(calls));}
  if(url.pathname==='/'){
    if(url.searchParams.has('qa-role'))res.setHeader('set-cookie','qa_role='+url.searchParams.get('qa-role')+'; Path=/; SameSite=Lax');
    res.setHeader('content-type','text/html');return res.end(html);
  }
  if(url.pathname==='/assets/agent-reference-v2134.js'){res.setHeader('content-type','application/javascript');return res.end(candidate);}
  if(url.pathname.startsWith('/api/')){
    const role=req.headers.cookie?.match(/qa_role=(owner|agent)/)?.[1]||'agent';
    const user={...base,role,username:role==='owner'?'QA_Owner':'QA_Agent',permissions:role==='owner'?{...base.permissions,deposit_agents:true,withdraw_agents:true}:base.permissions};
    calls.push({method:req.method,path:url.pathname,search:url.search});
    res.setHeader('content-type','application/json');
    if(req.method!=='GET'){res.statusCode=403;return res.end(JSON.stringify({error:'Read-only isolated QA: no financial or account mutation.'}));}
    let value;
    const path=url.pathname.slice(5);
    if(path==='config')value={portal:'agent',currency:'ETB',games:[],site:'Superwin',telegram:{connected:false}};
    else if(path==='me')value=user;
    else if(path==='users')value=[user,...accounts.slice(1)];
    else if(path==='operations')value={deposits:[],withdrawals:[],rounds,transfers:[]};
    else if(path==='agent-payment-history')value={deposits,withdrawals};
    else if(path==='account-detail'){
      const account=[...accounts,external].find(row=>row.id===url.searchParams.get('id'))||user;
      value={user:account,wallet:{balance:account.balance},parent:account.parent_id?base:null,ledger:transactions,commissions:[{id:'qa-plan',name:'QA Deposit Plan',basis:'deposit',rate_bps:800,active:true}],operation_limits:{max_balance:'10000000',max_deposit:'1000000',max_withdrawal:'1000000'},credit_facility:{capacity:'0',available:'0',outstanding:'0'},permissions:user.permissions,sessions:[{id:'qa-session',created_at:'2026-12-06T08:00:00Z',ended_at:null,expires:Date.now()+3600000,application:'Back Office'}]};
    }
    else if(path==='account-payment-settings')value={city:'QA City',address:'QA Address',min_amount:'100',max_amount:'100000',mode:'epos',epos_enabled:true,schedule:{Friday:{open:'00:00',close:'23:59'},Monday:{open:'00:00',close:'23:59'},Sunday:{open:'00:00',close:'23:59'},Tuesday:{open:'00:00',close:'23:59'},Saturday:{open:'00:00',close:'23:59'},Thursday:{open:'00:00',close:'23:59'},Wednesday:{open:'00:00',close:'23:59'}},translations:{EN:{city:'QA City',address:'QA Address'},FR:{city:'QA City FR',address:'QA Address FR'}},channels:[{channel:'Telegram',contact:'qa_example',url:'https://example.test/qa'}]};
    else if(path==='transactions')value=transactions;
    else if(path==='transaction-details')value={transaction:transactions.find(row=>row.id===url.searchParams.get('id'))||transactions[0],participants:[{wallet_id:'qa-wallet-a',username:'QA_Agent',role:'agent',balance_before:'100000',balance_after:'99000',delta:'-1000'},{wallet_id:'qa-wallet-p',username:'QA_Player',role:'player',balance_before:'20000',balance_after:'21000',delta:'1000'}]};
    else if(path==='report-options')value={kinds:[{id:'agent_transfer',label:'Player Deposit From Balance'},{id:'agent_withdrawal',label:'Player Withdrawal'}],participant_roles:['owner','agent','player']};
    else if(path==='agent-operations')value={daily:[{id:'qa-calculation',day:'2026-12-06',username:'QA_Agent',deposit_minor:'18600',withdrawal_minor:'1000',earned_minor:'1488',paid_minor:'0',pending_minor:'1488'}]};
    else if(path==='notifications')value=[{id:'qa-unread-1',message:'Isolated first unread notification',created_at:'2026-12-06T08:00:00Z',read_at:null},{id:'qa-read-1',message:'Isolated read notification',created_at:'2026-12-06T08:01:00Z',read_at:'2026-12-06T09:00:00Z'},{id:'qa-unread-2',message:'Isolated second unread notification',created_at:'2026-12-06T08:02:00Z',read_at:null}];
    else if(path==='notification-preferences')value={muted:false};
    else if(path==='favourites')value=[];
    else if(path==='sync')value={revision:'qa-1'};
    else if(path==='commissions')value=[];
    else if(path==='lookup'){
      if(url.searchParams.get('q')==='restricted'){res.statusCode=403;value={error:'Account access denied'};}
      else value=url.searchParams.get('q')==='100777'?external:accounts.at(-1);
    }
    else {res.statusCode=404;value={error:'Unspecified isolated QA API: '+path};}
    return res.end(JSON.stringify(value));
  }
  try {const path=join(root,decodeURIComponent(url.pathname));if(!path.startsWith(root))throw Error('invalid');const body=await readFile(path);res.setHeader('content-type',url.pathname.endsWith('.css')?'text/css':url.pathname.endsWith('.js')?'application/javascript':url.pathname.endsWith('.svg')?'image/svg+xml':'application/octet-stream');res.end(body);}catch{res.statusCode=404;res.end('Not found');}
});
const port=Number(process.env.AGENT_QA_PORT||4183);
server.listen(port,'0.0.0.0',()=>console.log('Isolated Agent UI QA listening on '+port+'. Production requests and writes are unavailable.'));
