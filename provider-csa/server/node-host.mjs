import {mixedSessions,checkPostings} from './provider-postings.mjs';
import {checkProviderDay} from "./daily-provider.mjs";
import {startWinTime} from './win-time.mjs';
import {createCreditInbox,settlementSnapshot} from './credit-inbox.mjs';
import {auditCash} from './cash-audit.mjs';
import {auditRoundScope} from './callback-scope.mjs';
import './wallet-repeat-install.mjs';
import {register} from 'node:module';
import {createWalletExpressServer} from './express-server.mjs';
import pg from 'pg';
import {createSchemaDiagnostic} from './schema-diagnostic.mjs';
import {createOperatorInspection} from './operator-inspect.mjs';
import {preparePaidRounds} from './winner-index.mjs';
import {runAwards} from './daily-awards.mjs';
import {dailyRace,startDailyRace} from './daily-race.mjs';
import {createWinnersReader} from './winners.mjs';
import {createOwnerFunding} from './owner-funding.mjs';
import {auditPlaySchema} from './play-schema-audit.mjs';
import {installActivePlayLease,createStakeRenewal} from './active-play-lease.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createBalanceDiagnostics} from './balance-diagnostics.mjs';
import {createFairBalanceQueue} from './fair-balance-queue.mjs';
import {observeWalletReleases} from './wallet-lock-admission.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {warmBalancePool} from './warm-balance-pool.mjs';
import {auditWithdrawalLedger} from './withdrawal-ledger-audit.mjs';
import {createOwnerAccounts} from './owner-accounts.mjs';
import {createOwnerManagement} from './owner-management.mjs';
import {checkAgentAccess} from './agent-access.mjs';
import {createAgentRegistration} from './agent-registration.mjs';
import {createSelfDeposits,installSelfDeposits} from './self-deposit.mjs';
import{createPromotionControl}from'./promotion-control.mjs';
import {createManagementFinance} from './management-finance.mjs';
import {checkReports,launchMonitor} from './owner-operations.mjs';
import {createControlCenter} from './control-center.mjs';
import {createWalletActivity, readCashbackReadiness, checkLossCoverage} from './wallet-activity.mjs';
import {CALLBACK_PATH} from './contract.mjs';
import {createWalletCallbackTiming} from './wallet-callback-timing.mjs';
import {createCreditRecovery} from './credit-recovery.mjs';
import {createCallbackAffinity,createPlaySessionAdmission,withActivePlayRenewal} from './play-session-scope.mjs';
import {prepareMultiGameIndex} from './per-game-play-index.mjs';
import {installDatabaseFaultIsolation} from './database-fault-isolation.mjs';
installDatabaseFaultIsolation(pg.Pool);
register('./wallet-stable-player.mjs',import.meta.url,{data:{target:new URL('./wallet.mjs',import.meta.url).href}});
const checkPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:2000,
 options:'-c default_transaction_read_only=on -c statement_timeout=5000ms -c lock_timeout=750ms'});
void checkAgentAccess(checkPool).catch(()=>console.warn('registration_readiness unavailable')).finally(()=>checkPool.end());
const {default:app,closeWalletPool}=await import('./wallet.mjs');
const createPool=()=>new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:1500,idleTimeoutMillis:1000});
await installActivePlayLease(createPool);
void auditPlaySchema(createPool);
void auditWithdrawalLedger(createPool);
const diagnostic=createSchemaDiagnostic({createPool}),operatorInspection=createOperatorInspection({createPool});
const winnersPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:1500,idleTimeoutMillis:60000,application_name:'sw_day_readonly',
 options:'-c default_transaction_read_only=on -c statement_timeout=15000ms -c lock_timeout=750ms -c work_mem=48MB -c max_parallel_workers_per_gather=0 -c jit=off -c join_collapse_limit=1'});
winnersPool.on('error',()=>console.warn('sw_day_readonly_idle'));
const winners=createWinnersReader({pool:winnersPool});
const withReceipts=process.env.SW_DAILY_RACE==='reserve';
const awardPool=withReceipts?new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,
 application_name:'sw_race_bonus',connectionTimeoutMillis:1500}):null;
