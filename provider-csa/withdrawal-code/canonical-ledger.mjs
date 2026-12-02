import {fail} from './contract.mjs';
// All operations use the caller's transaction and existing canonical wallets.
// Kinds MUST be provided from the actual application's transfer-kind policy.
export function createCanonicalLedger({reserveKind,settleKind,refundKind}={}){
 if([reserveKind,settleKind,refundKind].some(x=>typeof x!=='string'||!x||x.length>100))fail('EXISTING_TRANSFER_KINDS_REQUIRED',503);
 async function move(client,{from,to,amount,id,kind,actor}){
  if(from===to)fail('INVALID_WITHDRAWAL_WALLET_TOPOLOGY',503);
  const wallets=await client.query('SELECT id,balance FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[from,to]]);
  if(wallets.rowCount!==2)fail('EXISTING_WALLET_REQUIRED',503);
  if(BigInt(wallets.rows.find(w=>w.id===from).balance)<BigInt(amount))fail('INSUFFICIENT_FUNDS',409);
  await client.query('UPDATE sw_rebuild.wallets SET balance=balance-$2::bigint WHERE id=$1',[from,amount]);
  await client.query('UPDATE sw_rebuild.wallets SET balance=balance+$2::bigint WHERE id=$1',[to,amount]);
  await client.query('INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor) VALUES($1,$2,$3,$4::bigint,$5,$6)',[id,from,to,amount,kind,actor]);
  await client.query('INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,$2,-$4::bigint),($1,$3,$4::bigint)',[id,from,to,amount]);
  return id;
 }
 async function verify(client,ticket){
  const r=await client.query(`SELECT t.sender,t.recipient,t.amount,t.kind,t.actor,
   (SELECT count(*) FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id) legs,
   (SELECT delta FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id AND wallet_id=t.sender) debit,
   (SELECT delta FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id AND wallet_id=t.recipient) credit
   FROM sw_rebuild.transfers t WHERE t.id=$1 FOR SHARE OF t`,[ticket.reserve_transfer_id]);
  const row=r.rows[0],amount=BigInt(ticket.amount_minor);
  if(!row||row.actor!==ticket.player_id||row.sender!==ticket.player_id||row.recipient!==ticket.hold_wallet_id||BigInt(row.amount)!==amount||row.kind!==reserveKind||Number(row.legs)!==2||row.debit===null||row.credit===null||BigInt(row.debit)!==-amount||BigInt(row.credit)!==amount)fail('WITHDRAWAL_RESERVATION_LEDGER_MISMATCH',409);
 }
 return {
  reserve:(client,ticket)=>move(client,{from:ticket.player_id,to:ticket.hold_wallet_id,amount:ticket.amount_minor,id:`cash-hold:${ticket.id}`,kind:reserveKind,actor:ticket.player_id}),
  verify,
  async settle(client,ticket,actor){await verify(client,ticket);return ticket.hold_wallet_id===ticket.agent_id?null:move(client,{from:ticket.hold_wallet_id,to:ticket.agent_id,amount:ticket.amount_minor,id:`cash-settle:${ticket.id}`,kind:settleKind,actor});},
  refund:(client,ticket,actor)=>move(client,{from:ticket.hold_wallet_id,to:ticket.player_id,amount:ticket.amount_minor,id:`cash-refund:${ticket.id}`,kind:refundKind,actor}),
 };
}
