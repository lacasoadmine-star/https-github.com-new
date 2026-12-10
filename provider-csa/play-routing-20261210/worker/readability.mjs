// Presentation on the one existing Player dashboard. No extra app or overlay.
export const readabilityCss=`
#zplay-live-catalog.csa-r3 .csa-full-catalogue{display:inline-flex;align-items:center;justify-content:center;min-height:44px;width:fit-content;max-width:100%;padding:0 12px;scroll-margin-block:120px 80px;color:inherit}
html.csa-dashboard-r3{font-size:17px;-webkit-text-size-adjust:100%;text-size-adjust:100%;touch-action:pan-x pan-y pinch-zoom}
.csa-dashboard-r3 body{font-size:17px;line-height:1.5}
html.csa-dashboard-r3 :is(input:not([type=checkbox]):not([type=radio]),select,textarea){font-size:17px!important;line-height:1.4!important;min-height:46px}
/* Override the retained portal's ID-scoped 12px auth rule in its own scope. */
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-form :is(input:not([type=checkbox]):not([type=radio]),select,textarea,button,label,.phone-input){font-size:17px!important;line-height:1.45!important}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-form :is(input:not([type=checkbox]):not([type=radio]),select,textarea,button,.phone-input){min-height:46px!important}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-form .field{height:auto!important;min-height:72px;gap:8px}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-form .phone-input{height:auto!important}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-form .phone-input input{min-width:0;flex:1}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-switch{font-size:16px!important;line-height:1.5!important}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-switch button{font-size:17px!important;line-height:1.45!important;min-height:44px!important}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .dialog-title{font-size:16px!important;line-height:1.5!important}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-form .field>span{font-size:17px!important;line-height:1.45!important}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .auth-form input[type=checkbox]{min-height:16px!important}
html.csa-dashboard-r3 body[data-portal-r9] #root .player-dialog:is(.dialog-login,.dialog-register) .dialog-title>span{font-size:16px!important;line-height:1.5!important}
html.csa-dashboard-r3 :is(button,a[role=button]){line-height:1.35}
#zplay-live-catalog.csa-r3 :is(.csa-view-tabs button,.csa-filter-tabs button,.csa-winner-tabs button,.csa-studio-rail button,.csa-category,.csa-reset,.csa-load-more,.csa-hero-play,.csa-home-wallet button,.csa-home-heading button){font-size:16px!important;line-height:1.4!important;min-height:44px}
#zplay-live-catalog.csa-r3 :is(.csa-eyebrow,.csa-section-label,.csa-feature-card span,.restored-catalog-count,.csa-game-badge,.csa-filter-panel label,.csa-network-notice,.csa-winner-label,.csa-winner-player,.csa-winner-time,.csa-home-nav button){font-size:14px!important;line-height:1.4!important}
#zplay-live-catalog.csa-r3 .csa-hero-copy strong{font-size:clamp(30px,4vw,48px);line-height:1.15}
#zplay-live-catalog.csa-r3 .csa-results-row h2{font-size:20px;line-height:1.35}
#zplay-live-catalog.csa-r3 .csa-filter-panel label{gap:8px}
#zplay-live-catalog.csa-r3 .csa-feature-card span{white-space:normal;overflow-wrap:anywhere}
html.csa-dashboard-r3 :is(.player-panel,.payment-page,.player-epos,.player-support,.video-player-account){font-size:17px;line-height:1.5}
html.csa-dashboard-r3 :is(.player-panel,.payment-page,.player-epos,.video-player-account) :is(label,p,button,summary){font-size:17px!important;line-height:1.45!important}
html.csa-dashboard-r3 :is(.player-panel,.payment-page,.player-epos,.video-player-account) button{min-height:46px;white-space:normal;overflow-wrap:anywhere}
html.csa-dashboard-r3 .withdrawal-ticket-agent{font-size:18px;line-height:1.5;overflow-wrap:anywhere}
html.csa-dashboard-r3 .withdrawal-ticket-code{font-size:clamp(28px,7vw,40px);line-height:1.3}
html.csa-dashboard-r3 :is(.player-panel,.payment-page,.player-epos) :is(h1,h2){font-size:clamp(23px,3vw,30px);line-height:1.25}
html.csa-dashboard-r3 :is(.bottom-nav,.player-bottom-nav,.mobile-nav) :is(a,button,span){font-size:14px;line-height:1.3}
html.csa-dashboard-r3 .sw-support-footer :is(small,.sw-payment-help,.sw-footer-responsible span){font-size:14px!important;line-height:1.5!important}
html.csa-dashboard-r3 .release-version{font-size:14px;line-height:1.5}
@media(min-width:900px){html.csa-dashboard-r3{font-size:18px}.csa-dashboard-r3 body{font-size:18px}#zplay-live-catalog.csa-r3 :is(.csa-view-tabs button,.csa-filter-tabs button,.csa-load-more){font-size:18px!important}}
`;
