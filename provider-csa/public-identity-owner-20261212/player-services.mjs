export const SERVICES_REVISION='superwin-public-20261212-r1';
export function money(value){if(typeof value!=='string'||! /^-?\d{1,50}$/.test(value))return '—';const n=BigInt(value),a=n<0n?-n:n;return(n<0n?'-':'')+(a/100n).toLocaleString('en-US')+'.'+String(a%100n).padStart(2,'0')+' ETB';}
export function installPlayerServices({doc=document,win=window}={}){
 if(doc.documentElement.dataset.swServices===SERVICES_REVISION)return;
 doc.documentElement.dataset.swServices=SERVICES_REVISION;
 const BOT='https://t.me/SuperwinSupport_bot';
 const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const bot=(text,cls='')=>{const a=el('a',cls,text);a.href=BOT;a.target='_blank';a.rel='noopener noreferrer';return a;};
 const style=el('link');style.rel='stylesheet';style.href='/csa-assets-r3/player-services.css?v='+SERVICES_REVISION;doc.head.append(style);
 let scheduled=false,paymentSequence=0,paymentIntentHandled=false;
 function openPayment(kind){
  const seq=++paymentSequence;
  const deposit=[...doc.querySelectorAll('.bottom-nav button')].find(b=>/^deposit$/i.test(b.textContent.trim()));
  if(deposit){deposit.click();if(kind==='deposit')return;}
  else{win.location.assign('/?view=deposit');return;}
  let attempts=0;const follow=()=>{if(seq!==paymentSequence)return;const withdrawal=[...doc.querySelectorAll('.payment-page button.payment-choice.withdrawal,.deposit-actions button')].find(b=>/^withdraw(?:al)?$/i.test(b.textContent.trim()));
   if(withdrawal){withdrawal.click();return;}if(++attempts<30)win.setTimeout(follow,50);
  };follow();
 }
 function mount(){
  scheduled=false;if(win.location.pathname.startsWith('/games/')||doc.body.dataset.superwinPlaying==='true')return;
  const header=doc.querySelector('.player-header');
  for(const id of ['sw-daily-cashback','sw-cashback-bonus','sw-support-launcher']){let legacy=doc.getElementById(id);if(!legacy){legacy=el('span');legacy.id=id;doc.body.append(legacy);}if(!legacy.hidden){legacy.hidden=true;legacy.setAttribute('aria-hidden','true');legacy.setAttribute('tabindex','-1');}}
  const banner=doc.querySelector('.app.player > .cashback');if(banner&&!banner.dataset.swCashback){banner.dataset.swCashback='true';banner.setAttribute('role','img');banner.setAttribute('aria-label','5% daily cashback');banner.style.setProperty('font-size','0','important');banner.style.setProperty('color','transparent','important');}
  if(header&&!doc.getElementById('sw-support-launcher-r5')){const link=bot('➤','sw-support-launcher');link.id='sw-support-launcher-r5';link.setAttribute('aria-label','Superwin Telegram bot');doc.body.append(link);}
  const telegram=doc.querySelector('.csa-home-telegram');
  if(telegram&&!telegram.dataset.swServices){telegram.dataset.swServices='true';telegram.replaceChildren(el('span','sw-telegram-icon','➤'),el('strong','','Superwin Telegram bot'),el('span','sw-telegram-arrow','›'));telegram.target='_blank';telegram.rel='noopener noreferrer';}
  if(telegram&&telegram.getAttribute('href')!==BOT)telegram.href=BOT;
  for(const link of doc.querySelectorAll('.app.player a[href],footer.player-support a[href]')){
   if(/^https?:\/\/(?:t\.me|telegram\.me)\//i.test(link.href)&&link.href!==BOT)link.href=BOT;
  }
  const footer=doc.querySelector('footer.player-support');
  if(header&&footer&&!footer.querySelector('.sw-support-footer')){
   const section=el('section','sw-support-footer');section.setAttribute('aria-label','Superwin support');
   const cta=bot('','sw-support-cta'),copy=el('span');copy.append(el('small','','NEED HELP?'),el('strong','','Superwin Telegram bot'));cta.append(el('span','sw-footer-support-icon','➤'),copy,el('b','','Open bot ›'));
   const responsible=el('p','sw-footer-responsible');responsible.append(el('b','','21+'),el('span','','Play responsibly. Set limits and take breaks.'));
   section.append(cta,responsible,el('small','sw-footer-copyright','© '+new Date().getFullYear()+' Superwin. All rights reserved.'));footer.prepend(section);
  }
  if(!paymentIntentHandled&&new URLSearchParams(win.location.search).get('payment')==='withdraw'&&doc.querySelector('.bottom-nav')){paymentIntentHandled=true;openPayment('withdraw');}
 }
 const observer=new win.MutationObserver(()=>{if(!scheduled){scheduled=true;win.requestAnimationFrame(mount);}});observer.observe(doc.body,{childList:true,subtree:true});
 const onClick=event=>{const button=event.target.closest?.('.csa-home-wallet button');if(button&&/^withdraw$/i.test(button.textContent.trim())){event.preventDefault();event.stopImmediatePropagation();openPayment('withdraw');}};
 doc.addEventListener('click',onClick,true);mount();
 return{dispose(){observer.disconnect();doc.removeEventListener('click',onClick,true);style.remove();delete doc.documentElement.dataset.swServices;}};
}
