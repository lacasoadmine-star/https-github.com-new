// Compile only the Player catalogue resources from the checked release.
// Keep the prior immutable URLs unchanged for open tabs.
// The first sheet version had a translate animation with a persistent fill.
// Keep immutable r1 byte-for-byte for pages already using that asset graph.
export const dragRevision='video-etb-20270102-r2';
export function firstSheet(source){
 const priority="g.sheet.style.setProperty('translate','0 '+Math.max(0,Math.min(g.sheet.clientHeight,dy))+'px','important');";
 if(!source.includes(priority))throw Error('Review sheet version');
 return source.replace(priority,"g.sheet.style.translate='0 '+Math.max(0,Math.min(g.sheet.clientHeight,dy))+'px';");
}
export const revision='video-etb-20270102-r1';

export function sheetControls(doc=document,win=window){
 let gesture;
 function finish(event){
  const g=gesture;
  if(!g||event&&event.pointerId!==g.id)return;
  gesture=null;
  g.sheet.style.removeProperty('translate');
  if(g.header.hasPointerCapture?.(g.id))g.header.releasePointerCapture(g.id);
  if(event?.type!=='pointerup'||!g.sheet.open)return;
  const dy=event.clientY-g.y,dx=Math.abs(event.clientX-g.x);
  if(dy>Math.min(96,Math.max(56,g.sheet.clientHeight*.17))&&dy>dx*1.5)
    g.sheet.querySelector('[data-sheet-close]')?.click();
 }
 doc.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.isPrimary===false||gesture||!win.matchMedia('(max-width:760px)').matches)return;
  const header=event.target.closest?.('#zplay-game-detail-sheet[open] .restored-sheet-header');
  if(!header||event.target.closest('button,a,input'))return;
  const sheet=header.closest('dialog');
  if(!sheet||sheet.querySelector('[data-sw-submitting]')||!header.setPointerCapture)return;
  try{header.setPointerCapture(event.pointerId);}catch{return;}
  gesture={sheet,header,id:event.pointerId,x:event.clientX,y:event.clientY};
 });
 doc.addEventListener('pointermove',event=>{
  const g=gesture;
  if(!g||event.pointerId!==g.id)return;
  const dy=event.clientY-g.y;
  if(Math.abs(event.clientX-g.x)>Math.max(14,Math.abs(dy))){finish();return;}
  g.sheet.style.setProperty('translate','0 '+Math.max(0,Math.min(g.sheet.clientHeight,dy))+'px','important');
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])doc.addEventListener(type,finish);
 win.addEventListener('pagehide',()=>finish());
 // Return from the browser cache to Games instead of the prior Play prompt.
 win.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  const form=doc.querySelector('#zplay-game-detail-sheet[open] form.sw-launch-form[data-sw-submitting]');
  if(form)form.closest('dialog')?.querySelector('[data-sheet-close]')?.click();
 },true);
}

const sheetCss=(plain=false)=>`
@media(max-width:760px){
 html.csa-dashboard-r3 body #zplay-game-detail-sheet[open]{
  padding:0;max-height:calc(100dvh - max(10px,env(safe-area-inset-top)));
  border-radius:clamp(18px,5vw,28px) clamp(18px,5vw,28px) 0 0;
  background:#0e1c2c;touch-action:pan-y pinch-zoom
 }
 #zplay-game-detail-sheet[open] .restored-sheet-header{
  touch-action:none;user-select:none;min-height:clamp(58px,15vw,70px);
  padding:22px 58px 12px 4.5vw;cursor:grab
 }
 #zplay-game-detail-sheet[open] .restored-sheet-close{top:calc(50% - 17px);right:2vw}
 #zplay-game-detail-sheet[open] .restored-sheet-content{
  padding:clamp(10px,4vw,18px) 4.5vw max(20px,env(safe-area-inset-bottom))
 }
 #zplay-game-detail-sheet[open][data-card-layout=landscape] .restored-sheet-art{
  width:100%;aspect-ratio:3/2;min-height:0;max-height:46dvh
 }
 #zplay-game-detail-sheet[open] .restored-sheet-preferences{
  margin:clamp(12px,4.8vw,22px) 0 clamp(16px,6vw,28px);gap:4vw
 }
 #zplay-game-detail-sheet[open] .sw-launch-form>.restored-sheet-play{
  min-height:46px;font:500 16px/1.4 Roboto,Arial,sans-serif
 }
${plain?'':` #zplay-game-detail-sheet[open] [aria-busy=true]::before{
  content:"";width:15px;height:15px;border:2px solid currentColor;border-right-color:transparent;
  border-radius:50%;margin-inline-end:9px
 }
