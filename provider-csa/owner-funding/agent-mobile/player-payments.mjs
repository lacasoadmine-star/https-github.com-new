export const agentPaymentsRevision = 'agent-payments-20261206-r9';
export const agentPaymentsCss = `
.app.agent .am-player-payments{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}
.app.agent .am-player-payments button{min-height:44px;padding:8px 14px;border:1px solid #079ab7;border-radius:7px;background:#fff;color:#087c95;font:600 15px/1.25 system-ui}
.app.agent .am-player-payments button:first-child{background:#079ab7;color:#fff}
@media(max-width:699px){.app.agent .am-player-payments{padding:0 12px}.app.agent .am-player-payments button{flex:1}}
`;

function changeOnce(source,before,after) {
  const pieces=source.split(before);
  if(pieces.length!==2)throw Error('Agent payments source drift: '+before.slice(0,72));
  return pieces.join(after);
}

// Both actions enter the same existing authenticated forms. The server still
// authorizes the assigned player, wallet source, and cash withdrawal ticket.
export function patchPlayerPaymentControls(source) {
  const anchor='U&&a.jsxs("button",{className:"search-summary"';
  const actions='h==="players"&&a.jsxs("div",{className:"am-player-payments",children:[a.jsx("button",{type:"button",onClick:()=>Ee("transfer",{targetRole:"player"}),children:"Deposit"}),a.jsx("button",{type:"button",onClick:()=>Je("cash-withdrawals"),children:"Withdrawal"})]}),';
  source=changeOnce(source,anchor,actions+anchor);
  source=changeOnce(source,'onClick:()=>E==="Deposit"?Ee("deposit-target"):E==="Withdraw"?Ee("withdraw-target"):',
    'onClick:()=>E==="Deposit"?(d?.role==="owner"?Ee("deposit-target"):Ee("transfer",{targetRole:"player"})):E==="Withdraw"?(d?.role==="owner"?Ee("withdraw-target"):(x(null),Je("cash-withdrawals"))):');
  const start='h==="cash-withdrawals"&&a.jsxs(a.Fragment,{children:[';
  const form='a.jsx(yy,{action:ve,busy:D})';
  source=changeOnce(source,start+'a.jsx(SRAgentPayments',start+form+',a.jsx(SRAgentPayments');
  return changeOnce(source,',a.jsx(yy,{action:ve,busy:D})]}),h==="tournaments"',']}),h==="tournaments"');
}

export function patchPlayerPaymentWrapper(source) {
  const pipeline='patchAgentMobile(patchAgentReferenceUi(patchAgentRoleUi(patchPortalEntry(patchAgentFinanceUi(patchOverviewUi(patchOwnerFundingUi(source)))))))';
  source=changeOnce(source,pipeline,'patchPlayerPaymentControls('+pipeline+')');
  source=changeOnce(source,'compactReferenceCss+mobileWorkflowCss','compactReferenceCss+mobileWorkflowCss+agentPaymentsCss');
  source=changeOnce(source,'agent-brand-20261206-r8',agentPaymentsRevision);
  return "import {patchPlayerPaymentControls,agentPaymentsCss} from './agent-mobile/player-payments.mjs';\n"+source;
}
