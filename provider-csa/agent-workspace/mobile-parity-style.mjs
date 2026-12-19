// Mobile values follow the original AdminDigi table, card and form typography.
// Keep secondary labels distinct; remove the old 13–15px value exceptions.
export const mobileParityCss = `
@media(max-width:699px){
 .app.agent.aw-app{font-size:16px!important;line-height:1.25!important;-webkit-text-size-adjust:100%;text-size-adjust:100%}
 .app.agent.aw-app .aw-rail nav button,.app.agent.aw-app .aw-rail nav a{font:400 16px/20px Roboto,Arial,sans-serif;min-height:50px}
 .app.agent.aw-app .aw-rail nav .aw-rail-child{font-size:16px;line-height:20px;min-height:34px;padding-top:7px;padding-bottom:7px}
 .app.agent.aw-app .aw-rail nav .selected,.app.agent.aw-app .aw-rail nav [aria-expanded=true]{font-weight:500}
 .app.agent.aw-app .aw-rail .aw-permission-icon{width:24px;height:24px}
 .app.agent.aw-app .aw-rail .am-drawer-time{font-size:14px;line-height:20px;font-weight:500}
 .app.agent.aw-app .aw-owner-links>button,.app.agent.aw-app .aw-owner-links>a{font-size:14px!important;min-height:44px!important}
 .app.agent.aw-app .aw-mobile-title,.app.agent.aw-app .aw-account-heading h1{font-size:18px;line-height:24px;font-weight:700}
 .app.agent.aw-app .aw-mobile-menu>svg{width:24px;height:24px}
 .app.agent.aw-app .aw-header-actions{gap:8px}
 .app.agent.aw-app .aw-header-actions>button{width:40px;min-width:40px;height:44px;min-height:44px;padding:8px}
 .app.agent.aw-app .aw-header-actions>button>svg{width:24px;height:24px}
 .app.agent.aw-app .aw-header-actions .aw-account-menu{width:38px;min-width:38px;padding:0}
 .app.agent.aw-app .aw-header .aw-avatar{width:34px;height:34px;font-size:18px;line-height:20px;font-weight:500}
 .app.agent.aw-app .aw-tools,.app.agent.aw-app .aw-account-record-tools{gap:6px}
 .app.agent.aw-app .aw-tools>.aw-select-player,.app.agent.aw-app .aw-tools>.aw-text-button{min-height:44px;font-size:16px;line-height:20px;font-weight:500}
 .app.agent.aw-app .aw-search input{font-size:16px!important;line-height:20px}
 .app.agent.aw-app .aw-icon-button{position:relative;width:38px;min-width:38px;height:38px;min-height:38px;padding:7px;border-radius:6px}
 .app.agent.aw-app .aw-icon-button>svg{width:24px;height:24px}
 .app.agent.aw-app .aw-icon-button::after,.app.agent.aw-app .aw-mobile-menu::after{content:'';position:absolute;inset:-3px}
 .app.agent.aw-app .aw-mobile-menu{position:relative}
 .app.agent.aw-app .aw-mobile-menu::after{inset:0 -6px}
 .app.agent.aw-app .aw-table td{min-height:40px;font:500 16px/19px Roboto,Arial,sans-serif!important;font-variant-numeric:tabular-nums!important;color:#14142b}
 .app.agent.aw-app .aw-table td[data-label]::before{font:400 14px/17px Roboto,Arial,sans-serif;color:#a0a3bd;margin-bottom:3px}
 .app.agent.aw-app .aw-table .aw-id-value,.app.agent.aw-app .aw-account-reference .aw-table td .aw-id-value{font-size:16px!important;line-height:19px;font-weight:500}
 .app.agent.aw-app .aw-table .aw-user-link{font-size:16px;line-height:19px;font-weight:500}
 .app.agent.aw-app .aw-state{font-size:16px;font-weight:500;line-height:20px;padding:1px 4px;letter-spacing:0}
 .app.agent.aw-app .aw-state.active{background:#e0f6f0;color:#00a982}
 .app.agent.aw-app .aw-table td.aw-open-cell{width:40px;min-height:40px;right:-8px;gap:4px}
 .app.agent.aw-app .aw-open-cell>button,.app.agent.aw-app .aw-expand-cell>button{position:relative;width:40px;height:40px;min-height:40px;padding:8px}
 .app.agent.aw-app .aw-open-cell>button::after,.app.agent.aw-app .aw-expand-cell>button::after{content:'';position:absolute;inset:-2px}
 .app.agent.aw-app .aw-open-cell>button>svg,.app.agent.aw-app .aw-expand-cell>button>svg{width:24px;height:24px}
 .app.agent.aw-app .aw-totals>button{font-size:16px;line-height:20px;font-weight:500}
 .app.agent.aw-app .aw-totals .sr-field>span{font-size:14px;line-height:17px;font-weight:400}
 .app.agent.aw-app .aw-totals .sr-field>strong{font-size:16px;line-height:20px;font-weight:500}
 .app.agent.aw-app .sw-staff-sheet{font:400 16px/20px Roboto,Arial,sans-serif}
 .app.agent.aw-app .sw-staff-sheet>header h2{font-size:18px;line-height:24px;font-weight:700}
 .app.agent.aw-app .sw-staff-sheet .sr-tabs>button,.app.agent.aw-app .aw-account-preview>.sr-tabs>button{font-size:16px;line-height:20px;font-weight:400;min-height:44px}
 .app.agent.aw-app .sw-staff-sheet .sr-tabs>button.active{font-weight:500}
 .app.agent.aw-app .sw-staff-sheet .sr-details>.sr-field>span{font-size:16px!important;line-height:20px;font-weight:400!important;color:#a0a3bd}
 .app.agent.aw-app .sw-staff-sheet .sr-details>.sr-field>strong{font-size:16px!important;line-height:20px;font-weight:500!important;color:#14142b}
 .app.agent.aw-app .sw-staff-sheet .sr-grid strong{font-size:16px;line-height:20px;font-weight:500}
 .app.agent.aw-app .sw-staff-sheet .sr-grid small{font-size:14px;line-height:17px;font-weight:400}
 .app.agent.aw-app .aw-filter-form>label,.app.agent.aw-app .aw-transaction-filters fieldset label,.app.agent.aw-app .sw-staff-sheet .simple-form .field{font-size:14px;line-height:18px;font-weight:400}
 .app.agent.aw-app .aw-filter-select{min-height:44px;padding:11px 12px;font:500 16px/20px Roboto,Arial,sans-serif;color:#14142b}
 .app.agent.aw-app .aw-filter-select>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;color:#14142b}
 .app.agent.aw-app .aw-filter-select>svg{width:24px;height:24px;color:#a0a3bd}
 .app.agent.aw-app .aw-filter-chips button{min-height:32px;font-size:14px;line-height:20px;font-weight:500}
 .app.agent.aw-app .aw-related-check{font-size:14px!important;line-height:20px}
 .app.agent.aw-app .aw-transaction-filters legend{font-size:16px;line-height:20px;font-weight:500}
 .app.agent.aw-app .report-picker label,.app.agent.aw-app .report-picker>div>button{font-size:16px;line-height:20px;min-height:44px}
 .app.agent.aw-app .teal,.app.agent.aw-app .sw-staff-sheet .simple-form>.sheet-footer button,.app.agent.aw-app .sw-staff-sheet .simple-form>.cancel-link,.app.agent.aw-app .aw-filter-form footer button,.app.agent.aw-app .sw-staff-footer button{min-height:44px;font:500 16px/20px Roboto,Arial,sans-serif!important;padding:12px 24px}
 .app.agent.aw-app .aw-action-menu>button,.app.agent.aw-app .aw-profile-row{font-size:16px;line-height:20px;min-height:48px}
 .app.agent.aw-app .aw-action-menu>button{font-weight:500}
 .app.agent.aw-app .aw-profile-identity strong{font-size:16px;font-weight:500;line-height:20px}
 .app.agent.aw-app .aw-profile-identity small,.app.agent.aw-app .aw-profile-row>b{font-size:14px;line-height:18px}
 .app.agent.aw-app .aw-profile-row>svg{width:24px;height:24px}
 .app.agent.aw-app .balance-summary h3{font-size:16px;line-height:20px;font-weight:500}
 .app.agent.aw-app .balance-summary label,.app.agent.aw-app .sw-staff-participant>span{font-size:14px;line-height:18px}
 .app.agent.aw-app .balance-summary b,.app.agent.aw-app .sw-staff-participant>header,.app.agent.aw-app .sw-staff-participant>p{font-size:16px;line-height:20px;font-weight:500}
 .app.agent.aw-app .sw-staff-back{min-height:44px;font-size:16px;line-height:20px}
 .app.agent.aw-app .aw-account-id-chip{font-size:14px;line-height:20px}
 .app.agent.aw-app .aw-account-setting,.app.agent.aw-app .aw-config-radio,.app.agent.aw-app .aw-config-checkbox,.app.agent.aw-app .aw-config-panel .access-checkbox{font-size:16px;line-height:22px;min-height:38px}
 .app.agent.aw-app .aw-config-panel legend,.app.agent.aw-app .aw-reference-limit-group h3,.app.agent.aw-app .aw-epos h3{font-size:18px;line-height:24px;font-weight:500}
 .app.agent.aw-app .aw-reference-limit-fields .field,.app.agent.aw-app .aw-config-panel label:not(.aw-config-radio):not(.aw-config-checkbox):not(.access-checkbox){font-size:14px;line-height:18px}
 .app.agent.aw-app .aw-reference-limit-fields input,.app.agent.aw-app .aw-config-panel input:not([type=checkbox]):not([type=radio]),.app.agent.aw-app .aw-config-panel select,.app.agent.aw-app .aw-config-panel textarea{font:400 16px/20px Roboto,Arial,sans-serif!important;min-height:44px}
 .app.agent.aw-app .aw-config-panel button,.app.agent.aw-app .aw-page-actions button,.app.agent.aw-app .epos-settings button{font-size:16px;font-weight:500;line-height:20px;min-height:44px}
 .app.agent.aw-app .aw-limit-note,.app.agent.aw-app .aw-empty>small{font-size:14px;line-height:20px}
 .app.agent.aw-app .aw-network-rows button{font-size:16px;line-height:20px;min-height:44px}
 .app.agent.aw-app .aw-pagination{font-size:14px;line-height:20px}
 .app.agent.aw-app .aw-pagination button,.app.agent.aw-app .aw-pagination input,.app.agent.aw-app .aw-pagination select{min-height:40px;font-size:16px!important;line-height:20px}
 .app.agent.aw-app .aw-calendar-body{grid-template-columns:minmax(0,1fr) 30%}
 .app.agent.aw-app .aw-calendar-month>header strong{font-size:14px;font-weight:500}
 .app.agent.aw-app .aw-calendar-month>header button{min-width:24px;min-height:32px;font-size:20px}
 .app.agent.aw-app .aw-calendar-grid button,.app.agent.aw-app .aw-calendar-adjacent,.app.agent.aw-app .aw-calendar-current-time{font-size:14px}
 .app.agent.aw-app .aw-calendar-time-targets>button{min-height:28px;font-size:13px;line-height:18px;font-weight:500}
 .app.agent.aw-app .aw-calendar-time-list>button{font-size:14px;line-height:20px}
 .app.agent.aw-app .aw-calendar-presets button{min-height:32px;font-size:12px;line-height:18px;padding:7px 4px}
 .app.agent.aw-app .aw-payment-calendar footer .teal{min-height:38px;padding:9px 18px;font-size:16px!important;line-height:20px}
}
.aw-player-actions{display:flex;align-items:center;gap:12px;margin:0 0 16px}
.aw-player-actions>button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:10px 20px;border:1px solid #0097c3;border-radius:5px;font:500 16px/20px Roboto,Arial,sans-serif}
.aw-player-actions>.aw-player-deposit{background:#0097c3;color:#fff}
.aw-player-actions>.aw-player-withdraw{background:#fff;color:#0097c3}
@media(max-width:699px){
 .app.agent.aw-app .aw-player-actions{padding:12px 16px;margin:0;background:#fff}
 .app.agent.aw-app .aw-player-actions>button{flex:1;min-width:0;min-height:44px;padding:11px 12px;font-size:16px;font-weight:500}
}

@media(max-width:699px){
 .app.agent.aw-app{font-size:14px!important;line-height:1.35!important}
 .app.agent.aw-app .aw-mobile-title,.app.agent.aw-app .aw-account-heading h1{font-size:16px;line-height:22px}
 .app.agent.aw-app .aw-rail nav button,.app.agent.aw-app .aw-rail nav a{font-size:14px;line-height:19px;min-height:44px}
 .app.agent.aw-app .aw-rail nav .aw-rail-child{font-size:14px;min-height:38px;padding-block:4px}
 .app.agent.aw-app .aw-header-actions{gap:3px}
 .app.agent.aw-app .aw-tools,.app.agent.aw-app .aw-account-record-tools{gap:4px}
 .app.agent.aw-app .aw-table td[data-label]::before{font-size:12px;line-height:16px}
 .app.agent.aw-app .aw-table td,.app.agent.aw-app .aw-table .aw-id-value,.app.agent.aw-app .aw-table .aw-user-link{font-size:14px!important;line-height:19px}
 .app.agent.aw-app .aw-open-cell>button::after,.app.agent.aw-app .aw-expand-cell>button::after,.app.agent.aw-app .aw-icon-button::after,.app.agent.aw-app .aw-mobile-menu::after{content:none}
 .app.agent.aw-app .sw-staff-sheet>header h2{font-size:16px;line-height:21px}
 .app.agent.aw-app .sw-staff-sheet .sr-tabs>button,.app.agent.aw-app .aw-account-preview>.sr-tabs>button{font-size:14px;line-height:19px}
 .app.agent.aw-app .aw-action-menu>button,.app.agent.aw-app .aw-profile-row{font-size:14px;line-height:19px;min-height:44px}
 .app.agent.aw-app .teal,.app.agent.aw-app .sw-staff-sheet .simple-form>.sheet-footer button,.app.agent.aw-app .sw-staff-sheet .simple-form>.cancel-link,.app.agent.aw-app .aw-filter-form footer button,.app.agent.aw-app .sw-staff-footer button{font:500 14px/19px Roboto,Arial,sans-serif!important;padding:8px 14px}
}
.app.agent.aw-app button{touch-action:manipulation}
.app.agent.aw-app button:not(:disabled):active{filter:brightness(.9)}
.app.agent.aw-app .aw-loading-text{display:flex;min-height:36px;align-items:center;justify-content:center;font-size:13px;color:#5a6578}
@media(prefers-reduced-motion:reduce){
 .app.agent.aw-app *, .app.agent.aw-app *::before, .app.agent.aw-app *::after{animation-duration:.01ms!important;transition-duration:.01ms!important}
}
`;

