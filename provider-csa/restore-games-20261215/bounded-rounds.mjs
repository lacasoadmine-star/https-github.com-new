// Native Railway report selector. No credentials, permissions, balance writes or service settings.
// Apply only within the existing, verified official rounds report boundary.
export function readRecentRounds(source){
 const a=source.indexOf('async function swReadOfficialOperationRounds('),b=source.indexOf('async function swAuditOfficialOperationRounds(',a)
 if(a<0||b<=a)throw Error('Missing report boundary')
 let region=source.slice(a,b)
 function edit(old,next){
  if(region.split(old).length!==2)throw Error('Unrecognized report source')
  region=region.replace(old,()=>next)
 }
 edit(`JOIN sw_csa.transactions t ON t.account_id=$5 AND t.player_id=r.player_id
    AND t.user_id=r.user_id AND t.round_id=r.round_id
    AND t.currency='ETB' AND t.result_status='OK'`,`CROSS JOIN LATERAL (
     SELECT z.* FROM sw_csa.transactions z
     WHERE z.account_id=$5 AND z.player_id=r.player_id AND z.user_id=r.user_id
       AND z.round_id=r.round_id AND z.currency='ETB' AND z.result_status='OK'
     OFFSET 0
   ) t`)
 return narrowRoundRead(source.slice(0,a)+region+source.slice(b))
}
function narrowRoundRead(source){
 const begin=source.indexOf("async function swReadOfficialOperationRounds("),end=source.indexOf("async function swAuditOfficialOperationRounds(",begin);
 if(begin<0||end<=begin)throw Error("Missing report boundary");
 const body=source.slice(begin,end);
 const start=body.indexOf("), latest AS MATERIALIZED (");
 const stop=body.indexOf("), recent AS MATERIALIZED (",start);
 if(start<0||stop<=start||body.indexOf("), latest AS MATERIALIZED (",start+1)>0||
   !body.slice(start,stop).includes("ORDER BY t.created_at DESC,t.transaction_id DESC LIMIT 2000"))throw Error("Unknown round read");
 // Keep the existing visibility predicate. At the sample boundary include
 // every tied timestamp, then order the visible rows by the original key.
 // A smaller scope can need older rows; fill the exact gap from each
 // eligible player's own index. The newest N per player cover the global N.
 const read=`), sample AS MATERIALIZED (
   SELECT z.user_id,z.player_id,z.game_id,z.play_session_id,z.account_id,z.round_id,z.created_at,z.transaction_id
   FROM sw_csa.transactions z
   WHERE z.account_id=$5 AND z.currency='ETB' AND z.result_status='OK'
     AND z.round_id IS NOT NULL AND z.created_at>=now()-interval '31 days'
   ORDER BY z.created_at DESC FETCH FIRST 8192 ROWS WITH TIES
  ), picked AS MATERIALIZED (
   SELECT s.* FROM sample s JOIN visible u ON u.id=s.user_id
   ORDER BY s.created_at DESC,s.transaction_id DESC LIMIT 2000
  ), gap AS MATERIALIZED (
   SELECT min(s.created_at) AS cutoff,2000-(SELECT count(*) FROM picked) AS need
   FROM sample s HAVING count(*)>=8192 AND (SELECT count(*) FROM picked)<2000
  ), tail AS MATERIALIZED (
   SELECT v.* FROM gap g CROSS JOIN LATERAL (
    SELECT t.* FROM visible u CROSS JOIN LATERAL (
     SELECT z.user_id,z.player_id,z.game_id,z.play_session_id,z.account_id,z.round_id,z.created_at,z.transaction_id
     FROM sw_csa.transactions z
     WHERE z.user_id=u.id AND z.account_id=$5 AND z.currency='ETB' AND z.result_status='OK'
      AND z.round_id IS NOT NULL AND z.created_at>=now()-interval '31 days' AND z.created_at<g.cutoff
     ORDER BY z.created_at DESC,z.transaction_id DESC LIMIT g.need
    ) t ORDER BY t.created_at DESC,t.transaction_id DESC LIMIT g.need
   ) v
  ), latest AS MATERIALIZED (
   SELECT t.*,coalesce(t.game_id,p.game_id) AS report_game_id
   FROM (SELECT * FROM picked UNION ALL SELECT * FROM tail) t
   LEFT JOIN LATERAL (
    SELECT s.game_id FROM sw_csa.play_sessions s
    WHERE t.game_id IS NULL AND s.id=t.play_session_id AND s.account_id=t.account_id AND s.user_id=t.user_id
    LIMIT 1
   ) p ON true
  `;
 return source.slice(0,begin+start)+read+source.slice(begin+stop);
}
