export const SERVICES_REVISION='superwin-services-20261208-r15';
export function money(value){if(typeof value!=='string'||! /^-?\d{1,50}$/.test(value))return '—';const n=BigInt(value),a=n<0n?-n:n;return(n<0n?'-':'')+(a/100n).toLocaleString('en-US')+'.'+String(a%100n).padStart(2,'0')+' ETB';}
export function installPlayerServices({doc=document,win=window,fetcher=fetch}={}){
 if(doc.documentElement.dataset.swServices===SERVICES_REVISION)return;
 doc.documentElement.dataset.swServices=SERVICES_REVISION;
 const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const btn=(text,handler,cls='')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',handler);return b;};
 const link=(text,url,cls='')=>{const a=el('a',cls,text);a.href=url;if(url.startsWith('https://t.me/')){a.target='_blank';a.rel='noopener noreferrer';}return a;};
 const style=el('link');style.rel='stylesheet';style.href='/csa-assets-r3/player-services.css?v='+SERVICES_REVISION;doc.head.append(style);
 if(!doc.querySelector('link[rel="canonical"]')){const canonical=el('link');canonical.rel='canonical';canonical.href='https://superwinn.net/';doc.head.append(canonical);}
 for(const [attribute,name,content]of [['property','og:site_name','Superwin'],['name','description','Superwin games, Player account, ETB wallet and support.']])if(!doc.querySelector('meta['+attribute+'="'+name+'"]')){const meta=el('meta');meta.setAttribute(attribute,name);meta.content=content;doc.head.append(meta);}
 if(![...doc.querySelectorAll('script[type="application/ld+json"]')].some(node=>/"@type"\s*:\s*"WebSite"/.test(node.textContent))){const schema=el('script');schema.type='application/ld+json';schema.textContent=JSON.stringify({'@context':'https://schema.org','@type':'WebSite',name:'Superwin',url:'https://superwinn.net/'});doc.head.append(schema);}
 let dialog=null,abort=null,generation=0,opener=null,scheduled=false,paymentSequence=0,language='en',authIntentHandled=false,paymentIntentHandled=false,paymentLogin=null,openingDeposit=false,disposed=false;
 const startupQuery=new URLSearchParams(win.location.search);
 const conversation=[];
 function close(){generation++;abort?.abort();abort=null;const wasOpen=Boolean(dialog);if(dialog){dialog.close?.();dialog.remove();dialog=null;}if(wasOpen)opener?.focus({preventScroll:true});opener=null;}
 function openPayment(kind){
  if(disposed)return;
  close();paymentLogin=null;const seq=++paymentSequence;
  const deposit=[...doc.querySelectorAll('.bottom-nav button')].find(b=>/^deposit$/i.test(b.textContent.trim()));
  if(deposit){openingDeposit=true;try{deposit.click();}finally{openingDeposit=false;}if(kind==='deposit')return;}
  else{win.location.assign(kind==='withdraw'?'/?view=deposit&payment=withdraw':'/?view=deposit');return;}
  let attempts=0;const follow=()=>{if(disposed||seq!==paymentSequence)return;const withdrawal=doc.querySelector('.payment-page button.payment-choice.withdrawal')||[...doc.querySelectorAll('.deposit-actions button')].find(b=>/^withdraw(?:al)?$/i.test(b.textContent.trim()));
   if(withdrawal){withdrawal.click();return;}if(++attempts<30)win.setTimeout(follow,50);
  };follow();
 }
 function open(_mode='support',source){
  if(disposed)return;
  close();opener=source||doc.activeElement;dialog=el('dialog','sw-services-dialog sw-support-chat');dialog.setAttribute('aria-label','Superwin Support');
  const heading=el('header','sw-services-heading'),back=btn('‹',close,'sw-services-back'),avatar=el('span','sw-support-avatar','S'),title=el('span','sw-support-title');
  back.setAttribute('aria-label','Back to website');title.append(el('strong','','Superwin AI · Support'),el('small','','AI support'));const dismiss=btn('×',close,'sw-services-close');dismiss.setAttribute('aria-label','Close support');heading.append(back,avatar,title,dismiss);
  const messages=el('div','sw-services-messages');messages.setAttribute('aria-live','polite');messages.setAttribute('role','log');messages.setAttribute('aria-label','Support conversation');
  const choices=el('div','sw-support-languages');choices.setAttribute('aria-label','Choose language');
  for(const [value,label]of [['en','English'],['so','Soomaali']])choices.append(btn(label,()=>{language=value;conversation.push({kind:'question',text:value==='so'?'Af Soomaali aan ku hadalno.':'Let’s speak English.'},{kind:'answer',text:value==='so'?'Ku soo dhowow Superwin Support. Sideen kuu caawin karaa?':'Welcome to Superwin Support. How can I help?'});paint();}));
  const quick=el('nav','sw-services-quick');quick.setAttribute('aria-label','Support shortcuts');quick.append(link('Telegram Support','https://t.me/SuperwinSupport_bot'),btn('Deposit',()=>openPayment('deposit'),'sw-quick-deposit'),btn('Withdraw',()=>openPayment('withdraw'),'sw-quick-withdraw'),btn('Forgot password',()=>{conversation.push({kind:'answer',text:language==='so'?'Soo celinta akoonka kala xiriir taageerada rasmiga ah. Ha dirin password, PIN ama OTP.':'For account recovery, contact official support. Never share your password, PIN or OTP.',support:true});paint();},'sw-quick-password'));
  const form=el('form','sw-services-form'),languageButton=btn('◎',()=>{choices.hidden=!choices.hidden;},'sw-language-button');languageButton.setAttribute('aria-label','Choose language');
  const field=el('textarea');field.setAttribute('aria-label','Your question');field.placeholder='Type your message…';field.maxLength=600;field.rows=1;field.required=true;const send=btn('➤',()=>{},'sw-support-send');send.type='submit';send.setAttribute('aria-label','Send');
  form.append(languageButton,field,send);
  function paint(){
   messages.replaceChildren();const welcome=el('p','sw-services-answer',"Hi! I’m the Superwin support assistant. I can help with deposits, withdrawals, games and bonuses. Which language would you like to use?");messages.append(welcome,choices);
   for(const item of conversation){const bubble=el('p',item.kind==='question'?'sw-services-question':'sw-services-answer');for(const piece of item.text.split(/(https?:\/\/[^\s)]+)/g))bubble.append(/^https?:\/\//.test(piece)?link('Open Player website','/?view=games'):doc.createTextNode(piece));if(item.support)bubble.append(link('Contact support','https://t.me/SuperWinnerSupport'));messages.append(bubble);}
   messages.scrollTop=messages.scrollHeight;
  }
  const request=generation;abort=new AbortController();const signal=abort.signal;
  form.addEventListener('submit',async event=>{
   event.preventDefault();const question=field.value.trim();if(!question||send.disabled)return;send.disabled=true;conversation.push({kind:'question',text:question});field.value='';paint();
   try{const response=await fetcher('https://superwinn.net/telegram/answer',{method:'POST',credentials:'omit',headers:{'content-type':'application/json'},body:JSON.stringify({question,language}),signal});const data=await response.json();if(!response.ok||typeof data.answer!=='string')throw Error();if(request===generation){conversation.push({kind:'answer',text:data.answer});paint();}}
   catch{if(request===generation){conversation.push({kind:'answer',text:language==='so'?'Taabo Telegram Support si aad ula xiriirto taageerada.':'Open Telegram Support to contact the support team.'});paint();}}
   finally{if(request===generation)send.disabled=false;}
  });
  dialog.append(heading,messages,quick,form);dialog.addEventListener('cancel',event=>{event.preventDefault();close();});dialog.addEventListener('click',event=>{if(event.target===dialog)close();});doc.body.append(dialog);dialog.showModal();paint();
 }
 function mount(){
  scheduled=false;if(disposed||win.location.pathname.startsWith('/games/')||doc.body.dataset.superwinPlaying==='true')return;
  const header=doc.querySelector('.player-header');
  for(const banner of doc.querySelectorAll('.player-dialog [aria-label="ZPLAY player promotion"]'))banner.setAttribute('aria-label','Superwin player promotion');
  // Separate phone-login autofill from staff usernames without changing the
  // original field names, credential values or submit handler.
  for(const form of doc.querySelectorAll('.player-dialog:is(.dialog-login,.dialog-register) .auth-form')){
   const registering=Boolean(form.closest('.dialog-register'));
   form.id=registering?'superwin-player-register':'superwin-player-login';
   for(const field of form.querySelectorAll('input')){
    const phone=field.type==='tel'||['phone','phone_number','mobile','username'].includes(field.name);
    if(phone){field.autocomplete='section-superwin-player username';field.inputMode='tel';field.id='superwin-player-phone';if(!field.pattern)field.pattern='[+]?[0-9]{7,20}';}
    else if(['password','confirm_password'].includes(field.name)){
     const confirm=field.name==='confirm_password';field.setAttribute('aria-label',confirm?'Confirm Password':'Password');
     field.autocomplete='section-superwin-player '+(registering||confirm?'new-password':'current-password');
     field.id=confirm?'superwin-player-confirm-password':'superwin-player-password';
     const group=field.closest('.field')||field.parentElement;
     const native=group.querySelector('.portal-r9-password-eye'),own=group.querySelector('.sw-auth-password-toggle');
     if(native){own?.remove();native.setAttribute('aria-controls',field.id);}
     else if(!own){
      const toggle=btn('Show password',event=>{event.preventDefault();event.stopPropagation();const show=field.type==='password';field.type=show?'text':'password';toggle.textContent=show?'Hide password':'Show password';toggle.setAttribute('aria-pressed',String(show));},'sw-auth-password-toggle');
      toggle.setAttribute('aria-controls',field.id);toggle.setAttribute('aria-pressed','false');field.after(toggle);
     }
    }
   }
  }
  if(!authIntentHandled&&header){
   const intent=startupQuery.get('auth');
   if(intent==='login'||intent==='register'){
    if(header.classList.contains('signed-in-header'))authIntentHandled=true;
    else{
     const button=[...header.querySelectorAll('button')].find(node=>intent==='login'?/^(?:log\s?in|sign in)$/i.test(node.textContent.trim()):/^(?:register|sign up)$/i.test(node.textContent.trim()));
     if(button){authIntentHandled=true;button.click();}
    }
   }
  }
  for(const id of ['sw-daily-cashback','sw-cashback-bonus','sw-support-launcher']){let legacy=doc.getElementById(id);if(!legacy){legacy=el('span');legacy.id=id;doc.body.append(legacy);}if(!legacy.hidden){legacy.hidden=true;legacy.setAttribute('aria-hidden','true');legacy.setAttribute('tabindex','-1');}}
  const banner=doc.querySelector('.app.player > .cashback');if(banner&&!banner.dataset.swCashback){banner.dataset.swCashback='true';banner.setAttribute('role','img');banner.setAttribute('aria-label','5% daily cashback');banner.style.setProperty('font-size','0','important');banner.style.setProperty('color','transparent','important');}
  if(header&&!doc.getElementById('sw-support-launcher-r5')){const button=btn('💬',event=>open('support',event.currentTarget),'sw-support-launcher');button.id='sw-support-launcher-r5';button.setAttribute('aria-label','Chat with Superwin support');doc.body.append(button);}
  const telegram=doc.querySelector('.csa-home-telegram');
  if(telegram&&!telegram.dataset.swServices){telegram.dataset.swServices='true';telegram.replaceChildren(el('span','sw-telegram-icon','➤'),el('strong','','Superwin Telegram bot'),el('b','sw-recommended','RECOMMENDED'));const chips=el('span','sw-telegram-chips');for(const text of ['Deposit','Password','Bonuses','Promos'])chips.append(el('span','',text));telegram.append(chips,el('span','sw-telegram-arrow','›'));}
  if(telegram&&telegram.getAttribute('href')!=='https://t.me/SuperwinSupport_bot')telegram.href='https://t.me/SuperwinSupport_bot';
  for(const a of doc.querySelectorAll('footer a')){if(/t\.me\/(?:NEXTwinbet_both_24_7_bot|Nextwinsupportofficail)/i.test(a.href))a.href=/both_24_7_bot/i.test(a.href)?'https://t.me/SuperwinSupport_bot':'https://t.me/SuperWinnerSupport';}
  const footer=doc.querySelector('footer.player-support');
  if(header&&footer&&!footer.querySelector('.sw-support-footer')){
   const section=el('section','sw-support-footer');section.setAttribute('aria-label','Support and payments');
   const cta=btn('',event=>open('support',event.currentTarget),'sw-support-cta'),copy=el('span');copy.append(el('small','','NEED HELP?'),el('strong','','Chat with Support'));cta.append(el('span','sw-footer-support-icon','◉'),copy,el('b','','Chat now ›'));
   const contacts=el('div','sw-footer-contacts');for(const [label,sub,url]of [['Support','Contact support','https://t.me/SuperWinnerSupport'],['Bot','Support in chat','https://t.me/SuperwinSupport_bot']]){const a=link('',url),text=el('span');text.append(el('strong','',label),el('small','',sub));a.append(el('span','sw-footer-telegram','➤'),text);contacts.append(a);}
   const payments=el('section','sw-footer-payments');payments.setAttribute('aria-label','Fast and secure payments');payments.append(el('strong','','Fast & secure payments'));const controls=el('div','sw-footer-payment-actions');
   for(const [kind,label]of [['deposit','Deposit'],['withdraw','Withdraw']]){const group=el('div','sw-footer-payment-action');group.append(btn(label,()=>openPayment(kind),'sw-footer-'+kind),btn('How to',event=>{conversation.push({kind:'answer',text:kind==='deposit'?'Open Deposit in your Player account and follow the current payment instructions shown there.':'Open Withdraw in your Player account to see the available withdrawal options.'});open('support',event.currentTarget);},'sw-payment-help'));controls.append(group);}payments.append(controls);
   const responsible=el('p','sw-footer-responsible');responsible.append(el('b','','21+'),el('span','','Play responsibly. Set limits and take breaks.'));
   section.append(cta,contacts,payments,responsible,el('small','sw-footer-copyright','© '+new Date().getFullYear()+' Superwin. All rights reserved.'));footer.prepend(section);
  }
  // The native guest action opens its own login dialog. Resume only after that
  // dialog closes with the native signed-in header; a cancelled login clears it.
  if(paymentLogin){
   if(paymentLogin.seq!==paymentSequence)paymentLogin=null;
   else if(doc.querySelector('.player-dialog:is(.dialog-login,.dialog-register) .auth-form'))paymentLogin.seen=true;
   else if(paymentLogin.seen&&!paymentLogin.resuming){
    if(!header?.classList.contains('signed-in-header'))paymentLogin=null;
    else{paymentLogin.resuming=true;const seq=paymentSequence;win.requestAnimationFrame(()=>{if(!paymentLogin||paymentLogin.seq!==seq||seq!==paymentSequence)return;paymentLogin=null;if(doc.querySelector('.player-header.signed-in-header')&&!doc.querySelector('.player-dialog:is(.dialog-login,.dialog-register) .auth-form'))openPayment('withdraw');});}
   }
  }
  if(!paymentIntentHandled&&startupQuery.get('payment')==='withdraw'&&doc.querySelector('.bottom-nav')){paymentIntentHandled=true;openPayment('withdraw');}
  if(header&&win.location.pathname==='/'&&win.history?.replaceState){
   const current=new URLSearchParams(win.location.search);
   const known=[...current.keys()].every(key=>['view','auth','payment','signed_out'].includes(key));
   const authReady=!current.has('auth')||authIntentHandled;
   const paymentReady=current.get('payment')!=='withdraw'||paymentIntentHandled;
   if(current.size&&known&&authReady&&paymentReady)win.history.replaceState(win.history.state,'','/'+(win.location.hash||''));
  }
  for(const anchor of doc.querySelectorAll('a[href]')){
   let target;try{target=new URL(anchor.href,win.location.href);}catch{continue;}
   if(!['nextwin.superwinn.net','play.superwinn.net','www.superwinn.net','superwin-player.apdiy61.workers.dev'].includes(target.hostname))continue;
   if(target.protocol!=='https:')continue;
   target.hostname='superwinn.net';target.port='';
   if(target.pathname==='/'){if(target.searchParams.get('view')==='games')target.searchParams.delete('view');target.searchParams.delete('signed_out');}
   anchor.href=target.href;
   if(/^(?:https?:\/\/)?(?:nextwin\.superwinn\.net|play\.superwinn\.net|www\.superwinn\.net|superwin-player\.apdiy61\.workers\.dev)(?:[/?#]|$)/i.test(anchor.textContent.trim()))anchor.textContent='Superwin';
  }

 }
 const observer=new win.MutationObserver(()=>{if(!disposed&&!scheduled){scheduled=true;win.requestAnimationFrame(mount);}});observer.observe(doc.body,{childList:true,subtree:true});
 const paymentClick=event=>{
  if(disposed)return;
  const native=event.target.closest?.('.bottom-nav button');
  if(!openingDeposit&&native&&/^deposit$/i.test(native.textContent.trim())){paymentLogin=null;paymentSequence++;}
  const withdrawal=event.target.closest?.('.payment-page button.payment-choice.withdrawal,.deposit-actions button');
  if(withdrawal&&(withdrawal.matches('.payment-page button.payment-choice.withdrawal')||/^withdraw(?:al)?$/i.test(withdrawal.textContent.trim()))&&doc.querySelector('.player-header:not(.signed-in-header)'))paymentLogin={seq:++paymentSequence,seen:Boolean(doc.querySelector('.player-dialog:is(.dialog-login,.dialog-register) .auth-form'))};
  const button=event.target.closest?.('.csa-home-wallet button');
  if(button&&/^withdraw$/i.test(button.textContent.trim())){event.preventDefault();event.stopImmediatePropagation();openPayment('withdraw');}
 };
 doc.addEventListener('click',paymentClick,true);
 mount();return{open,close,dispose(){disposed=true;observer.disconnect();doc.removeEventListener('click',paymentClick,true);paymentLogin=null;paymentSequence++;close();style.remove();delete doc.documentElement.dataset.swServices;}};
}