awardPool?.on('error',()=>console.warn('race_bonus_idle'));
const racePool=(withReceipts||process.env.SW_DAILY_RACE==='preview')?new pg.Pool({
 connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:1500,
 application_name:'sw_race_readonly',options:'-c default_transaction_read_only=on -c statement_timeout=4500ms -c lock_timeout=150ms -c max_parallel_workers_per_gather=0 -c jit=off'
}):null;
racePool?.on('error',()=>console.warn('race_reader_idle'));
const race=racePool?dailyRace({pool:racePool,withReceipts,account:process.env.CSA_KEY_ID}):null;
const fundingPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:3,connectionTimeoutMillis:2000,idleTimeoutMillis:1000});
const reportPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:2000,idleTimeoutMillis:15000,
 application_name:'sw_agent_reports',options:'-c default_transaction_read_only=on -c jit=off -c max_parallel_workers_per_gather=0'});
reportPool.on('error',()=>console.warn('sw_agent_reports_idle'));
const ownerFunding=createOwnerFunding({pool:fundingPool,onError:event=>console.error(JSON.stringify(event))});
const ownerManagement=createOwnerManagement({pool:fundingPool,reportPool,onError:event=>console.error(JSON.stringify(event))});
const ownerAccounts=createOwnerAccounts({pool:fundingPool,onError:event=>console.error(JSON.stringify(event))});
const agentCreation=createAgentRegistration({pool:fundingPool,onError:event=>console.error(JSON.stringify(event))});
const paymentPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:4,connectionTimeoutMillis:1500,idleTimeoutMillis:1000});
await installSelfDeposits(paymentPool);
const selfDeposits=createSelfDeposits({pool:paymentPool,onError:event=>console.error(JSON.stringify(event))});
const promotionControl=createPromotionControl({pool:paymentPool,onError:event=>console.error(JSON.stringify(event))});
const managementFinance=createManagementFinance({pool:fundingPool,onError:event=>console.error(JSON.stringify(event))});
const walletActivity=createWalletActivity({pool:fundingPool});
// Owner totals and the launch monitor never occupy the movement or
// funding pool. PostgreSQL enforces read-only queries on this connection.
const operationsPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:1500,idleTimeoutMillis:60000,
 application_name:'sw_operations_readonly',options:'-c default_transaction_read_only=on -c statement_timeout=15000ms -c lock_timeout=400ms -c work_mem=32MB -c jit=off -c max_parallel_workers_per_gather=0'});
operationsPool.on('error',()=>console.warn('sw_operations_idle'));
const monitor=launchMonitor(operationsPool,process.env.CSA_KEY_ID);
const refreshLimits=()=>void monitor.refresh().catch(()=>console.warn('Owner game limit refresh unavailable'));
const limitTimer=setInterval(refreshLimits,30000);
limitTimer.unref();
refreshLimits();
const controlCenter=createControlCenter({pool:fundingPool,reportPool,operationsPool,refreshLimits,onError:event=>console.error(JSON.stringify(event))});
const fastCallbacks='-c jit=off -c max_parallel_workers_per_gather=0';
const balancePool=new pg.Pool({connectionString:process.env.DATABASE_URL,options:fastCallbacks,min:4,max:16,connectionTimeoutMillis:1000,idleTimeoutMillis:60000});
const movementPool=new pg.Pool({connectionString:process.env.DATABASE_URL,options:fastCallbacks,min:4,max:16,connectionTimeoutMillis:1000,idleTimeoutMillis:60000});
const retiredPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:400,idleTimeoutMillis:10000});
const creditRecoveryPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:4,min:1,connectionTimeoutMillis:350,idleTimeoutMillis:60000,
 options:'-c default_transaction_read_only=on -c statement_timeout=150ms -c lock_timeout=100ms'});
creditRecoveryPool.on('error',()=>console.error(JSON.stringify({event:'csa_credit_recovery_connection_error'})));
const recoverCredit=createCreditRecovery({pool:creditRecoveryPool,accountId:process.env.CSA_KEY_ID});
observeWalletReleases(movementPool,retiredPool);
const sessionScopePool=new pg.Pool({connectionString:process.env.DATABASE_URL,min:1,max:2,connectionTimeoutMillis:150,idleTimeoutMillis:60000,
 options:'-c statement_timeout=250ms -c lock_timeout=150ms'});
