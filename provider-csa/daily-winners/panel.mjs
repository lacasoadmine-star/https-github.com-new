// Only the Winners host uses this stylesheet. Keep the surrounding Player
// layout, the existing catalogue validator and the existing details action.
export function createWinnersPanel({openDetails, publicGame}) {
  const element = document.createElement('section');
  element.className = 'csa-winners';
  element.setAttribute('aria-label', 'Top Winners');
  const root = element.attachShadow({mode:'open'});
  root.innerHTML = `<style>
    :host(.csa-winners) { display:block!important; width:100%; min-width:0; padding:0!important;
      background:transparent!important; color:white; font:12px/14px Roboto,Arial,sans-serif; }
    * { box-sizing:border-box }
    .panel { width:100%; background:#000c19; padding-bottom:16px; color:white; overflow:hidden }
    nav { display:flex; background:#0c1a2a }
    button { font:inherit; color:inherit; background:transparent; padding:0; border:0;
      cursor:pointer; touch-action:manipulation; -webkit-tap-highlight-color:transparent }
    button:focus-visible,.rail:focus-visible { outline:2px solid #42de75; outline-offset:-2px }
    button:active { opacity:.78 }
    [role=tab] { flex:1; height:42px; text-transform:uppercase; border-radius:12px 12px 0 0 }
    [aria-selected=true] { color:#33c55a; background:#000c19 }
    h4 { font:inherit; margin:8px 0 8px 19px; color:rgb(255 255 255 / 50%) }
    .rail { display:flex; gap:8px; padding:0 22px; overflow-x:auto; overflow-y:hidden;
      scroll-padding-inline:22px; scroll-snap-type:x mandatory; overscroll-behavior-x:contain;
      scrollbar-width:none; touch-action:pan-x pan-y pinch-zoom }
    .rail::-webkit-scrollbar { display:none }
    article { flex:0 0 min(262px, calc(100% + 12px)); min-width:0; scroll-snap-align:start; scroll-snap-stop:always }
    article button { display:flex; align-items:center; padding:8px; gap:8px; width:100%;
      text-align:left; border-radius:16px; background:#142538 }
    img { width:min(110px,44.72%); aspect-ratio:3/2; border-radius:12px; object-fit:cover; flex:none }
    .copy { display:flex; min-width:0; flex:auto; flex-direction:column; gap:4px }
    strong { font-size:16px; line-height:21px; font-weight:600; color:#33c55a; overflow-wrap:anywhere }
    time { color:rgb(255 255 255 / 50%); font-variant-numeric:tabular-nums }
    .note { margin:8px 19px 0; line-height:18px; color:#c8d2dc }
    .note:empty { display:none }
    .retry { margin-left:19px; min-height:42px; color:#33c55a }
    @media (prefers-reduced-motion:no-preference) {
      .new { animation:appear .24s ease-out }
      @keyframes appear { from {opacity:.45; transform:translateY(3px)} }
    }
    @media (min-width:900px) {
      .panel { width:332px; max-width:100%; margin-inline-start:auto; border-radius:12px;
        padding:0 12px 6px; background:rgb(0 12 25 / 88%) }
      nav { flex-direction:row-reverse; margin-inline:-12px; background:#1e3044 }
      [role=tab] { height:32px; color:rgb(255 255 255 / 55%) }
      [aria-selected=true] { color:#33c55a }
      h4 { margin:8px 0 0; padding-bottom:2px }
      .rail { display:block; padding:8px 0; max-height:290px; overflow:auto;
        scroll-snap-type:none; overscroll-behavior:contain }
      article { padding-bottom:7px; border-bottom:1px solid rgb(255 255 255 / 12%) }
      article+article { padding-top:7px }
      article button { background:none; padding:0; gap:12px; border-radius:4px }
      img { width:85px; border-radius:4px }
      .copy { gap:0 }
      strong { font-weight:500; line-height:24px }
    }
  </style><div class="panel">
    <nav role="tablist" aria-label="Winner period">
      <button type="button" role="tab" data-period="month">Monthly</button>
      <button type="button" role="tab" data-period="day">Daily</button>
    </nav>
    <h4>Top Winners</h4>
    <div role="list" aria-label="Ranked payouts" tabindex="0" class="rail"></div>
    <div role="status" class="note"></div>
    <button type="button" class="retry" hidden>Refresh</button>
  </div>`;
  const rail=root.querySelector('.rail'), note=root.querySelector('.note');
  const tabs=[...root.querySelectorAll('[role=tab]')], retry=root.querySelector('.retry');
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Addis_Ababa',day:'numeric',
    month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const bucket=(at,p)=>new Date(at+10800000).toISOString().slice(0,p==='day'?10:7);
  const visible=()=>!document.hidden && element.isConnected && inView;
  const desktop=matchMedia('(min-width:900px)');
  let inView=false,period,slot,timer,boundary,active,disposed=false,last=-Infinity;
  let holding=false,deferred,signature='';
  function cancel(){
    clearTimeout(timer);
    active?.abort();
    active=null;
  }
  function clear(){
    cancel();
    last=-Infinity;
    deferred=null;
    rail.replaceChildren();
    signature='';
    note.textContent='';
    retry.hidden=true;
  }
  function render(rows){
    if(holding){deferred=rows;return;}
    const key=JSON.stringify(rows);
    if(signature===key)return;
    const old=[...rail.children], cards=[];
    for(const row of rows){
      const id=JSON.stringify(row);
      const existing=old.findIndex(card=>card.dataset.result===id);
      if(existing>=0){cards.push(old.splice(existing,1)[0]);continue;}
      const card=document.createElement('article'),button=document.createElement('button');
      card.setAttribute('role','listitem');
      card.dataset.result=id;
      card.className='new';
      button.type='button';
      const image=document.createElement('img'), copy=document.createElement('span');
      image.alt=row.game.title;
      image.src=row.game.landscape||row.game.cover;
      image.loading='lazy';
      image.draggable=false;
      copy.className='copy';
      const amount=document.createElement('strong'), time=document.createElement('time');
      const value=BigInt(row.amount_minor), cents=value%100n;
      amount.textContent=(value/100n).toLocaleString('en-US').replaceAll(',',' ')+
        (cents?'.'+String(cents).padStart(2,'0'):'')+' ETB';
      time.dateTime=row.played_at;
      time.textContent=clock.format(Date.parse(row.played_at));
      copy.append(document.createTextNode(row.player),amount,time);
      button.append(image,copy);
      button.addEventListener('click',()=>{
        element.closest('dialog[open]')?.close();
        openDetails(row.game,button);
      });
      card.append(button);
      cards.push(card);
    }
    const x=rail.scrollLeft,y=rail.scrollTop;
    for(const card of old)card.remove();
    cards.forEach((card,i)=>{
      if(rail.children[i]!==card)rail.insertBefore(card,rail.children[i]||null);
    });
    rail.scrollTo(x,y);
    signature=key;
    note.textContent=rows.length?'':period==='day'?'No confirmed wins of 1 000 ETB or more today.':'No confirmed wins this month.';
  }
  function rollover(){
    clearTimeout(boundary);
    const now=Date.now();
    if(slot!==bucket(now,period)){
      clear();
      slot=bucket(now,period);
    }
    boundary=setTimeout(()=>{rollover();refresh();},86400000-(now+10800000)%86400000+1);
  }
  async function refresh(){
    if(disposed||!visible())return;
    if(bucket(Date.now(),period)!==slot)rollover();
    if(active)return;
    clearTimeout(timer);
    const request=active=new AbortController(), timeout=setTimeout(()=>request.abort(),7500);
    try{
      const response=await fetch('/api/csa/winners?period='+period,
        {credentials:'omit',cache:'no-store',signal:request.signal});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(active!==request)return;
      const at=Date.parse(data.updated_at),now=Date.now();
      if(data.currency!=='ETB'||data.period!==period||(data.order||'biggest')!=='biggest'||
        !Array.isArray(data.winners)||data.winners.length>10||!Number.isFinite(at)||
        at<last||at>now+5000||now-at>=90000||bucket(at,period)!==slot||slot!==bucket(now,period))throw Error();
      const rows=data.winners.map(row=>{
        const game=publicGame(row.game),played=Date.parse(row.played_at);
        if(!game||!/^\d{2}\*{4}\d{3}$/.test(row.player)||!Number.isSafeInteger(row.amount_minor)||
          row.amount_minor<=0||!Number.isFinite(played)||played>at||bucket(played,period)!==slot)throw Error();
        return {game,player:row.player,amount_minor:row.amount_minor,played_at:row.played_at};
      }).filter(r=>period!=='day'||r.amount_minor>=100000)
        .sort((a,b)=>b.amount_minor-a.amount_minor||Date.parse(b.played_at)-Date.parse(a.played_at));
      last=at;
      if(!retry.hidden)signature='';
      retry.hidden=true;
      render(rows);
    }catch{
      if(active!==request)return;
      if(Date.now()-last>=90000||bucket(Date.now(),period)!==slot){
        rail.replaceChildren();signature='';deferred=null;
      }
      note.textContent=rail.children.length?'Updates delayed.':'Winners temporarily unavailable.';
      retry.hidden=false;
    }finally{
      clearTimeout(timeout);
      if(active===request){
        active=null;
        if(visible())timer=setTimeout(refresh,!retry.hidden?4000:period==='day'?2000:30000);
      }
    }
  }
  function select(p){
    if(period===p)return;
    period=p;
    element.dataset.period=p;
    element.dataset.order='biggest';
    for(const tab of tabs){
      tab.setAttribute('aria-selected',String(tab.dataset.period===p));
      tab.tabIndex=tab.dataset.period===p?0:-1;
    }
    slot=null;rollover();void refresh();
  }
  for(const tab of tabs){
    tab.onclick=()=>select(tab.dataset.period);
    tab.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();
      const next=event.key==='Home'?tabs[+desktop.matches]:event.key==='End'?tabs[+!desktop.matches]:tabs.find(t=>t!==tab);
      select(next.dataset.period);next.focus();
    };
  }
  function release(){
    holding=false;
    if(deferred){const rows=deferred;deferred=null;render(rows);}
  }
  rail.addEventListener('pointerdown',()=>{holding=true;});
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,release);
  retry.onclick=refresh;
  function resume(){if(visible())void refresh();else cancel();}
  const observer=new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;resume();});
  observer.observe(element);
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('online',resume);
  window.addEventListener('pageshow',resume);
  select('day');
  return {element,refresh,dispose(){
    disposed=true;cancel();clearTimeout(boundary);observer.disconnect();
    for(const type of ['pointerup','pointercancel'])window.removeEventListener(type,release);
    document.removeEventListener('visibilitychange',resume);
    window.removeEventListener('online',resume);
    window.removeEventListener('pageshow',resume);
  }};
}
