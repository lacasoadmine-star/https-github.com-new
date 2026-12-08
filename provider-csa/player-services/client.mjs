export const SERVICES_REVISION='superwin-services-20261208-r4';
export function money(value){if(typeof value!=='string'||! /^-?\d{1,50}$/.test(value))return '—';const n=BigInt(value),a=n<0n?-n:n;return(n<0n?'-':'')+(a/100n).toLocaleString('en-US')+'.'+String(a%100n).padStart(2,'0')+' ETB';}
export function installPlayerServices({doc=document,win=window,fetcher=fetch}={}){
 if(doc.documentElement.dataset.swServices===SERVICES_REVISION)return;
 doc.documentElement.dataset.swServices=SERVICES_REVISION;
 const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const btn=(text,handler,cls='')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',handler);return b;};
 const link=(text,url,cls='')=>{const a=el('a',cls,text);a.href=url;if(url.startsWith('https://t.me/')){a.target='_blank';a.rel='noopener noreferrer';}return a;};
 const style=el('link');style.rel='stylesheet';style.href='/csa-assets-r3/player-services.css?v='+SERVICES_REVISION;doc.head.append(style);
 let dialog=null,abort=null,generation=0,opener=null,scheduled=false,paymentSequence=0;
 function close(){generation++;abort?.abort();abort=null;if(dialog){dialog.close?.();dialog.remove();dialog=null;}opener?.focus();}
 function login(){close();[...doc.querySelectorAll('.player-header button')].find(b=>/^login$/i.test(b.textContent.trim()))?.click();}
 function openPayment(kind){
  close();const seq=++paymentSequence;
  const deposit=[...doc.querySelectorAll('.bottom-nav button')].find(b=>/^deposit$/i.test(b.textContent.trim()));
  if(deposit){deposit.click();if(kind==='deposit')return;}
  else{win.location.assign('/?view=deposit');return;}
  let attempts=0;const follow=()=>{if(seq!==paymentSequence)return;const withdrawal=[...doc.querySelectorAll('.deposit-actions button')].find(b=>/^withdraw(?:al)?$/i.test(b.textContent.trim()));
   if(withdrawal){withdrawal.click();return;}if(++attempts<30)win.setTimeout(follow,50);
  };follow();
 }
 function open(mode='support',source){
  if(!['support','transactions','cashback'].includes(mode))mode='support';
  close();opener=source||doc.activeElement;dialog=el('dialog','sw-services-dialog');dialog.setAttribute('aria-label','Superwin support and wallet');
  const heading=el('header','sw-services-heading');heading.append(el('strong','','Superwin'),btn('×',close,'sw-services-close'));heading.lastChild.setAttribute('aria-label','Close support');
  const tabs=el('nav','sw-services-tabs');tabs.setAttribute('aria-label','Support sections');const content=el('div','sw-services-content');
  const controls=[['support','Support'],['transactions','Transactions'],['cashback','Cashback']].map(([id,text])=>{const b=btn(text,()=>select(id));b.dataset.section=id;tabs.append(b);return b;});
  dialog.append(heading,tabs,content);dialog.addEventListener('cancel',event=>{event.preventDefault();close();});dialog.addEventListener('click',event=>{if(event.target===dialog)close();});doc.body.append(dialog);dialog.showModal();select(mode);
  async function select(section){
   const request=++generation;abort?.abort();abort=new AbortController();content.replaceChildren();for(const b of controls)b.setAttribute('aria-pressed',String(b.dataset.section===section));
   if(section==='support'){
    const title=el('h2','','How can we help?'),note=el('p','sw-services-muted','Ask about Superwin games, your account, deposits or withdrawals. Never send a password, PIN or cash code.');
    const quick=el('div','sw-services-quick');quick.append(btn('Deposit',()=>openPayment('deposit')),btn('Withdraw',()=>openPayment('withdraw')),link('Telegram support','https://t.me/SuperwinSupport_bot'));
    const messages=el('div','sw-services-messages');messages.setAttribute('aria-live','polite');const form=el('form','sw-services-form'),language=el('select');language.setAttribute('aria-label','Support language');for(const [v,t]of[['en','English'],['so','Af-Soomaali']]){const option=el('option','',t);option.value=v;language.append(option);}const field=el('textarea');field.setAttribute('aria-label','Your question');field.placeholder='Type your question…';field.maxLength=600;field.required=true;const send=btn('Send',()=>{});send.type='submit';
    form.append(language,field,send);form.addEventListener('submit',async event=>{
     event.preventDefault();const question=field.value.trim();if(!question||send.disabled)return;send.disabled=true;messages.append(el('p','sw-services-question',question));field.value='';
     try{const response=await fetcher('https://superwinn.net/telegram/answer',{method:'POST',credentials:'omit',headers:{'content-type':'application/json'},body:JSON.stringify({question,language:language.value}),signal:abort.signal});const data=await response.json();if(!response.ok||typeof data.answer!=='string')throw Error();if(request===generation){const reply=el('p','sw-services-answer');const pieces=data.answer.split(/(https?:\/\/[^\s)]+)/g);for(const piece of pieces)reply.append(/^https?:\/\//.test(piece)?link('Open Player website','/?view=games'):doc.createTextNode(piece));messages.append(reply);}}
     catch{if(request===generation)messages.append(el('p','sw-services-answer',language.value==='so'?'Hadda jawaab lama heli karo. Taabo Telegram support.':'Please try again shortly, or open Telegram support.'));}
     finally{if(request===generation)send.disabled=false;}
    });content.append(title,note,quick,messages,form);field.focus();return;
   }
   content.append(el('h2','',section==='cashback'?'5% Daily Cashback':'Your transactions'));
   const status=el('p','sw-services-muted','Reading your account…');status.setAttribute('role','status');content.append(status);
   try{
    const response=await fetcher('/api/csa/activity?period=day',{credentials:'same-origin',cache:'no-store',signal:abort.signal});
    if(request!==generation)return;
    if(response.status===401){status.textContent='Sign in to see your own transactions and cashback.';content.append(btn('Login',login,'sw-services-primary'));return;}
    const data=await response.json();if(!response.ok||data.currency!=='ETB'||data.moneyUnit!=='MINOR')throw Error();status.remove();
    if(section==='cashback'){
     content.append(el('p','',typeof data.cashbackTerms==='string'?data.cashbackTerms:'5% daily cashback applies to eligible verified net losses. Terms apply.'));
     const rows=Array.isArray(data.cashback)?data.cashback:[];
     if(!rows.length)content.append(el('p','sw-services-muted','No cashback credit is recorded for this period.'));
     for(const row of rows.slice(0,62)){const item=el('article','sw-services-record');item.append(el('strong','',String(row.day||'')),el('span','',String(row.status||'')),el('b','',money(row.credited_minor)));content.append(item);}
    }else{
     const rows=Array.isArray(data.movements)?data.movements:[];
     if(!rows.length)content.append(el('p','sw-services-muted','No wallet transactions today.'));
     for(const row of rows.slice(0,100)){const item=el('article','sw-services-record');item.append(el('strong','',String(row.kind||'Transaction').replaceAll('_',' ')),el('b','',money(row.amount_minor)),el('small','',String(row.created_at||'')),el('small','',String(row.id||'')));content.append(item);}
    }
    content.append(link('View full history','/?view=history','sw-services-history'));
   }catch{if(request===generation)status.textContent='Your account information is temporarily unavailable. Open History or try again shortly.';}
  }
 }
 function mount(){
  scheduled=false;if(win.location.pathname.startsWith('/games/'))return;
  const header=doc.querySelector('.player-header');
  if(header&&!doc.getElementById('sw-daily-cashback')){const strip=btn('5% daily cashback',event=>open('cashback',event.currentTarget),'sw-cashback-strip');strip.id='sw-daily-cashback';strip.prepend(el('span','sw-cashback-icon','↺'));header.before(strip);}
  if(header&&!doc.getElementById('sw-support-launcher')){const button=btn('Help',event=>open('support',event.currentTarget),'sw-support-launcher');button.id='sw-support-launcher';button.setAttribute('aria-label','Chat with Superwin support');doc.body.append(button);}
  const telegram=doc.querySelector('.csa-home-telegram');
  if(telegram&&!telegram.dataset.swServices){telegram.dataset.swServices='true';telegram.replaceChildren(el('span','sw-telegram-icon','➤'),el('strong','','Superwin Telegram bot'),el('b','sw-recommended','RECOMMENDED'));const chips=el('span','sw-telegram-chips');for(const text of ['Deposit','Withdraw','Support','Promos'])chips.append(el('span','',text));telegram.append(chips,el('span','sw-telegram-arrow','›'));}
  if(telegram&&telegram.getAttribute('href')!=='https://t.me/SuperwinSupport_bot')telegram.href='https://t.me/SuperwinSupport_bot';
  for(const a of doc.querySelectorAll('footer a')){if(/t\.me\/(?:NEXTwinbet_both_24_7_bot|Nextwinsupportofficail)/i.test(a.href))a.href=/both_24_7_bot/i.test(a.href)?'https://t.me/SuperwinSupport_bot':'https://t.me/SuperWinnerSupport';}
  const wallet=doc.querySelector('.csa-home-wallet');
  if(wallet&&!doc.getElementById('sw-cashback-bonus')){const section=el('section','sw-home-bonuses');section.id='sw-cashback-bonus';section.append(el('h2','','Bonuses'));const card=btn('',event=>open('cashback',event.currentTarget),'sw-cashback-card');card.append(el('span','sw-cashback-number','5%'),el('strong','','Daily cashback'),el('small','','View details'),el('span','sw-cashback-chevron','›'));section.append(card);wallet.after(section);}
  if(wallet&&!wallet.querySelector('.sw-wallet-subtitle')){const title=wallet.querySelector('strong');title?.append(el('small','sw-wallet-subtitle','Fast & secure payments'));}
 }
 const observer=new win.MutationObserver(()=>{if(!scheduled){scheduled=true;win.requestAnimationFrame(mount);}});observer.observe(doc.body,{childList:true,subtree:true});
 doc.addEventListener('click',event=>{const button=event.target.closest?.('.csa-home-wallet button');if(button&&/^withdraw$/i.test(button.textContent.trim())){event.preventDefault();event.stopImmediatePropagation();openPayment('withdraw');}},true);
 mount();return{open,close,dispose(){observer.disconnect();close();style.remove();delete doc.documentElement.dataset.swServices;}};
}
