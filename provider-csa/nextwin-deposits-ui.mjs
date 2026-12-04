const API='/api/csa/deposits/';
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
async function api(path,body){
 const response=await fetch(API+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',
  headers:{accept:'application/json',...(body===undefined?{}:{'content-type':'application/json'})},
  ...(body===undefined?{}:{body:JSON.stringify(body)})});
 const value=await response.json().catch(()=>({error:'CONNECTION_UNAVAILABLE'}));
 if(!response.ok)throw Object.assign(Error(value.error||value.reason||'CONNECTION_UNAVAILABLE'),{status:response.status});
 return value;
}
const safeLink=value=>{try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='t.me'&&u.pathname==='/NEXTwinbet_both_24_7_bot'?u.href:null;}catch{return null;}};
const messages={
 PAYER_PHONE_VERIFICATION_REQUIRED:'Verify your own payment phone with the Nextwin bot first.',
 LEGACY_PAYMENT_CLAIM_UNSAFE:'Direct deposits are awaiting final verification. Use your existing Agent deposit option.',
 PLAYER_LOGIN_REQUIRED:'Sign in to your existing player account first.',
 ACTIVE_PLAYER_SESSION_REQUIRED:'Sign in to your existing player account first.',
 VERIFIED_PAYER_REQUIRED:'Verify your payment phone with the Nextwin bot first.',
 PAYMENT_NOT_READY:'Direct deposits are not ready. Use your existing Agent deposit option.',
 LEGACY_CLAIM_GUARD_REQUIRED:'Direct deposits are awaiting verification. Your wallet has not changed.',
 PROVIDER_UNAVAILABLE:'Verification is temporarily unavailable. Keep this request and retry.',
 RECEIPT_PENDING:'The provider has not confirmed this payment yet.',
};
function explain(code){return messages[code]||'Payment is not yet confirmed. Your wallet has not changed. ('+String(code||'PENDING').replace(/[^A-Z0-9_]/g,'').slice(0,64)+')';}
let open=false,directAvailable=false;
api('config').then(c=>{directAvailable=c.ready===true||c.reason==='PAYER_PHONE_VERIFICATION_REQUIRED';}).catch(()=>{});
async function showDeposits(){
 if(open)return;open=true;
 const dialog=document.createElement('dialog');dialog.className='nextwin-direct-deposit';
 const close=text('button','Close');close.type='button';close.className='nw-close';
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{open=false;dialog.remove();});
 const heading=text('h2','Deposit · ETB'),notice=text('p','Loading payment verification…'),form=document.createElement('form');
 form.method='dialog';dialog.append(close,heading,notice,form);document.body.append(dialog);dialog.showModal();
 let config;
 try{config=await api('config');}catch(error){notice.textContent=explain(error.message);if(error.status===401){const link=text('a','Sign in');link.href='/?view=login';form.append(link);}return;}
 if(!config.ready && config.verified_payer){notice.textContent=explain(config.reason||'PAYMENT_NOT_READY');return;}
 notice.textContent='Only payments confirmed by the payment provider are added to your existing wallet.';
 const bankLabel=text('label','Payment service'),bank=document.createElement('select');bank.required=true;
 for(const entry of config.banks||[]){const option=text('option',entry.name||entry.id);option.value=entry.id;bank.append(option);}
 bankLabel.append(bank);form.append(bankLabel);
 const merchant=text('p',''),phoneLabel=text('label','Your verified payer phone'),phone=document.createElement('input');
 phone.type='tel';phone.autocomplete='tel';phone.required=true;phone.value=config.verified_payer?.phone||'';phone.readOnly=true;phoneLabel.append(phone);form.append(merchant,phoneLabel);
 function recipient(){const selected=(config.banks||[]).find(b=>b.id===bank.value);merchant.textContent=selected?.merchant?'Receiver: '+selected.merchant.name+' · '+selected.merchant.phone:'';}
 bank.addEventListener('change',recipient);recipient();
 const proof=text('button','Verify my phone with Telegram');proof.type='button';
 proof.addEventListener('click',async()=>{proof.disabled=true;try{
  const result=await api('telegram/link',{}),href=safeLink(result.url||result.link);
  if(!href)throw Error('TELEGRAM_UNAVAILABLE');const a=text('a','Open Nextwin bot to verify your phone');a.href=href;a.target='_blank';a.rel='noopener noreferrer';proof.replaceWith(a);
  notice.textContent='Share your own contact in the bot, then close and reopen Deposit.';
 }catch(error){notice.textContent=explain(error.message);proof.disabled=false;}});
 const create=text('button','Create deposit request');create.type='button';create.disabled=!phone.value||!config.ready;
 if(!phone.value)form.append(proof);
 form.append(create);
 let intent=null,key=null,busy=false;
 const smsLabel=text('label','Paste the payment SMS or receipt reference'),sms=document.createElement('textarea');sms.rows=5;sms.maxLength=7000;sms.required=true;smsLabel.append(sms);
 const verify=text('button','Verify payment');verify.type='button';verify.disabled=true;
 const receipt=text('p','');
 create.addEventListener('click',async()=>{if(busy)return;busy=true;create.disabled=true;
  try{key=key||crypto.randomUUID();intent=await api('intents',{bank:bank.value,payer_phone:phone.value,key});bank.disabled=true;
   notice.textContent='Send to the receiver above after creating this request. Then paste the payment SMS below.';
   form.append(smsLabel,verify,receipt);verify.disabled=false;
  }catch(error){notice.textContent=explain(error.message);create.disabled=false;}finally{busy=false;}
 });
 verify.addEventListener('click',async()=>{if(busy||!intent||!sms.value.trim())return;busy=true;verify.disabled=true;
  try{const result=await api('intents/'+encodeURIComponent(intent.id)+'/verify',{sms:sms.value.trim()});
   if(result.status==='credited'){
    const value=String(result.amount_minor||'0').padStart(3,'0');receipt.textContent='Confirmed: '+value.slice(0,-2)+'.'+value.slice(-2)+' ETB added to your wallet.';
    notice.textContent='Payment confirmed once. Reload your wallet to see the current balance.';sms.value='';sms.disabled=true;
    const reload=text('button','Refresh wallet');reload.type='button';reload.addEventListener('click',()=>location.reload());form.append(reload);
   }else{receipt.textContent=explain(result.reason||'RECEIPT_PENDING');verify.disabled=false;}
  }catch(error){receipt.textContent=explain(error.message);verify.disabled=false;}finally{busy=false;}
 });
}
if(!document.getElementById('nextwin-deposit-style')){
 const style=document.createElement('link');style.id='nextwin-deposit-style';style.rel='stylesheet';style.href='/csa-assets-r3/nextwin-deposits-20261204.css';document.head.append(style);
 const restore=()=>{document.title='Nextwin.bet';for(const a of document.querySelectorAll('footer a[href^="https://t.me/"],.csa-home-telegram')){a.href='https://t.me/NEXTwinbet_both_24_7_bot';a.hidden=false;}};
 restore();new MutationObserver(restore).observe(document.body,{subtree:true,childList:true});
 document.addEventListener('click',event=>{
  const target=event.target.closest('button,a');if(!target||target.closest('.nextwin-direct-deposit'))return;
  const label=(target.getAttribute('aria-label')||target.textContent||'').trim();
  if(directAvailable&&/^deposit$/i.test(label)){event.preventDefault();event.stopImmediatePropagation();void showDeposits();}
 },true);
 const params=new URL(location.href).searchParams;if(params.get('view')==='deposit')api('config').then(c=>{if(c.ready||c.reason==='PAYER_PHONE_VERIFICATION_REQUIRED')void showDeposits();}).catch(()=>{});
}
