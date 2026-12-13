// Explicit, loopback-only browser fixture. No production credentials, bindings,
// provider sessions or financial writes are available in this process.
import{createServer}from'node:http';import{readFileSync}from'node:fs';import{gunzipSync}from'node:zlib';
import{patchAgentWorkspace,agentCreationCss}from'../agent-workspace/ui.mjs';import{workspaceCss}from'../agent-workspace/style.mjs';import{liveReferenceFontAssets}from'../agent-workspace/reference-assets.mjs';import{wordmark}from'../agent-workspace/wordmark.mjs';
if(process.env.SUPERWIN_CORE_BROWSER_QA!=='1')throw Error('EXPLICIT_LOOPBACK_BROWSER_FIXTURE_REQUIRED');
const unpack=name=>gunzipSync(Buffer.from(readFileSync(new URL('../core-owner-spin-20261210/baseline/'+name+'.gz.b64',import.meta.url),'utf8').trim(),'base64'));
const source=patchAgentWorkspace(unpack('agent-before-workspace.js').toString()),assets=JSON.parse(unpack('assets.json'));
const html=unpack('index.html').toString().replace('</head>','<style data-core-owner-fixture>'+workspaceCss+agentCreationCss+'</style></head>');
let writes=0;const calls=[];const creationUi=process.env.SUPERWIN_AGENT_CREATION_UI_QA==='1',roles=creationUi?['owner','agent','guest','master_agent','super_agent','sub_agent']:['owner','agent','guest'];
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),role=req.headers.cookie?.match(/core_role=(owner|agent|guest|master_agent|super_agent|sub_agent)/)?.[1]||'guest';
 if(creationUi&&url.pathname==='/api/agent-creation'&&req.method==='POST'){let text='';for await(const chunk of req)text+=chunk;const value=JSON.parse(text);writes++;res.writeHead(201,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,account:{id:'fixture-created-agent',public_id:'100901',username:value.username,tier:value.tier},parent:{username:'fixture_'+role}}));}
 if(req.method!=='GET'){writes++;res.writeHead(403,{'content-type':'application/json'});res.end(JSON.stringify({error:'Read-only isolated browser fixture'}));return;}
 if(url.pathname==='/__health'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({writes,calls:calls.length}));}
 if(url.pathname==='/'){
  const selected=url.searchParams.get('role');if(roles.includes(selected))res.setHeader('set-cookie','core_role='+selected+'; Path=/; SameSite=Lax');
  res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});return res.end(html);
 }
 if(url.pathname==='/assets/agent-reference-v2134.js'){res.writeHead(200,{'content-type':'application/javascript'});return res.end(source);}
 const font=[...Object.values(liveReferenceFontAssets),wordmark].find(a=>a.path===url.pathname);
 if(font){res.writeHead(200,{'content-type':font.contentType});return res.end(Buffer.from(font.base64,'base64'));}
 if(assets[url.pathname]){const a=assets[url.pathname];res.writeHead(200,{'content-type':a.contentType});return res.end(Buffer.from(a.base64,'base64'));}
 if(url.pathname.startsWith('/api/')){
  calls.push(url.pathname);res.setHeader('content-type','application/json');
  const user={id:'fixture-'+role,public_id:role==='owner'?100002:100100,username:role==='owner'?'lacaso':'fixture_agent',name:'Isolated fixture',role:['master_agent','super_agent','sub_agent'].includes(role)?'agent':role,status:'active',currency:'ETB',balance:'0',permissions:{deposit_players:true,withdraw_players:true}},agent={...user,id:'fixture-agent-record',username:'fixture_agent_record',role:'agent',public_id:100200,phone:'251922000000',address:'Fixture address',parent_id:user.id},player={...user,id:'fixture-player-record',public_id:100300,username:'251911000000',role:'player',parent_id:agent.id};
  const api=url.pathname.slice(5);let data;
  if(api==='config')data={portal:'agent',currency:'ETB',games:[],site:'Superwin',telegram:{connected:false}};
  else if(api==='me'){if(role==='guest'){res.statusCode=401;data={error:'Please log in'};}else data=user;}
  else if(api==='users')data=[user,agent,player];
  else if(api==='sync')data={revision:'fixture'};
  else if(api==='operations')data={deposits:[],withdrawals:[],rounds:[{id:'fixture-provider-round',user_id:player.id,username:player.username,public_id:player.public_id,game:'58069',game_id:'58069',round_id:'fixture-round',provider:'CasinoSoftwareAggregator',status:'observed',bet:'100',payout:'250',created_at:new Date().toISOString()}],transfers:[]};
  else if(api==='agent-payment-history'||api==='owner/payment-history')data={deposits:[],withdrawals:[]};
  else if(api==='account-detail')data={user:agent,wallet:{balance:'0'},ledger:[],commissions:[],operation_limits:{},permissions:user.permissions,sessions:[]};
  else if(api==='owner-payment-review')data={permissions:{review:true,withdraw:true},deposits:[{id:'fixture-deposit',username:'fixture_player',amount_minor:'10000',status:'pending',review_state:'VERIFIED'}],withdrawals:[{id:'fixture-withdraw',username:'fixture_player',amount_minor:'1000',status:'pending'}]};
  else if(api==='bt-management')data={settings:{telebirr_account:'0911000000',cbebirr_account:'0922000000',account_name:'Isolated fixture',revision:'1'},deposits:[],withdrawals:[],staff:[]};
  else if(api==='payment-settings')data={key_configured:true,owner_key_management:true,managed:true};
  else if(api==='owner/directory')data={accounts:[agent,player].filter(r=>!url.searchParams.get('role')||url.searchParams.get('role')==='all'||url.searchParams.get('role')===r.role||url.searchParams.get('role')==='staff'&&r.role==='agent'),counts:{agents:1,players:1,new_players:1},next:null};
  else if(api==='owner/summary')data={currency:'ETB',as_of:new Date().toISOString(),counts:{players:1,agents:1,new_players:1,signed_in:1,blocked_players:0},activity:{recent_players:1,returning_players:1,regular_players:0},payments:[],pending:[{type:'deposit',count:'1',amount_minor:'10000'}],winners:[]};
  else if(api==='owner/payment-records')data={rows:[{id:'fixture-payment',transaction_id:'fixture-transfer',request_id:'fixture-request',method:'agent',payment_method:'EPOS',status:url.searchParams.get('pending')==='true'?'pending':'completed',amount:'1200',created_at:'2026-12-10T10:20:00Z',player_external_id:'100300',player_username:player.username,agent_username:agent.username,operated_by:agent.username,address:'Fixture address',city:'Addis Ababa'}],total:'625',page:Number(url.searchParams.get('page')||1),size:Number(url.searchParams.get('size')||10),totals:{completed_count:'623',completed_amount:'63100'}};
  else if(api==='owner/transactions')data={rows:[{id:'fixture-transfer',group_id:'fixture-transfer',kind:'agent_transfer',amount:'1200',created_at:'2026-12-10T10:20:00Z',participant_count:2}],total:'625',totals:{deposit_amount:'63100',withdrawal_amount:'250'}};
  else if(api==='owner/performance')data={rows:[{...agent,created_at:'2026-12-01T10:00:00Z',signups:'10',ftd_count:'8',deposit_count:'623',deposit_amount:'63100',withdrawal_count:'1',withdrawal_amount:'250'}],total:'1',totals:{accounts:'1',signups:'10',ftd_count:'8',deposit_count:'623',deposit_amount:'63100',withdrawal_count:'1',withdrawal_amount:'250'}};
  else if(api==='transaction-details')data={transaction:{id:'fixture-transfer',kind:'agent_transfer',amount:'1200',created_at:'2026-12-10T10:20:00Z'},participants:[{wallet_id:agent.id,username:agent.username,role:'agent',balance_before:'3000',balance_after:'1800',delta:'-1200'},{wallet_id:player.id,username:player.username,role:'player',balance_before:'1000',balance_after:'2200',delta:'1200'}]};
  else if(api==='owner/audit')data={rows:[{id:'1',event:'owner_access_change',created_at:new Date().toISOString(),actor_username:'lacaso',target_username:agent.username,action:'status',value:'active',reason:'Account enabled'}],next:null};
  else if(api==='owner-funding')data={owner:{username:'lacaso',public_id:100002},currency:'ETB',balance_minor:'0',history:[]};
  else if(api==='dashboard/overview')data={currency:'ETB',officialBackend:{netBetsMinor:'100',netPayoutsMinor:'250',netGgrMovementMinor:'-150',debitMovementCount:'1',creditMovementCount:'1',reversalMovementCount:'0',roundIdsSeenCount:'1',movementsWithoutRoundIdCount:'0'}};
  else if(api==='report-options')data={kinds:[],participant_roles:[]};
  else if(api==='notification-preferences')data={muted:false};
  else if(creationUi&&api==='agent-creation'){const levels=['master_agent','super_agent','agent','sub_agent'],allowed=role==='owner'?levels:role==='guest'?[]:levels.slice(levels.indexOf(role)+1);data={actor:{id:user.id,username:'fixture_'+role,tier:role},currency:'ETB',allowed_tiers:allowed,can_create_agents:allowed.length>0,agent_tiers:[]};}
  else if(api==='agent-operations')data={daily:[]};
  else if(api==='telegram-settings')data={connected:false};
  else if(['notifications','favourites','transactions','commissions','sessions'].includes(api))data=[];
  else{res.statusCode=404;data={error:'Unspecified isolated fixture API'};}
  return res.end(JSON.stringify(data));
 }
 res.writeHead(404);res.end('Not found');
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,fixtureOnly:true})));
process.on('SIGTERM',()=>server.close(()=>process.exit()));
