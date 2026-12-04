// Presentation lifecycle only. Account and payment handlers remain in the existing application.
import {presentationRelease} from '/zplaybet-v232/release.mjs?pv=236';
const key=Symbol.for('zplay.presentation.current');
if(window[key])window[key]();
let queued=false,stopped=false;
function refresh(){
 queued=false;if(stopped)return;
 document.documentElement.dataset.zplayRelease=presentationRelease;
 // Only fixed presentation labels change; account fields and control nodes stay intact.
 for(const label of document.querySelectorAll('.cashback,.auth-welcome b,.drawer>button')){
  for(const node of label.childNodes){if(node.nodeType!==3)continue;const next=node.textContent.replace(/superwinn\.net/g,'Nextwin.bet').replace(/SUPERWIN JETX/g,'Nextwin JETX');if(next!==node.textContent)node.textContent=next;}
 }
 const logo=document.querySelector('.player-header .site-brand');
 if(logo&&logo.getAttribute('aria-label')!=='Nextwin.bet')logo.setAttribute('aria-label','Nextwin.bet');
 const hero=document.querySelector('.player-main>.sw-player-hero');
 if(hero){if(hero.dataset.zpHero!=='ready')hero.dataset.zpHero='ready';if(hero.getAttribute('aria-label')!=='Nextwin.bet player promotion')hero.setAttribute('aria-label','Nextwin.bet player promotion');}
 for(const extra of document.querySelectorAll('[id="sw-v116-games"]')){
  if(extra.dataset.collectionVersion!==presentationRelease)extra.remove();
 }
 const promotion=document.querySelector('.cashback>span:first-child');
 if(promotion&&promotion.dataset.zpIcon!=='promotion'){promotion.dataset.zpIcon='promotion';promotion.setAttribute('aria-hidden','true');promotion.innerHTML='<svg viewBox="0 0 28 28" focusable="false"><path d="m5 10 12-5v15L5 16zM5 11H2v5h3m4 2 2 7h4l-3-8M21 9l3-3m-3 13 3 3m-2-8h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';}
 const badges={LIVESTREAM:'HOT',TOURNAMENTS:'BONUS',PROMOCODE:'BONUS','TOP LEAGUES':'HOT','SPORT RACE':'NEW','NEXTWIN JETX':'TOP'};
 for(const button of document.querySelectorAll('.drawer>button')){
  const text=button.textContent.trim().toUpperCase(),badge=badges[text];
  if(badge&&button.dataset.zpBadge!==badge)button.dataset.zpBadge=badge;
 }
}
function schedule(){if(!queued&&!stopped){queued=true;requestAnimationFrame(refresh);}}
const observer=new MutationObserver(schedule);
function stop(){stopped=true;observer.disconnect();}
window[key]=stop;
observer.observe(document.body,{childList:true,subtree:true});refresh();
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',()=>{stopped=false;observer.observe(document.body,{childList:true,subtree:true});refresh();});
