import{assets as original}from'../releases/backend-stability-20261209/assets.mjs';import{writeFileSync}from'node:fs';
const before="try{win.history.pushState({superwinGameBack:id},'',win.location.href);}catch{}",after="try{if(win.history.state?.superwinGameBack!==id)win.history.pushState({superwinGameBack:id},'',win.location.href);}catch{}";
if(original['play-navigation.mjs'].body.split(before).length!==2)throw Error('PLAY_NAVIGATION_SOURCE_CHANGED');
const assets={...original,'play-navigation-v2.mjs':{...original['play-navigation.mjs'],body:original['play-navigation.mjs'].body.replace(before,after)},'play-session-navigation-v2.mjs':{...original['play-session.mjs'],body:original['play-session.mjs'].body.replace("/csa-assets-r3/play-navigation.mjs?v=unified-back-20261206-r8","/csa-assets-r3/play-navigation-v2.mjs?v=play-document-20261209-r1")}};
writeFileSync(new URL('../releases/video-stability-20261209/assets.mjs',import.meta.url),'export const assets='+JSON.stringify(assets)+';\n');
