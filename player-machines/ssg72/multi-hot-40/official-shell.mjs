import {M40_OFFICIAL_MENU_CSS} from './official-shell-static.mjs';
import {M40_OFFICIAL_HEADER_HTML,M40_OFFICIAL_HEADER_CSS} from './official-header-static.mjs';
const installed=new WeakMap();
export function m40ShellUrl(path){const url=new URL(import.meta.url),marker='/player-machines/',index=url.pathname.indexOf(marker),base=index>=0?url.pathname.slice(0,index)+'/':'/native-ui/m40/';return base+path;}
export function installM40OfficialBranding(document=globalThis.document){
 if(!document||installed.has(document))return installed.get(document);
 const style=document.createElement('style'),fonts=[...M40_OFFICIAL_MENU_CSS.matchAll(/@font-face\s*\{[^}]*\}/g)].map(match=>match[0]).join('\n').replaceAll('/native-ui/m40/',m40ShellUrl(''));style.textContent=fonts+`.loader-logo{width:205px!important;height:205px!important;background:url(${m40ShellUrl('Content/Images/loader-logo.gif')}) no-repeat center/contain!important}.loader-div{background:#000!important}.loader-logo:before,.loader-logo:after{content:none!important}`;document.head.append(style);
 const host=document.createElement('div');host.id='m40-smartsoft-header';Object.assign(host.style,{position:'fixed',left:'0',right:'0',top:'0',height:'26px',zIndex:'1100',pointerEvents:'none'});
 const root=host.attachShadow({mode:'open'}),sheet=document.createElement('style');sheet.textContent=':host{display:block;background:#000;color:#fff}'+M40_OFFICIAL_HEADER_CSS.replaceAll('/native-ui/m40/',m40ShellUrl(''));
 const template=document.createElement('template');template.innerHTML=M40_OFFICIAL_HEADER_HTML;root.append(sheet,template.content.cloneNode(true));
 const hood=root.querySelector('.loader-hood'),logo=root.querySelector('.hood-dropdown'),clockDigits=root.querySelectorAll('.hood-timer-container>div');hood.dataset.mobile=String(/Android|iPhone|iPad|Mobile/i.test(document.defaultView?.navigator?.userAgent??globalThis.navigator?.userAgent??''));hood.dataset.game='multihot40';hood.dataset.showLogo='true';hood.dataset.giftSpins='false';logo.setAttribute('role','img');logo.setAttribute('aria-label','SmartSoft Gaming');document.body.append(host);
 // The actual pinned GIF has63 frames over4.19s. Show one full startup
 // cycle before the native sound choice; loading may take longer, never less.
 const cover=document.querySelector('.loader-div');let ready=false,introStarted=null,introTimer=null;
 const reveal=()=>{if(!cover||!ready||introStarted===null)return;const remaining=4190-(performance.now()-introStarted);if(remaining>0){clearTimeout(introTimer);introTimer=setTimeout(reveal,remaining);return;}observer.disconnect();cover.style.display='none';};
 const observer=new MutationObserver(()=>{if(cover?.style.display==='none'){ready=true;cover.style.display='block';reveal();}});
 if(cover){observer.observe(cover,{attributes:true,attributeFilter:['style']});const clip=new Image();clip.onload=()=>{introStarted=performance.now();reveal();};clip.onerror=()=>{introStarted=performance.now()-4190;reveal();};clip.src=m40ShellUrl('Content/Images/loader-logo.gif');}
 document.defaultView?.addEventListener('pagehide',()=>{observer.disconnect();clearTimeout(introTimer);},{once:true});
 const tick=()=>{const current=new Date();[current.getHours(),current.getMinutes(),current.getSeconds()].forEach((value,index)=>{clockDigits[index].textContent=String(value).padStart(2,'0');});};tick();const timer=setInterval(tick,1000),close=()=>clearInterval(timer);document.defaultView?.addEventListener('pagehide',close,{once:true});const result=Object.freeze({close});installed.set(document,result);return result;
}
