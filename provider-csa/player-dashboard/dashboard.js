// Keep the native React account, payment screens and the provider catalogue mounted.
(() => {
  'use strict';
  const html = document.documentElement;
  if (location.pathname !== '/' || html.dataset.swDashboard) return;
  html.dataset.swDashboard = 'home-v2';
  const style = document.createElement('style');
  style.textContent = '__CSS__';
  document.head.append(style);
  const one = (selector, parent = document) => parent.querySelector(selector);
  const all = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  const byText = (selector, text) => all(selector).find(b => b.textContent.trim().toLowerCase().replace(/^777/, "") === text);
  const nav = name => byText('.bottom-nav button', name);
  const channel = 'https://t.me/SuperwinnNetOfficial';
  const bot = 'https://t.me/SuperwinSupport_bot';
  const icons = {
    casino: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM8 8h.2M16 8h.2M8 16h.2M16 16h.2M12 12h.2',
    live: 'M12 2 3 12l9 10 9-10ZM9 12h6m-3-3v6',
    sports: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7l5 4-2 5H9l-2-5zM12 7V2M7 11 3 9m6 7-3 4m9-4 3 4m-1-9 4-2',
    broadcast: 'M2 5h20v14H2zM10 9l5 3-5 3zM8 22h8',
    pad: 'M7 6h10q3 0 4 5l1 6q0 4-4 1l-3-3H9l-3 3q-4 3-4-1l1-6q1-5 4-5ZM6 11h4m-2-2v4m7-1h.2m2-2h.2',
    keno: 'M15 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0Zm-6-2-2 2 2 2m7-2a6 6 0 1 1-6 7m5-3 2 2-2 2',
    poker: 'M12 2C9 6 3 9 3 14a5 5 0 0 0 8 3l-2 5h6l-2-5a5 5 0 0 0 8-3c0-5-6-8-9-12Z',
    wallet: 'M20 8V5H4a2 2 0 0 0-2 2v12h18v-4M2 8h18v3h-6v4h8v-4h-2',
    trophy: 'M7 3h10v6a5 5 0 0 1-10 0ZM7 5H2q0 7 6 7m9-7h5q0 7-6 7m-4 2v6m-5 1h10',
    gift: 'M3 12h18v9H3zM2 8h20v4H2zM12 8v13M12 8C1 8 6-4 12 8c11 0 6-12 0 0Z',
    news: 'M3 10h4l12-6v16L7 14H3zM7 14l2 6m12-10v4',
    plane: 'M2 11 22 3l-4 18-7-6 6-7-9 6zM8 14l1 5 2-4',
    history: 'M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5m4-1v5l4 2',
    moon: 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z'
  };
  const svg = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
  const button = (action, label, icon) => `<button type="button" data-sw-action="${action}">${icon ? svg(icon) : ''}<span>${label}</span></button>`;
  const external = (url, label) => `<a target="_blank" rel="noopener noreferrer" href="${url}">${label}</a>`;
  // Only constant templates go here. Provider and account content stays in native nodes.
  function block(tag, className, markup) {
    const el = document.createElement(tag);
    el.className = className;
    el.innerHTML = markup;
    return el;
  }
  const categories = [
    ['casino','Casino','casino'], ['live','Live Casino','live'], ['sports','Sports','sports'],
    ['live-sports','Live Sport','broadcast'], ['esport','Esport','pad'],
    ['keno','Keno Express','keno'], ['poker','Poker','poker']
  ];
  const shortcuts = [
    ['deposit','Deposit','wallet'], ['virtual','Virtual Sport','sports'], ['live','Live Casino','live'],
    ['tv','TV Games','broadcast'], ['sports','Sports','sports'], ['tournaments','Tournaments','trophy'],
    ['bonuses','Bonuses','gift']
  ];
  // Clipboard access only follows a deliberate tap. Server verification remains authoritative.
  const smsField='.nextwin-sms-deposit textarea[name=sms]';
  const receiptPattern=/https:\/\/(?:transactioninfo|apps)\.ethiotelecom\.et\/receipt\/[a-z0-9]{6,40}\b|\b(?:transaction\s*(?:number|no\.?|id)|reference(?:\s*(?:number|no\.?|id))?|ref\b\.?|receipt\s*(?:number|no\.?))\s*(?:is\s+)?[:#-]?\s*[a-z0-9]{6,40}\b/i;
  function validReceipt(value){
    return value.length<=4000 && receiptPattern.test(value) &&
      !/https?:\/\/(?!transactioninfo\.ethiotelecom\.et\/receipt\/|apps\.ethiotelecom\.et\/receipt\/)/i.test(value);
  }
  function invalidReceipt(field){
    field.focus();
    field.setCustomValidity('Paste a Telebirr confirmation SMS or official receipt link.');
    field.reportValidity();
    if(validReceipt(field.value))field.setCustomValidity("");
  }
  window.addEventListener('paste',event=>{
    const field=event.target.closest?.(smsField);
    if(!field||!event.clipboardData)return;
    const value=event.clipboardData.getData('text/plain');
    if(!validReceipt(value)){event.preventDefault();invalidReceipt(field);}
  },true);
  window.addEventListener('input',e=>{
    if(e.target.matches?.(smsField))e.target.setCustomValidity('');
  },true);
  window.addEventListener('click',async event=>{
    const btn=event.target.closest?.('.nextwin-sms-deposit button.sms-paste');
    if(!btn || btn.disabled)return;
    event.preventDefault();event.stopImmediatePropagation();
    const field=one(smsField);
    if(!field)return;
    const before=field.value;
    let text;
    try{text=(await navigator.clipboard.readText()).trim();}
    catch{field.focus();field.setCustomValidity('Touch and hold the field, then choose Paste.');field.reportValidity();if(validReceipt(field.value))field.setCustomValidity('');return;}
    if(!field.isConnected || field.disabled || field.value!==before)return;
    if(!validReceipt(text)){invalidReceipt(field);return;}
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,text);
    field.dispatchEvent(new Event('input',{bubbles:true}));
  },true);
  window.addEventListener('submit',event=>{
    const field=event.target.querySelector(smsField);
    if(field&&!validReceipt(field.value)){
      event.preventDefault();event.stopImmediatePropagation();invalidReceipt(field);
    }
  },true);
  const hero = `<b>Superwin</b><strong>One tap.<br>Instant access.</strong><span>${svg('plane')} Join us on Telegram</span>`;
  function headerTools(header) {
    const tools = block('nav','sw-desktop',button('theme','Theme','moon') + shortcuts.map(item => button(...item)).join('') + button('more','•••'));
    tools.setAttribute('aria-label','Main sections');
    header.querySelector('.site-brand').after(tools);
    const sub = block('nav','sw-quick',button('history','Game History','history')+button('results','Results','sports')+button('tournaments','Tournaments','trophy')+button('promotions','Promotions','news'));
    header.after(sub);
    header.before(block('div','sw-notice',button('promotions','Superwin promotions','news')));
    one('[data-sw-action="theme"]',tools).setAttribute('aria-pressed',String(html.classList.contains('sw-light')));
  }

  // Representative covers come from the existing Superwin ETB provider catalogue.
  const covers={
    "live": "https://cdn.imagesai.org/i/ca/84/ca8488eb40bb5d76ed0368d3a82619c024c28deb.png",
    "virtual": "https://cdn.imagesai.org/i/f1/72/f1725dcbcfd9500b961afb7a680955af8478d3a2.png",
    "slots": "https://cdn.imagesai.org/i/74/32/7432877c7c919bb7f24054f420fb8837c94d819c.png",
    "table": "https://cdn.imagesai.org/i/70/86/708648a47f819bce16c84f1e194899b19953f094.jpg",
    "instant": "https://cdn.imagesai.org/i/4d/2f/4d2f2c1a3210e8cca61889f8ef45783b103a21a5.png",
    "keno": "https://cdn.imagesai.org/i/0e/ce/0ecec5fef05e197812bce6e3c19fd680e9698d4b.jpg",
    "fishing": "https://cdn.imagesai.org/i/0d/2f/0d2f38ecb67687f9be8939c07eff21f35dcce5ff.png",
    "bingo": "https://cdn.imagesai.org/i/34/fe/34febcbfc4c1e5b3709ece717f53bd014f31563b.jpg"
};
  function artwork(root) {
    const rail=one('.csa-category-rail',root);
    if(!rail || rail.firstElementChild?.dataset.swArt || !rail.children.length)return;
    rail.firstElementChild.dataset.swArt='1';
    for(const b of rail.children){
      const url=covers[b.dataset.csaCategory], icon=one('.csa-category-icon',b);
      if(!url || !icon || one('img',icon))continue;
      const img=new Image();
      img.alt='';img.loading='lazy';img.decoding='async';img.fetchPriority='low';
      img.onerror=()=>img.remove();
      img.src=url;
      icon.prepend(img);
    }
  }
  function mountHome(root) {
    const rail = block('nav','sw-categories',categories.map(item=>button(...item)).join(''));
    rail.setAttribute('aria-label','Explore Superwin');
    const banner = block('section','sw-invite',external(channel,hero));
    root.prepend(rail,banner);
    const search=one('.csa-search-bar input',root);
    if(search) search.placeholder='Search';
    const panel = one('.csa-winners', root);
    if (panel) {
      // Some days only the recent settled feed is available. Show its actual ordering.
      const fallback = () => {
        const picker = one('.csa-winner-order',panel);
        if (!picker || panel.dataset.period !== 'month'
          || panel.getAttribute('aria-busy') !== 'false' || !one('.csa-winner-refresh:not([hidden])',panel)
          || one('.csa-winner-card',panel)) return;
        if(picker.value==='biggest'){
          picker.value='recent';
          picker.dispatchEvent(new Event('change',{bubbles:true}));
        }else{
          observer.disconnect();
          one('[data-period="day"]',panel)?.click();
        }
      };
      const observer = new MutationObserver(fallback);
      observer.observe(panel,{attributes:true,attributeFilter:['aria-busy']});
      for(const event of ['change','click'])panel.addEventListener(event,e=>{if(e.isTrusted)observer.disconnect();},true);
      fallback();
    }
  }

  function footer(section) {
    const links = block('div','sw-contacts',
      external(channel,svg('plane')+'<span>Channel<small>News & promos</small></span>')+
      external(bot,svg('plane')+'<span>Bot<small>Account support</small></span>'));
    const payments = block('section','sw-payments','<strong>Fast & secure payments</strong>'+
      ['deposit','withdraw'].map(key=>`<div>${button(key,key==='deposit'?'Deposit':'Withdraw','wallet')}${button(key+'-help','How to')}</div>`).join(''));
    one('.sw-support-cta',section).after(links,payments);
    one('.sw-footer-responsible',section).after(block('div','sw-info',button('responsible','Responsible gaming')+button('history','My daily activity')+button('promotions','Promotions')));
  }

  const dialog = block('dialog','sw-panel','');
  document.body.append(dialog);
  dialog.addEventListener('click', e=>{if(e.target===dialog) dialog.close();});
  function sheet(title, content) {
    dialog.innerHTML = `<section><header><h2 id="sw-title">${title}</h2><button type="button" data-sw-action="close" aria-label="Close">×</button></header>${content}</section>`;
    dialog.setAttribute('aria-labelledby','sw-title');
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
  }
  function promotions(){
    sheet('Promotions',`<div class="sw-promo-hero"><b>Superwin</b><h3>News & offers</h3>${external(channel,'Official channel')}</div>
      <div class="sw-promo-grid">${button('bonuses','My bonuses','gift')}${button('promocode','Promo codes','news')}${button('tournaments','Tournaments','trophy')}${button('new','New games','pad')}</div>`);
    const photo=one('.csa-daily-promotion-image:not([hidden])');
    if(photo && photo.naturalWidth) one('.sw-promo-hero',dialog).after(photo.cloneNode());
  }

  // Forward only explicit selections. Never synthesize a Play or a payment submission.
  function nativeSection(label) {
    const run=()=>byText('.drawer>button',label)?.click();
    if(one('.drawer')) run();
    else { one('.player-header [aria-label="Open menu"]')?.click(); requestAnimationFrame(run); }
  }
  function showResults(){
    const target=one('.csa-results-row');
    if(target) target.scrollIntoView({block:'start'});
  }
  function collection(key) {
    if(key==='live') { byText('.csa-home-nav button','live casino')?.click(); }
    else {
      nav('popular')?.click();
      const root=one('#zplay-live-catalog');
      if(!root) return;
      const input=one('input[type=search]',root);
      if(input?.value) one('.csa-search-clear',root)?.click();
      for(const sel of ['[data-csa-view="all"]','[data-csa-studio="all"]','[data-catalog-filter="all"]']){
        one(sel+':not([aria-pressed=true],[aria-selected=true])',root)?.click();
      }
      const select=one('select[aria-label="Game type"]',root);
      const category=['keno','virtual','crash','table'].includes(key)?key:'all';
      if(select && select.value!==category){
        select.value=category;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      }
      if(key==='tv') one('[data-csa-studio="tvbet"]',root)?.click();
      if(['new','poker','featured'].includes(key)) one(`[data-catalog-filter="${key}"]`,root)?.click();
    }
    if(key!=='casino') requestAnimationFrame(()=>requestAnimationFrame(showResults));
    else scrollTo(0,0);
  }
  let intent=0;
  function go(key){
    const ticket=++intent;
    if(key==='close'){dialog.close();return;}
    if(key==='promotions'){promotions();return;}
    if(key==='responsible') {
      sheet('Responsible gaming','<p>21+ only. Set a time and spending limit before you play. Take breaks and never chase a loss. Contact support if you want help limiting access to your account.</p>'+external(bot,'Chat with support'));return;
    }
    if(key.endsWith('-help')){
      const dep=key==='deposit-help';
      sheet(dep?'How to deposit':'How to withdraw',dep?
        '<p>Sign in and open Deposit. Choose Telebirr or your Agent. Follow the instructions shown for your account. For Telebirr, enter the exact amount and the original payment receipt.</p>'+button('deposit','Open Deposit'):
        '<p>Sign in, open Withdrawal and follow the instructions for your account. Check your amount and the recipient before confirming. Keep your withdrawal code private.</p>'+button('withdraw','Open Withdrawal'));return;
    }
    if(key==='esport'){
      sheet('Esport','<p>There is no esports feed connected. You can browse virtual sports and crash games.</p>'+button('virtual','Virtual Sport','sports')+button('crash','Crash Games','pad'));return;
    }
    if(dialog.open) dialog.close();
    if(key==='theme'){
      const light=html.classList.toggle('sw-light');
      one('.sw-desktop [data-sw-action=theme]').setAttribute('aria-pressed',String(light));
      try{localStorage.setItem('sw:light',light?'1':'0');}catch{}
    }else if(key==='more') one('.player-header [aria-label="Open menu"]')?.click();
    else if(key==='history'){
      const activity=one('.csa-activity-link')||one('.player-header .login-button');
      if(activity) activity.click(); else location.assign('/?view=history&period=day');
    }else if(key==='results'){
      const panel=one('.csa-winners');
      if(panel?.getClientRects().length) panel.scrollIntoView({block:'center'});
      else {nav('home')?.click(); requestAnimationFrame(()=>one('.csa-winners')?.scrollIntoView({block:'center'}));}
    }else if(key==='withdraw'){
      const wallet=one('.csa-home-wallet button:last-child');
      if(wallet)wallet.click(); else nativeSection('withdraw');
    }else if(['deposit','sports','popular','games','home'].includes(key))nav(key)?.click();
    else if(['casino','poker','new','live','keno','virtual','crash','table','featured','tv'].includes(key)){
      if(!one('.csa-home-nav')) nav('home')?.click();
      let attempts=0;
      const open=()=>{
        if(ticket!==intent || one('.modal-backdrop'))return;
        if(one('[data-csa-studio="tvbet"]') || ++attempts>80) collection(key);
        else setTimeout(open,50);
      };
      open();
    }else nativeSection(key==='live-sports'?'live':key);
  }
  document.addEventListener('click',e=>{
    const action=e.target.closest('[data-sw-action]');
    if(action && !action.closest('.sw-drawer-more')) go(action.dataset.swAction);
    if(e.isTrusted && e.target.closest('.csa-category-rail button,.csa-filter-tabs button,.csa-studio-rail button')) requestAnimationFrame(showResults);
    const btn=e.target.closest('.bottom-nav button,.drawer>button');
    if(btn && e.isTrusted){
      intent++;
      requestAnimationFrame(()=>scrollTo(0,0));
    }
  });
  // Wait for the menu's Back navigation to settle before changing the collection.
  window.addEventListener('click',e=>{
    const item=e.target.closest('.sw-drawer-more button,[data-sw-collection]');
    if(!item)return;
    e.stopImmediatePropagation();
    const key=item.dataset.swCollection||item.dataset.swAction;
    const close=one('.drawer [aria-label="Close menu"]');
    if(history.state?.swVideoNavigation?.overlay==='menu'){
      window.addEventListener('popstate',()=>requestAnimationFrame(()=>go(key)),{once:true});
      close?.click();
    }else {close?.click();requestAnimationFrame(()=>go(key));}
  },true);
  try{if(localStorage.getItem('sw:light')==='1')html.classList.add('sw-light');}catch{}
  let initial=!location.search&&!location.hash&&!history.state?.swVideoNavigation?.lobby &&
    performance.getEntriesByType('navigation')[0]?.type==='navigate';
  try{if(sessionStorage.getItem('superwin:lobby-return:v1'))initial=false;}catch{}
  let pending=false;
  function mount(){
    pending=false;
    const header=one('.player-header');
    if(!header?.querySelector('.site-brand'))return;
    if(!one('.sw-desktop',header))headerTools(header);
    const root=one('#zplay-live-catalog');
    if(root && !one('.sw-categories',root))mountHome(root);
    if(initial && root && nav('home')){
      initial=false;
      if(document.body.dataset.portalView==='games'&&!one('.modal-backdrop,.drawer')){
        const state=history.state?.swVideoNavigation;
        if(state)history.replaceState({...history.state,swVideoNavigation:{...state,view:'home'}},'');
        nav('home').click();
      }
    }
    if(root) artwork(root);
    const grid=one('[data-csa-grid]');
    if(grid && grid.firstElementChild?.matches('[data-catalog-game]') && !grid.firstElementChild.dataset.swChecked){
      grid.firstElementChild.dataset.swChecked='1';
      const first=one('[data-catalog-game="csa_58069"]',grid);
      if(first && !first.dataset.swFirst) first.dataset.swFirst='true';
    }
    const drawer=one('.drawer');
    if(drawer && !one('.sw-drawer-more',drawer)){
      const extra=block('div','sw-drawer-more',button('casino','Popular','casino')+button('esport','Esport','pad')+button('promotions','Promotions','news')+button('history','Game History','history'));
      drawer.append(extra);
      for(const b of all('.drawer>button',drawer)){
        const name=b.textContent.trim().toLowerCase();
        const collectionName={'tv games':'tv','virtual sport':'virtual','live casino':'live'}[name];
        if(collectionName) b.dataset.swCollection=collectionName;
        if(['livestream','promocode','superwin jetx','withdraw'].includes(name)) b.dataset.swLast='true';
      }
    }
    const form=one('.nextwin-sms-deposit form');
    if(form&&!form.dataset.swReady){
      form.dataset.swReady='1';
      const sms=one('textarea[name=sms]',form);
      if(sms){
        sms.rows=3;sms.placeholder='Telebirr SMS or receipt link';
        sms.spellcheck=false;
        const label=sms.closest('label');
        if(label?.firstChild?.nodeType===3) label.firstChild.textContent='SMS or receipt link';
      }
      const amount=one('[name=amount]',form);
      if(amount)amount.placeholder='100 – 1,000,000';
    }
    const payment=one('.payment-page:has(> .payment-choice)');
    if(payment){
      if(!one('.sw-payment-title',payment))
      one('h1',payment)?.after(block('div','sw-payment-title','<strong>Choose a payment method</strong>'));
      for(const choice of all('button.payment-choice:not(:has(.sw-choice-icon))',payment))choice.prepend(block('span','sw-choice-icon',svg('wallet')));
    }
    const support=one('.sw-support-footer');
    if(support && !one('.sw-contacts',support))footer(support);
    const service=one('.sw-service-section');
    if(service&&!one('.sw-related',service)){
      const title=one('h1',service)?.textContent;
      const related=title==='TV Games'||title==='Livestream'?[['tv','TVBET'],['live','Live Casino']]:
        ['Bonuses','Promocode'].includes(title)?[['promotions','Promotions']]:[['virtual','Virtual Sport'],['results','Top Winners']];
      service.append(block('div','sw-related',related.map(item=>button(...item)).join('')));
    }
  }
  new MutationObserver(records=>{
    if(!pending && records.some(r=>{
      if(!r.addedNodes.length || r.target.closest?.('.csa-winners,.csa-hero,.restored-game-card,.csa-studio-rail,.csa-filter-tabs')) return false;
      if(r.target.matches?.('[data-csa-grid]') && r.target.firstElementChild?.dataset.swChecked)return false;
      return Array.prototype.some.call(r.addedNodes,n=>n.nodeType===1);
    })){
      pending=true; requestAnimationFrame(mount);
    }
  }).observe(document.body,{subtree:true,childList:true});
  mount();
})();
