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

/* ZPLAY Agent theme from the owner's mobile recording. */
.app.agent{--am-ink:#171727;--am-paper:#f6f5fa;--am-mist:#f1f8fa;--am-line:#e9e8ef;--am-accent:#0094b4;--am-muted:#88869a}
.app.agent[data-agent-role] .agent-header,.app.agent[data-agent-role] .agent-drawer{background:#171727;color:#fff;border-bottom:0}
.app.agent[data-agent-role] .agent-header .icon-button{color:white;border:0;background:transparent}
.app.agent[data-agent-role] .agent-header .avatar{background:#fff;color:#171727}
.app.agent .agent-drawer .drawer-top{position:relative;display:block}
.app.agent .agent-drawer .drawer-top>button{position:absolute;right:12px;top:9px;color:#a5a3b7}
.app.agent .am-drawer-brand{display:block;width:150px;height:70px;background:url('data:image/webp;base64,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') center/contain no-repeat}
.app.agent .am-drawer-time{display:block;margin:24px 16px 0;padding:24px 6px;border-top:1px solid #4c4c5c;color:#a5a3b7;font-size:14px;font-variant-numeric:tabular-nums}
.app.agent .agent-navigation .agent-nav-group,.app.agent .agent-navigation>button{color:#d6d5e2;background:transparent}
.app.agent .agent-navigation .agent-nav-group[aria-expanded=true],.app.agent .agent-navigation button.selected{color:white}
.app.agent .agent-navigation .agent-nav-children button{background:transparent;color:#d6d5e2}
.app.agent .agent-navigation .agent-nav-child.selected::before{content:'';position:absolute;left:0;top:12px;bottom:12px;background:#0499b9;width:2px;border-radius:2px}
.app.agent .agent-navigation .agent-nav-child{position:relative}
.app.agent .account-card b,.app.agent .transaction-card b,.app.agent .sr-field>strong,.app.agent .account-card .user-link,.app.agent .balance-detail>b,.app.agent .sr-sheet .sr-details>.sr-field>strong,.app.agent .sr-sheet .sr-participant>strong{color:#171727}
.app.agent .account-card label,.app.agent .transaction-card label,.app.agent .balance-detail>label,.app.agent .sr-field>span,.app.agent .am-filter label{color:#9a98ac;font-weight:400}
.app.agent .sr-heading>button,.app.agent .sr-heading>div>button,.app.agent .page-heading .row .icon-button{background:#f0eff6;color:#9e9db2;border:0}
.app.agent .sr-tabs{border-radius:0;padding:0;background:transparent;gap:20px;border-bottom:1px solid #eeedf2}
.app.agent .sr-tabs button{position:relative;flex:none;border-radius:0;color:#333348;background:transparent;font-weight:400}
.app.agent .sr-tabs button.active,.app.agent .account-tabs button.active{background:transparent;color:#0094b4;font-weight:650}
.app.agent .sr-tabs button.active::after{display:block;position:absolute;inset:auto 0 -1px;height:3px;background:#0094b4;border-radius:2px;content:''}
.app.agent .sr-sheet .sr-tabs{gap:0}
.app.agent .sr-sheet .sr-tabs button{flex:1}
.app.agent .sr-sheet,.app.agent .sr-sheet>header{color:#171727;background:#fff;border-top:0}
.app.agent .sr-sheet>header>button{color:#a4a2b8}
.app.agent .sr-sheet .sr-details>.sr-field>strong{font-weight:400}
.app.agent .sr-totals>button[aria-expanded=true],.app.agent .account-totals>button[aria-expanded=true]{background:#eff9fb;color:#464761}
.app.agent .sr-participants{background:#dbf4f9;color:#172536}
.app.agent .am-filter-actions button.am-primary,.app.agent .agent-login-page .agent-auth-form>.teal{background:#079ab7;color:white}
.app.agent .balance-summary{margin:8px 4px 16px;padding:12px;background:#f6f5fa;border-radius:7px;color:#171727}
.app.agent .balance-summary h3{margin:0 0 8px;color:#0094b4;font-size:16px}
.app.agent .balance-summary label{color:#88869a;font-size:13px}
.app.agent .balance-summary b{font-size:15px;font-weight:700}
.app.agent .balance-summary span:nth-child(2){text-align:center}
.app.agent .balance-summary span:last-child{text-align:right}

@media(max-width:699px){
 .app.agent[data-agent-role] .agent-header{height:54px;min-height:54px;padding-inline:12px}
 .app.agent[data-agent-role] .agent-header .avatar{width:35px;height:35px;min-height:35px;font-size:18px;border-radius:50%}
 .app.agent[data-agent-role] .agent-drawer{width:79vw;max-width:380px}
 .app.agent[data-agent-role] .agent-drawer .drawer-top{height:244px;min-height:244px;padding:70px 0 0 42px}
 .app.agent .agent-drawer .am-drawer-logout{display:none}
 .app.agent .agent-navigation .agent-nav-group,.app.agent .agent-navigation>button{min-height:51px;padding:8px 16px}
 .app.agent .agent-navigation .agent-nav-children{padding-left:29px}
 .app.agent .agent-navigation .agent-nav-child{min-height:36px;padding:6px 12px 6px 20px}
 .app.agent .agent-main:has(.account-list),.app.agent[data-agent-role] .agent-main:has(.sr-page){background:#fff;padding-top:0!important}
 .app.agent .agent-main:has(.account-list) .page-heading,.app.agent .sr-page>.sr-heading{min-height:54px;background:#f6f5fa;padding:4px 12px;margin:0 0 3px}
 .app.agent .agent-main .page-heading h1,.app.agent .sr-heading h1,.app.agent .account-detail-heading h2{font-size:18px;line-height:1.25;font-weight:700;letter-spacing:0}
 .app.agent .sr-page>.sr-tabs{margin:0 12px 10px;padding:0}
 .app.agent .sr-tabs button,.app.agent .account-tabs button{font-size:16px;padding-inline:8px;min-height:44px}
 .app.agent .sr-page .sr-list{border:0;border-radius:0;padding:0 4px}
 .app.agent .sr-card{padding-block:12px}
 .app.agent .sr-grid{gap:10px 12px}
 .app.agent .sr-field>strong,.app.agent .account-card b,.app.agent .account-card .user-link{font-size:16px}
 .app.agent .sr-sheet{border-radius:20px 20px 0 0;max-height:88dvh}
 .app.agent .sr-sheet[aria-label="Full View"]{min-height:min(52dvh,420px)}
 .app.agent .sr-sheet>header{height:54px}
 .app.agent .sr-sheet h2,.app.agent .report-filter-sheet h2{font-size:17px;font-weight:700}
 .app.agent .sr-sheet .sr-details>.sr-field>strong{font-size:16px}
}
`;
