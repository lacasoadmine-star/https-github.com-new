// Keep the previous immutable import graph available for tabs already in play.
export const displayRevision='games-touch-20270102-r1';

export function resumePath(path){
 const match=/^\/(?:g\/|games\/csa_)([a-z0-9_-]{1,64})\/?$/.exec(path);
 return match?'/games/csa_'+match[1]:'';
}

// Native scrolling is retained. A drag over a winner must not trigger Play details.
export function protectSwipe(rail){
 let start;
 rail.addEventListener('pointerdown',e=>{
  start={x:e.clientX,y:e.clientY,id:e.pointerId,offset:rail.scrollLeft,moved:false};
 },true);
 function track(e){
  if(!start||start.id!==e.pointerId)return;
  if(e.type==='pointercancel'||Math.hypot(e.clientX-start.x,e.clientY-start.y)>10)start.moved=true;
 }
 for(const type of ['pointermove','pointerup','pointercancel'])rail.addEventListener(type,track,true);
 rail.addEventListener('click',e=>{
  const last=start;
  start=null;
  if(e.detail&&last&&(last.moved||Math.abs(rail.scrollLeft-last.offset)>5)){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },true);
}

// Request at most one additional page per approach, only after downward scrolling.
// Leave the original explicit button, filters, slow connections and retry logic intact.
export function continueGrid(more,ready,win=window){
 let previous=win.scrollY,frame=null;
 function check(){
  frame=null;
  const y=win.scrollY,down=y>previous;
  previous=y;
  if(!down||!ready()||more.hidden||more.disabled||!more.isConnected||!more.getClientRects().length)return;
  const rect=more.getBoundingClientRect();
  if(rect.top>win.innerHeight+240||rect.bottom<0)return;
  more.click();
 }
 function scroll(){if(frame===null)frame=win.requestAnimationFrame(check);}
 win.addEventListener('scroll',scroll,{passive:true});
 return ()=>{win.removeEventListener('scroll',scroll);if(frame!==null)win.cancelAnimationFrame(frame);};
}

export const directRevision='games-direct-20270102-r1';
const oldProgressCss=`
/* The dialog stays dismissible during the single signed launch. The game itself
   remains entirely in the studio frame. Never obscure native controls. */
#zplay-game-detail-sheet[open] .sw-play-progress{display:none}
#zplay-game-detail-sheet[open] .restored-sheet-panel .restored-sheet-content:has([data-sw-submitting]) {
 display:flex!important;flex-direction:column;align-items:stretch;justify-content:center;
 min-height:clamp(112px,22dvh,180px);background:#091321
}
#zplay-game-detail-sheet[open] .restored-sheet-panel .restored-sheet-content:has([data-sw-submitting]) :is(.restored-sheet-art,.restored-sheet-preferences,.restored-sheet-play){
 display:none!important
}
#zplay-game-detail-sheet[open] .restored-sheet-panel .restored-sheet-actions:has([data-sw-submitting]){margin:0!important}
#zplay-game-detail-sheet[open] form[data-sw-submitting] .sw-play-progress{
 display:flex;align-items:center;justify-content:center;gap:10px;flex-direction:column;
 color:#dbe6ee;font:500 14px/1.35 Roboto,Arial,sans-serif
}
#zplay-game-detail-sheet[open] form[data-sw-submitting] .sw-play-progress:before {
 content:'';box-sizing:border-box;border-radius:50%;border:2px solid #152b32;
 width:52px;height:52px;border-right-color:#37d668;border-bottom-color:#37d668
}
@media(prefers-reduced-motion:no-preference){
 #zplay-game-detail-sheet[open] form[data-sw-submitting] .sw-play-progress:before{animation:sw-play-wait .85s linear infinite}
}
`;
const displayCss=`@media(max-width:760px){
 html.csa-dashboard-r3 body #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-panel .restored-sheet-header{
  display:flex;align-items:center;min-height:60px!important;height:auto!important;padding:20px 58px 12px 16px!important
 }
 html.csa-dashboard-r3 body #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-title{
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere
 }
 html.csa-dashboard-r3 body #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-close{top:calc(50% - 18px);right:5px}
 #zplay-live-catalog :is(.csa-filter-tabs,.csa-studio-rail){overscroll-behavior-x:contain;scrollbar-width:none}
 #zplay-live-catalog :is(.csa-filter-tabs,.csa-studio-rail) button{min-height:44px;touch-action:manipulation}
}
@media(max-width:760px) and (max-height:520px){
 html.csa-dashboard-r3 body #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-panel .restored-sheet-art{
  max-height:max(68px,calc(92dvh - 235px))!important;min-height:0!important
 }
 html.csa-dashboard-r3 body #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-art .restored-game-cover{object-fit:contain!important}
}
`;

export function displayAssets(mobile,play,assets,plain=false){
 const out={...mobile,...play,'play-recover.mjs':assets['play-recover.mjs'].body};
 const edit=(k,from,to)=>{
  if(out[k].split(from).length!==2)throw Error('Review '+k+' '+from.slice(0,32));
  out[k]=out[k].replace(from,()=>to);
 };
 const renew=(k,name)=>{
  const matches=out[k].match(new RegExp(name.replace('.','\\.')+'[?]v=[a-z0-9-]+','g'));
  if(matches?.length!==1)throw Error('Review import '+k);
  edit(k,matches[0],name+'?v='+displayRevision);
 };
 for(const k of ['catalogue-play.mjs','catalogue-controls.mjs'])renew(k,'dashboard-catalogue.mjs');
 const cat='dashboard-catalogue.mjs',live='dashboard-live.mjs',pref='preferences.mjs',resume='play-recover.mjs';
 renew(cat,live);
 for(const k of [cat,resume,'play-resume.mjs'])renew(k,pref);
 edit(resume,'await beginPlay(document.body.dataset.gamePath || location.pathname);',`const path=resumePath(document.body.dataset.gamePath||location.pathname);
    if(!path)throw Error('Select the game again from Games.');
    await beginPlay(path);`);
 out[resume]+='\n'+resumePath.toString()+'\n';
 // Keep the earlier waiting panel solely for clients on its immutable URL.
 if(!plain){
 edit(pref,'form.append(mode,button);',`form.append(mode,button);
 const progress=document.createElement('div');
 progress.className='sw-play-progress';progress.setAttribute('role','status');
 form.append(progress);`);
 edit(pref,"form.dataset.swSubmitting='1';",`form.dataset.swSubmitting='1';
  progress.textContent='Opening game · ETB';
  const sheet=form.closest('dialog');if(sheet)sheet.scrollTop=0;`);
 edit(pref,"const reason=error.message===",`progress.textContent='';
   const reason=error.message===`);
 edit(pref,"const control=form.querySelector('button');",`const control=form.querySelector('button');
   const progress=form.querySelector('.sw-play-progress');if(progress)progress.textContent='';`);
 }else{
  // Keep the original submit button in place, including during a retry. Do
  // not change the scroll offset or put a Superwin panel over the artwork.
  edit(pref,"form.dataset.swSubmitting='1';",
   "form.dataset.swSubmitting='1';button.textContent=label;button.removeAttribute('title');");
  edit(pref,"window.addEventListener('pageshow',()=>{", "window.addEventListener('pageshow',e=>{if(!e.persisted)return;");
 }
 edit(cat,' function favoriteIds(){',` const stopPaging=continueGrid(more,()=>!disposed&&!loading&&!slow&&!document.hidden&&retry.hidden&&
  root.dataset.connection!=='waiting'&&document.body.dataset.portalView==='games'&&!document.querySelector('dialog[open]'));
 function favoriteIds(){`);
 edit(cat,'dispose(){disposed=true;if(menuDetails', 'dispose(){disposed=true;stopPaging();if(menuDetails');
 out[cat]+='\n'+continueGrid.toString()+'\n';
 edit(live,'  let pressed=false,settle;', '  protectSwipe(rail);\n  let pressed=false,settle;');
 out[live]+='\n'+protectSwipe.toString()+'\n';
 edit(live,'    slot=null;rollover();void refresh();','    slot=null;rollover();rail.scrollTo(0,0);void refresh();');
 edit(live,'    @media (min-width:900px) {',`
    @media(max-width:899px){
      .rail{padding-inline:5.4vw;scroll-padding-inline:5.4vw;gap:clamp(7px,2.1vw,12px)}
      article{flex-basis:clamp(min(226px,100%),67.5vw,292px)}
      article button{position:relative;gap:8px;min-height:clamp(76px,20.5vw,90px);padding:8px}
      article button::after{position:absolute;right:9px;top:7px}
      img{width:38%;height:auto;aspect-ratio:3/2}
      .copy{font-size:clamp(10px,3vw,12px);gap:3px}
      strong{line-height:1.3;font-size:clamp(13px,3.9vw,16px)}
      time{font-size:clamp(10px,2.9vw,12px)}
    }
    @media (min-width:900px) {`);
 out['dashboard-r3.css']+=(plain?'':oldProgressCss)+displayCss;
 if(plain)for(const name of Object.keys(out))out[name]=out[name].replaceAll('?v='+displayRevision,'?v='+directRevision);
 return out;
}
