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

/* Agent theme from the owner's mobile recording. */
.app.agent{--am-ink:#171727;--am-paper:#f6f5fa;--am-mist:#f1f8fa;--am-line:#e9e8ef;--am-accent:#0094b4;--am-muted:#88869a}
.app.agent[data-agent-role] .agent-header,.app.agent[data-agent-role] .agent-drawer{background:#171727;color:#fff;border-bottom:0}
.app.agent[data-agent-role] .agent-header .icon-button{color:white;border:0;background:transparent}
.app.agent[data-agent-role] .agent-header .avatar{background:#fff;color:#171727}
.app.agent .agent-drawer .drawer-top{position:relative;display:block}
.app.agent .agent-drawer .drawer-top>button{position:absolute;right:12px;top:9px;color:#a5a3b7}
.app.agent .am-drawer-brand{display:flex;align-items:center;min-height:70px;color:#fff;font-size:clamp(22px,6.3vw,28px);font-weight:750;line-height:1.1;letter-spacing:-.035em}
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
