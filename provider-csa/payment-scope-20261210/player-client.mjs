// Inline Deposit information only. No Play interception, iframe mutation,
// synthetic outcome, money request, account creation or global fetch override.
export function installPaymentTerms(){
 if(window.__swPaymentTermsV1)return;window.__swPaymentTermsV1=true;
 const money=n=>new Intl.NumberFormat('en-ET',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(n||0)/100)+' ETB';
 const style=document.createElement('style');style.textContent='.sw-payment-terms{margin:18px 0;padding:18px;background:#102233;color:#eef6f8;border:1px solid #315162;border-radius:12px;font:400 16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}.sw-payment-terms h3{font-size:21px;margin:0 0 12px}.sw-payment-terms button{min-height:44px;padding:10px 16px;margin-top:12px;border:0;border-radius:7px;background:#23c657;color:#062713;font:700 16px/1.4 system-ui;cursor:pointer}.sw-payment-terms button:disabled{opacity:.65;cursor:wait}.sw-payment-terms label{display:flex;align-items:flex-start;gap:10px;margin:12px 0}.sw-payment-terms input{min-width:22px;height:22px}.sw-payment-terms small{display:block;font-size:14px;color:#c9dde7}.sw-payment-terms [role=alert]{color:#ffd6bc}';document.head.append(style);
 const element=(name,text)=>{const e=document.createElement(name);if(text!==undefined)e.textContent=text;return e;};
 let current=null,timer=null,scheduled=false,stopped=false;
 async function mount(page){
  const card=element('section');card.className='sw-payment-terms';card.setAttribute('aria-label','Agent deposit terms');page.append(card);current=card;
  let state=null,busy=false;
  const get=async()=>{const r=await fetch('/api/csa/payment-scope',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error(r.status===401?'Sign in to view your payment addresses.':'Payment details could not be refreshed. Please retry.');return r.json();};
  const notice=message=>{let p=card.querySelector('[role=alert]');if(!p){p=element('p');p.setAttribute('role','alert');card.append(p);}p.textContent=message;};
  function render(){
   if(!card.isConnected)return;card.replaceChildren();card.append(element('h3','Agent Deposits & Withdrawal Address'));
   card.append(element('p','Your payment address: '+(state.phone||'Contact support to verify your registered phone.')));
   if(!state.accepted){
    card.append(element('p','For new Agent deposits, wager 90% of the deposited amount in official provider games before withdrawing those new funds. Up to two payment Agents may be linked to your account. Withdraw to your registered phone or one of your permitted cash Agents.'));
    card.append(element('p','Your existing eligible balance and withdrawals already requested keep their existing rights. Accepting these terms does not move money.'));
    const label=element('label'),check=element('input');check.type='checkbox';label.append(check,element('span','I accept these terms for future Agent deposits.'));card.append(label);
    const accept=element('button','Accept new Agent deposit terms');accept.type='button';accept.disabled=true;check.onchange=()=>{accept.disabled=!check.checked||!state.phone;};
    accept.onclick=async()=>{if(busy||!check.checked)return;busy=true;accept.disabled=true;try{const r=await fetch('/api/csa/payment-scope',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action:'accept',version:state.version,phone:state.phone,confirmed:true}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('The acceptance could not be confirmed. Retry this same action.');state=await r.json();render();}catch(e){notice(e.message);accept.disabled=false;}finally{busy=false;}};card.append(accept);
   }else{
    card.append(element('p','Available to withdraw: '+money(state.withdrawable_minor)),element('p','New deposit turnover: '+money(state.turnover_minor)+' / '+money(state.required_minor)));
    card.append(element('h4','Permitted payment Agents'));for(const a of state.agents){const p=element('p',(a.name||a.username)+' · '+a.username+' · '+a.public_id);p.append(element('small',a.payment_address||a.address||''));card.append(p);}if(!state.agents.length)card.append(element('p','Your first new deposit links its payment Agent.'));
   }
   if(state.history.agents.length){card.append(element('h4','Agents who deposited to you'));for(const a of state.history.agents){const p=element('p',(a.name||a.username)+' · '+a.username);p.append(element('small',a.payment_address||a.address||''));card.append(p);}}
   if(state.history.next){const more=element('button','More deposit Agents');more.type='button';more.onclick=async()=>{if(busy)return;busy=true;more.disabled=true;try{const r=await fetch('/api/csa/payment-scope?after='+encodeURIComponent(state.history.next),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('More deposit addresses could not be refreshed.');const next=await r.json();state={...next,history:{...next.history,agents:[...state.history.agents,...next.history.agents]}};render();}catch(e){notice(e.message);more.disabled=false;}finally{busy=false;}};card.append(more);}
   const refresh=element('button','Refresh payment details');refresh.type='button';refresh.onclick=()=>load();card.append(refresh);
  }
  async function load(){if(busy||!card.isConnected)return;busy=true;try{state=await get();render();}catch(e){notice(e.message);}finally{busy=false;}}
  card.append(element('h3','Agent Deposits & Withdrawal Address'));await load();
  clearInterval(timer);timer=setInterval(()=>{if(!card.isConnected){clearInterval(timer);return;}if(!document.hidden)void load();},30000);
 }
 function scan(){scheduled=false;if(stopped)return;const page=document.querySelector('.payment-page');if(!page){current=null;return;}if(current?.isConnected)return;void mount(page);}
 const observer=new MutationObserver(()=>{if(!scheduled&&!stopped){scheduled=true;queueMicrotask(scan);}});observer.observe(document.body,{childList:true,subtree:true});
 window.addEventListener('pagehide',event=>{if(event.persisted)return;stopped=true;observer.disconnect();clearInterval(timer);},{once:true});scan();
}