`}}
@media (max-width:760px) and (max-height:520px){
 #zplay-game-detail-sheet[open] .restored-sheet-content{padding-top:6px;padding-bottom:max(10px,env(safe-area-inset-bottom))}
 #zplay-game-detail-sheet[open] .restored-sheet-preferences{margin:8px 0}
 #zplay-game-detail-sheet[open][data-card-layout=landscape] .restored-sheet-art{max-height:max(80px,calc(100dvh - 220px));background:#0c1b2c}
 #zplay-game-detail-sheet[open][data-card-layout=landscape] .restored-game-cover{object-fit:contain}
}
${plain?'':`@media(prefers-reduced-motion:no-preference){
 @keyframes sw-play-wait{to{rotate:1turn}}
 #zplay-game-detail-sheet[open] [aria-busy=true]::before{animation:sw-play-wait 1s linear infinite}
}
`}`;

export function videoAssets(assets,plain=false){
 const update=(source,a,b)=>{
  if(source.split(a).length!==2)throw Error('Review UI anchor '+a.slice(0,60));
  return source.replace(a,()=>b);
 };
 const result={};
 for(const name of ['catalogue-controls.mjs','catalogue-play.mjs']){
  result[name]=update(assets[name].body,'dashboard-catalogue.mjs?v=tap-sheet-20261225-r2','dashboard-catalogue.mjs?v='+revision);
 }
 result['catalogue-play.mjs']+='\n('+sheetControls.toString()+')();\n';
 result['dashboard-catalogue.mjs']=update(assets['dashboard-catalogue.mjs'].body,
  'dashboard-live.mjs?v=winners-20261220-r1','dashboard-live.mjs?v='+revision);
 result['dashboard-r3.css']=assets['dashboard-r3.css'].body+sheetCss(plain);
 let live=assets['dashboard-live.mjs'].body;
 // Allow the original details sheet to show a retired result without a launch.
 live=update(live,'return {game,player:row.player,','if(row.game.historical===true)game.status="historical";\n        return {game,player:row.player,');
 live=update(live,'    @media (min-width:900px) {',`
    @media(max-width:899px) {
      [role=tab] {height:44px}
      .rail {padding-inline:4.5vw;scroll-padding-inline:4.5vw;overscroll-behavior-y:auto}
      article {flex-basis:clamp(min(244px,100%),69vw,292px)}
      article button {min-height:84px;border-radius:14px}
      img {width:39%;border-radius:9px}
      .copy {gap:3px}
      article button::after {content:'↗';align-self:flex-start;font:600 18px/22px Arial;color:#c7d1da}
      strong {font-size:clamp(14px,3.9vw,16px);font-variant-numeric:tabular-nums}
    }
    @media (min-width:900px) {`);
 // Hold results through native scrolling and through the click dispatched
 // after pointerup. Do not move a target while an activation is in progress.
 live=update(live,"  rail.addEventListener('pointerdown',()=>{holding=true;});",`
  let pressed=false,settle;
  function settleAfterScroll(){
    clearTimeout(settle);
    if(!pressed)settle=setTimeout(()=>{if(!disposed&&!pressed)release();},160);
  }
  function finishPress(){pressed=false;settleAfterScroll();}
  rail.addEventListener('pointerdown',()=>{clearTimeout(settle);holding=pressed=true;});
  rail.addEventListener('scroll',()=>{holding=true;settleAfterScroll();},{passive:true});
  window.addEventListener('blur',finishPress);`);
 live=update(live,'window.addEventListener(type,release);','window.addEventListener(type,finishPress);');
 live=update(live,'window.removeEventListener(type,release);',"window.removeEventListener(type,finishPress);\n    clearTimeout(settle);window.removeEventListener('blur',finishPress);");
 live=update(live,'    period=p;',`    clearTimeout(settle);holding=pressed=false;
    period=p;`);
 result['dashboard-live.mjs']=live;
 return result;
}
