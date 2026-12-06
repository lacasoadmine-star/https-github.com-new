export const mobileWorkflowCss = `
.app.agent{--am-ink:#143526;--am-paper:#f6f8f3;--am-mist:#eaf2e7;--am-line:#dce7dc;--am-accent:#226541;--am-muted:#52645a}
.app.agent[data-agent-role] .agent-header{background:#15382a;color:#fff;border-bottom:2px solid #a8c88f}
.app.agent[data-agent-role] .agent-drawer{background:#16372a;color:#f3f8ef}
.app.agent .agent-navigation button:focus-visible,.app.agent .sr-page button:focus-visible,.app.agent .sr-sheet button:focus-visible,.app.agent .am-network button:focus-visible{outline:2px solid #468350;outline-offset:2px}
.app.agent[data-agent-role] .agent-main:has(.sr-page){background:var(--am-paper)}
.app.agent .sr-page,.app.agent .sr-sheet{color:var(--am-ink)}
.app.agent .sr-heading{padding:4px 0 8px}
.app.agent .sr-heading>button,.app.agent .sr-heading>div>button{min-width:44px;min-height:44px;border:1px solid var(--am-line);border-radius:8px;background:#fff;color:var(--am-accent)}
.app.agent .sr-tabs{gap:6px;flex-wrap:wrap;border:0;padding:4px;background:var(--am-mist);border-radius:10px;margin-bottom:12px}
.app.agent .sr-tabs button{flex:1;min-height:44px;padding:6px 12px;line-height:1.2;border-radius:7px;color:var(--am-muted)}
.app.agent .sr-tabs button.active{background:var(--am-accent);color:#fff}
.app.agent .sr-tabs button.active:after{display:none}
.app.agent .sr-list{border:1px solid var(--am-line);border-radius:10px}
.app.agent .sr-field>span{color:var(--am-muted)}
.app.agent .sr-totals{border:1px solid var(--am-line);border-radius:10px;padding:8px;margin-bottom:14px}
.app.agent .sr-totals>button{background:var(--am-mist);color:var(--am-ink)}
.app.agent .sr-sheet{border-radius:14px 14px 0 0;border-top:4px solid #528655}
.app.agent .sr-sheet>header{background:var(--am-paper)}
.app.agent .sr-sheet>header>button{color:var(--am-accent)}
.app.agent .sr-sheet .sr-tabs{margin:12px 0}
.app.agent .am-filter{margin:12px 0;padding:0;border:0;gap:12px}
.app.agent .am-filter label{flex:1 1 140px;color:var(--am-muted)}
.app.agent .am-filter input,.app.agent .am-filter select{background:var(--am-paper)!important;border-color:var(--am-line)}
.app.agent .am-filter p{flex-basis:100%;color:#852c31;margin:0}
.app.agent .am-filter-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;width:100%}
.app.agent .am-filter-actions button{background:var(--am-mist);border-color:var(--am-line);color:var(--am-accent);min-height:44px}
.app.agent .am-filter-actions button.am-primary{background:var(--am-accent);color:white}
.app.agent .am-filter-actions button:disabled{opacity:.5}
.app.agent .am-network-list{margin:0;padding:0;list-style:none;display:grid;gap:8px}
.app.agent .am-network-list button{display:grid;grid-template-columns:40px minmax(0,1fr) auto;align-items:center;gap:12px;width:100%;min-height:58px;padding:8px 12px;border:1px solid var(--am-line);border-radius:10px;background:#fff;text-align:left;color:var(--am-ink)}
.app.agent .am-network-list strong,.app.agent .am-network-list small{display:block;overflow-wrap:anywhere}
.app.agent .am-network-list small{color:var(--am-muted)}
.app.agent .am-network-initial{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--am-mist);color:var(--am-accent);font-weight:700}
.app.agent .am-network-go{font-size:22px;color:var(--am-accent)}
.app.agent .am-bets .history-row{background:#fff;color:var(--am-ink);padding:12px;border-bottom:1px solid var(--am-line)}
.app.agent .agent-login-page .agent-auth-form>.teal{background:#226541;color:white;border-radius:10px}
@media(max-width:699px){
 .app.agent .sr-page>.sr-tabs,.app.agent .sr-page>.sr-totals,.app.agent .sr-page>.sr-list,.app.agent .am-network-list{margin-inline:12px}
 .app.agent .sr-page>.sr-tabs{padding:4px}
 .app.agent .am-bets .history-row{margin-inline:12px}
}

.app.agent .sr-heading h1,.app.agent .agent-main .page-heading h1,
.app.agent .account-detail-heading h2{font-weight:750;letter-spacing:-.015em;line-height:1.22}
.app.agent .account-card label,.app.agent .transaction-card label,
.app.agent .balance-detail>label,.app.agent .sr-field>span,
.app.agent .am-network-list small,.app.agent .am-filter label{color:#42574a;font-weight:550}
.app.agent .account-card b,.app.agent .transaction-card b,.app.agent .sr-field>strong,
.app.agent .account-card .user-link,.app.agent .balance-detail>b,
.app.agent .sr-sheet .sr-details>.sr-field>strong,.app.agent .sr-sheet .sr-participant>strong{
 color:#173829;font-weight:650;line-height:1.4
}
.app.agent .sr-field>strong.sr-debit,.app.agent .sr-participant .sr-debit{color:#a92150!important}
.app.agent .sr-field>strong.sr-credit,.app.agent .sr-participant .sr-credit{color:#146747!important}
.app.agent .sr-tabs button,.app.agent .account-tabs button,
.app.agent .agent-navigation button,.app.agent .am-filter-actions button{font-weight:600}
.app.agent .sr-tabs button.active,.app.agent .account-tabs button.active{font-weight:700}
.app.agent .sr-sheet h2,.app.agent .report-filter-sheet h2{font-weight:750;line-height:1.25}
.app.agent .sr-sheet>header>button,.app.agent .agent-header button,.app.agent .account-tabs button{min-height:44px}
.app.agent .account-tabs{scroll-padding-inline:12px}
@media(max-width:699px){
 .app.agent .sr-heading h1,.app.agent .agent-main .page-heading h1,.app.agent .account-detail-heading h2{font-size:21px}
 .app.agent .sr-field>span,.app.agent .account-card label,.app.agent .transaction-card label{font-size:14px}
 .app.agent .sr-field>strong,.app.agent .account-card b,.app.agent .transaction-card b,.app.agent .account-card .user-link{font-size:15px}
 .app.agent .sr-tabs button,.app.agent .account-tabs button{font-size:15px}
}
@media(prefers-reduced-motion:no-preference){
 .app.agent .agent-drawer{animation:sw-agent-drawer-enter 165ms ease-out both}
 .app.agent .sr-sheet[open],.app.agent .report-filter-sheet{animation:sw-agent-sheet-enter 165ms ease-out both}
}
@keyframes sw-agent-drawer-enter{from{transform:translateX(-20px);opacity:0}to{transform:translateX(0);opacity:1}}
@keyframes sw-agent-sheet-enter{from{transform:translateY(16px);opacity:0}to{transform:translateY(0);opacity:1}}
`;
