// Generated read-only diagnostic SQL; keep identical to the wallet reader.
export const WINNERS_PLAN_SQL="SELECT u.public_id::text AS public_id,c.game_id,c.round_id,\n sum(c.amount_minor)::text AS amount_minor,max(c.created_at) AS played_at\n FROM sw_csa.transactions c JOIN sw_rebuild.users u ON u.id=c.user_id\n JOIN sw_rebuild.transfers t ON t.id=c.transfer_id AND t.recipient=c.user_id\n AND t.amount=c.amount_minor AND t.kind='win'\n WHERE c.account_id=$1 AND c.currency='ETB' AND c.movement_type='credit'\n AND c.result_status='OK' AND NOT c.rollback AND c.amount_minor>0\n AND c.game_id IS NOT NULL AND c.round_id IS NOT NULL\n AND c.created_at >=$2 AND c.created_at <=$3 AND u.role='player' AND u.status='active'\n AND NOT EXISTS(SELECT 1 FROM sw_csa.transactions reversed\n WHERE reversed.account_id=c.account_id AND reversed.player_id=c.player_id\n AND reversed.user_id=c.user_id AND reversed.currency=c.currency\n AND reversed.movement_type='debit' AND reversed.rollback AND reversed.result_status='OK'\n AND (reversed.original_transaction_id=c.transaction_id OR\n      (reversed.original_transaction_id IS NULL AND reversed.round_id=c.round_id AND\n       (reversed.game_id=c.game_id OR reversed.game_id IS NULL))))\n GROUP BY u.public_id,c.user_id,c.game_id,c.round_id\n ORDER BY sum(c.amount_minor) DESC,max(c.created_at) DESC,c.game_id LIMIT 10";
export async function auditWinnerPlan(db,log=event=>console.info(JSON.stringify(event))){
 try{await db.transaction(async c=>{
  await c.query('SET TRANSACTION READ ONLY');await c.query("SET LOCAL statement_timeout='2000ms'");
  await c.query('SET LOCAL join_collapse_limit=1');
  const accounts=await c.query('SELECT DISTINCT account_id FROM sw_csa.players LIMIT 2');if(accounts.rows.length!==1)return;
  const settings=(await c.query("SELECT current_setting('jit') AS jit,current_setting('jit_above_cost') AS jit_above_cost,current_setting('work_mem') AS work_mem,current_setting('join_collapse_limit') AS join_collapse_limit")).rows[0];
  const now=new Date(),local=new Date(now.getTime()+10800000),start=new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),1)-10800000);
  const plan=(await c.query('EXPLAIN (FORMAT JSON) '+WINNERS_PLAN_SQL,[accounts.rows[0].account_id,start,now])).rows[0]['QUERY PLAN'][0];
  const nodes=[];const walk=p=>{if(!p||nodes.length>=64)return;const safe=s=>typeof s==='string'&&/^[a-zA-Z0-9_ -]{1,128}$/.test(s)?s:undefined;nodes.push({type:safe(p['Node Type']),relation:safe(p['Relation Name']),index:safe(p['Index Name']),rows:p['Plan Rows'],cost:p['Total Cost']});for(const child of p.Plans||[])walk(child);};walk(plan.Plan);
  log({event:'csa_winners_read_plan',period:'month',settings,nodes,jitFunctions:plan.JIT?.Functions||0,readOnly:true,financialWrites:0});
 });}catch(error){log({event:'csa_winners_plan_unavailable',code:/^[A-Z0-9]{5}$/.test(error?.code)?error.code:'UNAVAILABLE',financialWrites:0});}
}
export function repairWinnerPlanRuntime(source){
 const anchor='var ps=!1;setInterval';if(source.split(anchor).length!==2||source.includes('function swAuditWinnerPlan('))throw Error('NATIVE_PLAN_BOOT_CHANGED');
 return 'const swWinnerPlanSql='+JSON.stringify(WINNERS_PLAN_SQL)+';\n'+auditWinnerPlan.toString().replace('auditWinnerPlan(','swAuditWinnerPlan(').replaceAll('WINNERS_PLAN_SQL','swWinnerPlanSql')+'\n'+source.replace(anchor,'void swAuditWinnerPlan(ne);'+anchor);
}