const playLaunchPool=new pg.Pool({connectionString:process.env.DATABASE_URL,min:2,max:12,connectionTimeoutMillis:1000,idleTimeoutMillis:60000});
const playActivePool=new pg.Pool({connectionString:process.env.DATABASE_URL,min:2,max:8,connectionTimeoutMillis:1000,idleTimeoutMillis:60000});
balancePool.on('error',()=>console.error(JSON.stringify({event:'csa_balance_connection_error'})));
movementPool.on('error',()=>console.error(JSON.stringify({event:'csa_movement_connection_error'})));
const playPools=[playLaunchPool,playActivePool];
for(const p of [retiredPool,sessionScopePool,...playPools])p.on('error',()=>console.error(JSON.stringify({event:'csa_session_scope_connection_error'})));
const diagnose=createBalanceDiagnostics({pool:balancePool,accountId:process.env.CSA_KEY_ID});
await Promise.all([balancePool,movementPool,...playPools].map(pool=>warmBalancePool(pool)));
const queue=createCallbackQueue({concurrency:16});
const movementQueue=createCallbackQueue({concurrency:16});
// A signed late settlement still needs the original wallet decision. Give
// old grants separate capacity without rejecting queued money after 1s.
const retiredQueue=createCallbackQueue({concurrency:2});
const stakeLeasePool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:400,idleTimeoutMillis:15000,
 application_name:'sw_stake_lease',options:'-c statement_timeout=250ms -c lock_timeout=100ms -c jit=off'});
stakeLeasePool.on('error',()=>console.warn('sw_stake_lease_idle'));
const resolveAffinity=createCallbackAffinity({pool:sessionScopePool,accountId:process.env.CSA_KEY_ID});
const playActions=['create','open','heartbeat','end'];
const playTiming=createWalletCallbackTiming({kinds:playActions,event:'csa_play_action_timing'});
const playRejected={create:0,open:0,heartbeat:0,end:0};
const launchQueue=createFairBalanceQueue({concurrency:12,maxPending:12000,maxWaitMs:0,maxPendingPerPlayer:4});
const activeQueue=createFairBalanceQueue({concurrency:8,maxPending:6000,maxWaitMs:0,maxPendingPerPlayer:4});
const admit=createPlaySessionAdmission({
 launch:{pool:playLaunchPool,queue:launchQueue},active:{pool:playActivePool,queue:activeQueue},
 connectionString:process.env.DATABASE_URL,observe:playTiming.observe,
 rejected:action=>{playRejected[action]++;},
});
const playSession=withActivePlayRenewal(request=>app.fetch(request),{pool:sessionScopePool,accountId:process.env.CSA_KEY_ID,admit,blocked:monitor.blocked});
const retiredCounts={balance:0,debit:0,credit:0};
let joinedMovements=0;
const callbackTiming=createWalletCallbackTiming({byGame:true});
function observeCallback(kind,ms,positiveOK,gameId){
 callbackTiming.observe(kind,ms,positiveOK,gameId);
 if(positiveOK===true||kind==='rollback')winners.notify();
}
const proofTiming=createWalletCallbackTiming({kinds:['verified','other'],event:'sw_credit_delivery_ms'});
const timingTimer=setInterval(()=>{
 callbackTiming.flush();proofTiming.flush();
 playTiming.flush();
 if(joinedMovements){
  console.info(JSON.stringify({event:'csa_duplicate_movements_joined',count:joinedMovements}));
  joinedMovements=0;
 }
 if(playActions.some(action=>playRejected[action])){
  console.warn(JSON.stringify({event:'csa_play_admission_rejected',...playRejected}));
  for(const action of playActions)playRejected[action]=0;
 }
 if(retiredCounts.balance||retiredCounts.debit||retiredCounts.credit){
  console.info(JSON.stringify({event:'csa_retired_callbacks_isolated',...retiredCounts}));
  retiredCounts.balance=retiredCounts.debit=retiredCounts.credit=0;
 }
},60_000);
timingTimer.unref();
console.info(JSON.stringify({event:'csa_callback_admission_installed',balanceConnections:16,movementConnections:16,movementActivePerPlayer:1,releaseWakeups:true,lateMovementConnections:2,busyAdmissionErrors:false,originalFinancialHandlerRetained:true,financialWrites:0}));
console.info(JSON.stringify({event:'csa_play_admission_installed',launchConnections:12,activeConnections:8,originalPlayHandlerRetained:true}));
const callbacks=withBalanceSnapshots({async fetch(request){
 const path=new URL(request.url).pathname;
 if(path===CALLBACK_PATH)return app.fetch(request);
 if(mixedSessions(request))return Response.json({error:'LOGIN_REQUIRED'},{status:401,headers:{'cache-control':'private, no-store'}});
 if(path==='/api/csa/play-session')return playSession(request);
 if(race&&path==='/api/csa/daily-race')return race.handle(request);
 return await walletActivity(request)||await managementFinance(request)||await promotionControl(request)||await selfDeposits(request)||await controlCenter(request)||await agentCreation(request)||await ownerManagement(request)||await ownerAccounts(request)||await ownerFunding(request)||await winners(request)||await operatorInspection(request)||await diagnostic(request)||app.fetch(request);
}},{renewStake:createStakeRenewal(stakeLeasePool,process.env.CSA_KEY_ID),pool:balancePool,diagnose,queue,movementPool,movementQueue,walletLockAdmission:true,observeTiming:observeCallback,resolveAffinity,retiredPool,retiredQueue,onRetired:type=>{retiredCounts[type]++;},onMovementJoined:()=>{joinedMovements++;},recoverCredit});
const inboxPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:8,min:2,connectionTimeoutMillis:1400,idleTimeoutMillis:30000,
 application_name:'sw_verified_inbox',options:'-c statement_timeout=1400ms -c lock_timeout=120ms -c jit=off'});
