// Apply after the original native source checks. Both endpoints must use the
// reservation's stored account, even when the player's parent has changed.
export function requireWithdrawalAssignee(source) {
  const edits = [
    ['AND (agent_id=$3 OR agent_id IS NULL AND $3=$4) ORDER BY created_at DESC LIMIT 1",[i.id,String(r.code),e.id,i.parent_id]',
     'AND agent_id=$3 ORDER BY created_at DESC LIMIT 1",[i.id,String(r.code),e.id]'],
    ['String(s.agent_id||o.parent_id)!==String(a.id)',
     '!s.agent_id||!a.id||String(s.agent_id)!==String(a.id)']
  ];
  for (const [before, after] of edits) {
    if (source.split(before).length !== 2) throw Error('WITHDRAWAL_ASSIGNEE_SOURCE_DRIFT');
    source = source.replace(before, () => after);
  }
  return source;
}
