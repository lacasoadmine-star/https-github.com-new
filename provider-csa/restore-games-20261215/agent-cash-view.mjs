// Exact patch for the Owner's User Transactions component in Agent 118.
// The assembled asset uses the existing authenticated, filtered report.
export function playerPayments(source){
 function change(before,after){
  if(source.split(before).length!==2)throw Error('Unexpected Agent source');
  source=source.replace(before,()=>after);
 }
 change("filters[key].length===16?filters[key]+':00+03:00':filters[key]","filters[key].length===16?filters[key]+(key==='to'?':59.999+03:00':':00+03:00'):filters[key]");
 change("row.kind==='agent_transfer'?'Deposit From Balance'","row.transfer_class==='staff_funding'?'Staff Funding':row.kind==='agent_transfer'?'Deposit From Balance'");
 change("['Total Deposit',AWMoney(load.data?.totals?.deposit_amount)],['Total Withdrawals',AWMoney(load.data?.totals?.withdrawal_amount)]","['Player Deposits',load.data?.totals?.deposit_amount!=null?AWMoney(load.data.totals.deposit_amount):'—'],['Player Withdrawals',load.data?.totals?.withdrawal_amount!=null?AWMoney(load.data.totals.withdrawal_amount):'—'],['Staff Funding',load.data?.totals?.staff_funding_amount!=null?AWMoney(load.data.totals.staff_funding_amount):'—']");
 return source;
}