inboxPool.on('error',()=>console.warn('sw_inbox_connection_error'));
// Keep a small number of sockets ready after quiet intervals without
// increasing pool limits. A missed warmup leaves normal checkout available.
for(const pool of [sessionScopePool,inboxPool]){
 await warmBalancePool(pool,{count:pool.options.min}).catch(()=>console.warn('sw_callback_warmup_deferred'));
}
const creditInbox=await createCreditInbox({pool:inboxPool,application:callbacks});
const server=createWalletExpressServer({...callbacks,creditInbox:{...creditInbox,
 async accept(request,payload,raw,options){
  if(options.poll)return creditInbox.accept(request,payload,raw,options);
  const start=performance.now();
  const result=await creditInbox.accept(request,payload,raw,options);
  proofTiming.observe(result.headers.has('x-sw-credit-proof')?'verified':'other',performance.now()-start);
  return result;
 }
}});
setTimeout(()=>void settlementSnapshot(createPool,process.env.CSA_KEY_ID),27000).unref();
setTimeout(()=>void auditCash(operationsPool,process.env.CSA_KEY_ID),37000).unref();
server.listen({port:Number(process.env.PORT||3000),host:'0.0.0.0',backlog:8192});
const winTimePool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,application_name:'sw_win_time',connectionTimeoutMillis:2500,idleTimeoutMillis:30000});
winTimePool.on('error',()=>console.warn('sw_win_time_idle'));
const stopRace=race?startDailyRace(race,{processAwards:awardPool?report=>runAwards(awardPool,process.env.CSA_KEY_ID,report):null}):null;
const stopWinTime=startWinTime(winTimePool,process.env.CSA_KEY_ID);
const cashbackAudit=setTimeout(async()=>{
 const evidence=await readCashbackReadiness(fundingPool);
 console.info(JSON.stringify({event:'cashback_settlement_readiness',available:Boolean(evidence),...evidence}));
},2500);
cashbackAudit.unref();
const reviewPostings=()=>void checkPostings(operationsPool,process.env.CSA_KEY_ID);
setTimeout(reviewPostings,48000).unref();
setInterval(reviewPostings,3600000).unref();
setTimeout(()=>void checkProviderDay(operationsPool,process.env),22000).unref();
setTimeout(()=>void checkLossCoverage(operationsPool,process.env.CSA_KEY_ID),12000).unref();
setTimeout(()=>void checkReports(operationsPool,process.env),15000).unref();
// Prepare only an additive online index. Operator activation waits until the
// compatible replicas and matching per-game browser receipts are live.
void prepareMultiGameIndex(createPool);
setTimeout(()=>void preparePaidRounds(createPool),3000).unref();
setTimeout(()=>void auditRoundScope(createPool,process.env.CSA_KEY_ID),22000).unref();
process.on('SIGTERM',()=>{stopRace?.();stopWinTime();clearInterval(timingTimer);server.close(()=>{
 callbackTiming.flush();proofTiming.flush();playTiming.flush();
 void creditInbox.close().finally(()=>inboxPool.end());
 for(const pool of [winnersPool,operationsPool,reportPool,fundingPool,balancePool,movementPool,retiredPool,creditRecoveryPool,sessionScopePool,stakeLeasePool,...playPools])void pool.end();
 void awardPool?.end();
 void racePool?.end();
 void paymentPool.end();
 void closeWalletPool();
});server.closeIdleConnections();});
