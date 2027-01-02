// Only the Games stylesheet changes. Previously cached modules and URLs retain their bytes.
export const viewportRevision='games-viewport-20270102-r1';
const sticky=`
/* Important rules in a named layer take priority over the unlayered legacy mobile
   skin and the later inline phone sheet. Keep the actual React wallet and date. */
@layer swGamesViewport {
 @media(max-width:999px) and (min-height:560px) {
  html[data-sw-dashboard] body[data-portal-view=games] .app.player:has(#zplay-live-catalog):not(:has(.payment-page)){
   --sw-notice-height:36px;
   --sw-account-height:52px;
   --sw-games-offset:calc(var(--sw-notice-height) + var(--sw-account-height) + 24px);
  }
  html[data-sw-dashboard] body[data-portal-view=games] .app.player:has(#zplay-live-catalog):not(:has(.payment-page)) > :is(.sw-notice,.player-header,.sw-local-time){
   position:sticky!important;top:0!important;z-index:30!important;box-sizing:border-box!important
  }
  html[data-sw-dashboard] body[data-portal-view=games] .app.player:has(#zplay-live-catalog):not(:has(.payment-page)) > .sw-notice{
   height:var(--sw-notice-height)!important
  }
  html[data-sw-dashboard] body[data-portal-view=games] .app.player:has(#zplay-live-catalog):not(:has(.payment-page)) > .sw-notice ~ .player-header{
   top:var(--sw-notice-height)!important
  }
  html[data-sw-dashboard] body[data-portal-view=games] .app.player:has(#zplay-live-catalog):not(:has(.payment-page)) > .player-header ~ .sw-local-time{
   top:var(--sw-account-height)!important;z-index:29!important
  }
  html[data-sw-dashboard] body[data-portal-view=games] .app.player:has(#zplay-live-catalog):not(:has(.payment-page)) > .sw-notice ~ .player-header ~ .sw-local-time{
   top:calc(var(--sw-notice-height) + var(--sw-account-height))!important
  }
  html[data-sw-dashboard] body[data-portal-view=games] #zplay-live-catalog :is(button,a,input,[tabindex],.csa-results-row){
   scroll-margin-top:calc(var(--sw-games-offset,112px) + 8px)!important;scroll-margin-bottom:80px
  }
  html[data-sw-dashboard] body[data-portal-view=games] .player-header .balance-chip{
   font-variant-numeric:tabular-nums;white-space:nowrap!important;flex-shrink:0!important
  }
 }
 /* A narrow signed-in header may wrap. Leave the date in flow in that case. */
 @media(max-width:375px) and (min-height:560px) {
  html[data-sw-dashboard] body[data-portal-view=games] .app.player:has(#zplay-live-catalog):not(:has(.payment-page)) > .signed-in-header ~ .sw-local-time{
   position:relative!important;top:auto!important;z-index:auto!important
  }
  html[data-sw-dashboard] body[data-portal-view=games] .signed-in-header ~ * #zplay-live-catalog{--sw-games-offset:144px}
 }
`;
export const stickyCss=sticky+'}\n';
// Legacy URL only.
export const viewportCss=sticky+` /* Preserve title, warning, progress and Close while the original Play request runs. */
 #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-content:has(.sw-launch-form[data-sw-submitting]) :is(.restored-sheet-art,.restored-sheet-preferences,.restored-sheet-play){
  display:none!important
 }
 #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-content:has(.sw-launch-form[data-sw-submitting]) .restored-sheet-actions{
  margin:0!important
 }
}
`;
