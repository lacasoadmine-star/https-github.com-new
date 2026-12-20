// Accept only known native lookup and settlement pairs after the pinned source checks.
export function requireWithdrawalAssignee(source) {
  const lookup = 'SELECT id,amount,status,created_at,paid_by FROM withdrawals WHERE user_id=$1 AND method=\'agent\' AND cash_code=$2';
  const tail = ' ORDER BY created_at DESC LIMIT 1",[i.id,String(r.code)';
  const check = 'await In(i,a,o),';
  const player = 'String(o.public_id)!==String(r.player_id)';
  const deny = '&&B("Withdrawal not found",404)';
  const variants = [
    [lookup+' AND (agent_id=$3 OR agent_id IS NULL AND $3=$4)'+tail+',e.id,i.parent_id]',
     check+'('+player+'||String(s.agent_id||o.parent_id)!==String(a.id))'+deny],
    [lookup+tail+']',check+player+deny]
  ];
  const matches = variants.filter(pair=>pair.every(part=>source.split(part).length===2));
  if (matches.length!==1 || source.split(lookup).length!==2) {
    const counts = [lookup,tail,check,player,deny,'s.agent_id','agent_id IS NULL','swWithdrawalDepositor','cash_code=$2','INSERT INTO withdrawals',...variants.flat()].map(s=>source.split(s).length-1);
    throw Error('WITHDRAWAL_ASSIGNEE_SOURCE_DRIFT '+counts.join(','));
  }
  const [query,guard]=matches[0];
  return source.replace(query,()=>lookup+' AND agent_id=$3'+tail+',e.id]')
    .replace(guard,()=>check+'('+player+'||!s.agent_id||!a.id||String(s.agent_id)!==String(a.id))'+deny);
}
