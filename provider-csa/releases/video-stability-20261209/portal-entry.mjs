export const portalStartupCss=`
.app>.connection-banner{display:none!important}
#root>.loading-screen:not(:has([role=alert])),#root>.portal-startup{display:none!important}
.csa-dashboard-r3 .player-main>:is(#sw-v116-games,.categories,.sw-player-hero,.deposit-actions,.rebrand-race,.home-slot-heading,.game-grid,.native-lobby){display:none!important}
.csa-dashboard-r3 .csa-local-game,.csa-dashboard-r3 a[href="/operations#local-game"]{display:none!important}
`;
const marker='/*nextwin-portal-entry-20261206-r2*/';
export function patchPortalEntry(source,{player=false}={}){
 source=patchPortalConnectionBanner(source);
 if(source.includes(marker))return source;
 const spinner=/a\.jsxs\(a\.Fragment,\{children:\[a\.jsx\([\w$]+,\{className:"spin"\}\),a\.jsx\("p",\{children:"Loading…"\}\)\]\}\)/g;
 if([...source.matchAll(spinner)].length!==1)throw Error('PORTAL_STARTUP_SOURCE_DRIFT');
 source=source.replace(spinner,'null');
 if(player){
  const view='return ["home","games","deposit","history","profile"].includes(view)?view:"home"';
  if(source.split(view).length!==2)throw Error('PLAYER_INITIAL_VIEW_DRIFT');
  source=source.replace(view,view.replace(':"home"',':"games"'));
  const login=/([\w$]+)\(([\w$]+)\?"agents":"home"\)/g;
  if([...source.matchAll(login)].length!==1)throw Error('PLAYER_LOGIN_VIEW_DRIFT');
  source=source.replace(login,'$1($2?"agents":"games")');
 }
 return source+'\n'+marker+'\n';
}

// Remove the legacy dashboard banner only. The original bounded polling and
// per-payment errors remain authoritative; no failed payment is marked paid.
export function patchPortalConnectionBanner(source){
 const mark='/*superwin-quiet-dashboard-v1*/';if(source.includes(mark))return source;
 const banner=/[\w$]+&&a\.jsxs\("div",\{className:"connection-banner",role:"alert",children:\[a\.jsxs\("span",\{children:\[[\w$]+," Balance updates are paused\."\]\}\),a\.jsx\("button",\{onClick:\(\)=>\{[\s\S]{1,140}?\},children:"Reconnect"\}\)\]\}\)/g;
 const count=[...source.matchAll(banner)].length;if(count>1)throw Error('DASHBOARD_BANNER_SOURCE_DRIFT');
 return source.replace(banner,'null')+'\n'+mark+'\n';
}