export const agentReferenceCss=`
.app.agent.aw-app[data-agent-role=agent]{--aw-navy:#171727}
.aw-app[data-agent-role=agent] .aw-resource-trigger{display:flex;align-items:center;justify-content:space-between;width:128px;min-height:36px;padding:8px 14px;border:0;border-radius:7px;background:#414963;color:#fff;font:600 14px/20px AgentReferenceRoboto,Arial,sans-serif}
.aw-app[data-agent-role=agent] .aw-resources{display:grid;padding:0 0 24px}
.aw-app[data-agent-role=agent] .aw-resources button{display:flex;align-items:center;justify-content:space-between;min-height:42px;padding:8px 0;border:0;background:#fff;color:#171727;text-align:left;font:400 14px/20px AgentReferenceRoboto,Arial,sans-serif}
.aw-app[data-agent-role=agent] .aw-resources [aria-pressed=true]{font-weight:600;color:#0097bd}
.aw-app[data-agent-role=agent] .aw-agent-profile-menu .aw-profile-identity{gap:8px;min-height:44px;margin:0;padding:0 0 4px}
.aw-app[data-agent-role=agent] .aw-agent-profile-menu .aw-profile-identity .aw-avatar{width:32px;height:32px;background:#fff;font-size:18px;color:#171727}
.aw-app[data-agent-role=agent] .aw-agent-profile-menu .aw-profile-identity>span:last-child{gap:0}
.aw-app[data-agent-role=agent] .aw-agent-profile-menu .aw-profile-identity small{color:#a0a3b8}
.aw-app[data-agent-role=agent] .aw-agent-profile-menu .aw-profile-row{gap:7px;min-height:42px;color:#171727}
.aw-app[data-agent-role=agent] .aw-agent-profile-menu .aw-profile-row>b{margin:0;color:#0097bd;font-weight:400}
.aw-app[data-agent-role=agent] .aw-agent-profile-menu .aw-profile-row>svg{margin-left:auto;width:16px;height:16px;color:#a0a3b8}
.aw-app[data-agent-role=agent] .aw-agent-profile-menu .aw-profile-row>.aw-notification-count{border-radius:100px;background:#ed2e7a;color:#fff;padding:0 4px;font-size:10px;line-height:16px}
.aw-app[data-agent-role=agent] .aw-agent-currency button{gap:8px;min-height:44px}
.aw-app[data-agent-role=agent] .aw-agent-currency [aria-pressed=true]{justify-content:space-between;color:#0097bd}
.aw-app[data-agent-role=agent] .aw-create-player{display:grid;gap:12px}
.aw-app[data-agent-role=agent] .aw-password-field{position:relative;display:flex;align-items:center}
.aw-app[data-agent-role=agent] .aw-password-field input{width:100%;padding-right:44px}
.aw-app[data-agent-role=agent] .aw-password-field button{position:absolute;right:0;top:0;bottom:0;display:grid;place-items:center;width:42px;padding:0;border:0;background:transparent;color:#a0a3b8}
.aw-app[data-agent-role=agent] .aw-agent-profile>h1{margin:0;padding:12px 16px;background:#fbfaff;color:#171727;font:700 18px/24px AgentReferenceRoboto,Arial,sans-serif}
.aw-app[data-agent-role=agent] .aw-profile-portrait{display:grid;justify-items:center;gap:16px;padding:32px 0;color:#232331}
.aw-app[data-agent-role=agent] .aw-profile-portrait>svg{width:160px;height:160px}
.aw-app[data-agent-role=agent] .aw-profile-portrait>button{padding:10px 12px;border:0;background:transparent;color:#0097bd;font:600 14px/20px AgentReferenceRoboto,Arial,sans-serif}
.aw-app[data-agent-role=agent] .aw-profile-id{display:flex;align-items:center;justify-self:start;gap:5px;padding:7px 12px;border:0;border-radius:6px;background:#e4f3f7;color:#171727;font:400 14px/20px AgentReferenceRoboto,Arial,sans-serif}
.aw-app[data-agent-role=agent] .aw-profile-id>svg{color:#0097bd}
.aw-app[data-agent-role=agent] .aw-profile-time{display:flex;flex-wrap:wrap;gap:6px 10px;padding:0;margin:0;border:0}
.aw-app[data-agent-role=agent] .aw-profile-time legend{padding:0;margin:0 0 5px}
.aw-app[data-agent-role=agent] .aw-profile-time label{display:flex;align-items:center;gap:6px;color:#171727;font-size:14px}
.aw-app[data-agent-role=agent] .aw-profile-time input{width:18px;height:18px;min-height:0;margin:0;padding:0;accent-color:#171727}
@media(max-width:699px){
 .app.agent.aw-app[data-agent-role=agent] .aw-header{height:55px!important;min-height:55px;background:#171727}
 .app.agent.aw-app[data-agent-role=agent].aw-wide .aw-rail .aw-brand{box-sizing:border-box;flex:0 0 244px;width:100%;height:244px;padding:79px 0 0 40px!important;align-items:flex-start;justify-content:flex-start}
 .aw-app[data-agent-role=agent] .aw-rail .aw-brand .aw-superwin-logo,.aw-app[data-agent-role=agent] .aw-rail .aw-brand .aw-superwin-wordmark{display:block;width:152px;height:auto}
 .app.agent.aw-app[data-agent-role=agent] .aw-header-actions .aw-create-trigger{width:112px;min-width:0;height:38px;min-height:38px;padding:0 10px;gap:4px;border-radius:8px;background:#152335;color:#0097bd;font:500 14px/20px AgentReferenceRoboto,Arial,sans-serif}
 .app.agent.aw-app[data-agent-role=agent] .aw-header-actions .aw-create-trigger>svg{width:17px;height:17px}
 .aw-app[data-agent-role=agent] .sw-staff-sheet::backdrop{background:rgb(0 0 0 / 45%)}
 .aw-app[data-agent-role=agent] .sw-staff-sheet:is([aria-label="Create Player"],[aria-label="Transfer To Player"],[aria-label="Filters"],[aria-label="Balance"])>header>button{visibility:hidden}
 .aw-app[data-agent-role=agent] .sw-staff-sheet:has(.aw-create-player) .sheet-footer>button{width:96px;height:40px;min-height:40px}
 .aw-app[data-agent-role=agent] .sw-staff-sheet:has(.aw-create-player) .cancel-link{right:126px}
 .aw-app[data-agent-role=agent] .sw-staff-sheet[aria-label="Transfer To Player"] .sheet-footer>button{min-width:80px}
 .aw-app[data-agent-role=agent] .sw-staff-sheet .aw-create-player :is(input,select){height:40px;min-height:40px}
 .aw-app[data-agent-role=agent] .aw-agent-profile{display:flex;flex-direction:column;min-height:calc(100dvh - 55px)}
 .aw-app[data-agent-role=agent] .aw-profile-portrait{padding-top:46px}
 .aw-app[data-agent-role=agent] .aw-agent-profile>.sr-tabs{padding:0 16px;gap:28px;background:#fbfaff}
 .aw-app[data-agent-role=agent] .aw-agent-profile>.sr-tabs button{padding:0 8px;min-height:44px;line-height:20px}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-general{grid-template-columns:1fr;gap:17px;padding:12px 16px 24px}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-general h3{margin:0;font-size:16px;font-weight:600;color:#0097bd}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-general label{gap:7px;color:#9095a4;font-size:12px}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-general input{min-height:40px;font-size:14px}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-filter-form{display:flex;flex:1;flex-direction:column;gap:14px;padding:28px 16px 10px;box-sizing:border-box}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-filter-form>label,.aw-app[data-agent-role=agent] .aw-profile-time legend{font-size:12px;color:#3d3c49}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-filter-form select{height:44px;color:#171727;font-size:14px;background:#f6f5fa}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-filter-form>footer{margin-top:auto;padding-top:12px;border-top:1px solid #f3f2f7}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-filter-form>footer button{width:48%;min-height:40px}
 .aw-app[data-agent-role=agent] .aw-agent-profile .aw-filter-form>footer button:disabled{background:#eeeef5!important;color:#a0a3b8!important;opacity:1}
}
`;
