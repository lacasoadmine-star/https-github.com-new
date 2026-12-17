// Build from the existing edge module and its matching public presentation asset.
// Skip a changed catalogue at runtime and fail the build on an unknown edge revision.
function change(text, anchor, value) {
  if (text.split(anchor).length !== 2) throw Error('Unexpected source at '+anchor.slice(0,60));
  return text.replace(anchor, () => value);
}

function motion(rail, heading, refresh) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController(), signal = events.signal;
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'sw-motion';
  let timer, onScreen = false, paused = false, hover = false, held = false;
  const visible = () => onScreen && !document.hidden && rail.isConnected;
  function schedule() {
    clearTimeout(timer);
    control.hidden = reduce.matches || rail.children.length < 2;
    control.textContent = paused ? '▶' : 'Ⅱ';
    control.setAttribute('aria-label', paused ? 'Move payout cards' : 'Pause payout cards');
    if (!visible() || paused || held || hover || control.hidden || rail.matches(':focus-within')) return;
    timer = setTimeout(() => {
      if (!visible() || rail.children.length < 2) return;
      const end = rail.scrollWidth - rail.clientWidth;
      if (end < 2) return;
      const step = rail.children[1].offsetLeft - rail.children[0].offsetLeft;
      const reset = rail.scrollLeft >= end-2;
      rail.scrollTo({left:reset ? 0 : Math.min(end,rail.scrollLeft+step), behavior:reset?'instant':'smooth'});
      schedule();
    }, 3500);
  }
  control.addEventListener('click', () => { paused = !paused; schedule(); }, {signal});
  heading.append(control);
  const view = new IntersectionObserver(entries => {
    onScreen = entries[entries.length-1].isIntersecting;
    if (visible()) refresh();
    schedule();
  }, {rootMargin:'100px 0px'});
  queueMicrotask(() => {
    if (signal.aborted) return;
    view.observe(rail);
    // A newly mounted rail may have been detached during the first layout.
    requestAnimationFrame(() => {
      if (signal.aborted || onScreen || !rail.isConnected) return;
      const bounds = rail.getBoundingClientRect();
      if (bounds.height && bounds.bottom > -100 && bounds.top < innerHeight + 100) {
        onScreen = true;
        refresh();
        schedule();
      }
    });
  });
  rail.addEventListener('pointerdown', () => {held=true; schedule();}, {signal});
  for (const event of ['pointerup','pointercancel','blur']) window.addEventListener(event, () => {
    if (held) {held=false; schedule();}
  }, {signal});
  rail.addEventListener('pointerenter', e => {hover=e.pointerType==='mouse';schedule();}, {signal});
  rail.addEventListener('pointerleave', () => {hover=false;schedule();}, {signal});
  for(const event of ['focusin','focusout','wheel','scrollend']) rail.addEventListener(event,schedule,{signal,passive:true});
  reduce.addEventListener('change',schedule,{signal});
  document.addEventListener('visibilitychange',schedule,{signal});
  return {visible,schedule,dispose(){events.abort();view.disconnect();clearTimeout(timer);}};
}

function tune(live) {
  let s = live.replaceAll('export function ', 'function ');
  const edits = [
    ["photo.loading='lazy'", "photo.loading='eager';photo.fetchPriority='low'"],
    ["element.append(photo,links);","const preview=channel.cloneNode(false);preview.setAttribute('aria-label','Open Superwin promotions');preview.hidden=true;preview.append(photo);element.append(preview,links);"],
    ["photo.hidden=false;", "preview.hidden=false;photo.hidden=false;photo.animate && !matchMedia('(prefers-reduced-motion:reduce)').matches && photo.animate([{opacity:0},{opacity:1}],{duration:250});"],
    ["let period='month',order='biggest'", "let period='day',order='recent'"],
    ["function paint(rows=[]){", `let lastRows, lastKey;
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Addis_Ababa',dateStyle:'short',timeStyle:'medium'});
 const mover=motion(rail,heading,refresh);
 function paint(rows=[]){
  const key=period+order;
  if(lastKey===key && (lastRows===rows || JSON.stringify(rows)===JSON.stringify(lastRows)))return;
  if(lastKey!==key)rail.scrollLeft=0;
  lastKey=key;lastRows=rows;
  const title=order==='recent'?'Recent payouts':'Top payouts';
  heading.querySelector('h2').textContent=title;
  element.setAttribute('aria-label',title);
  const cards=document.createDocumentFragment();`],
    [";}rail.replaceChildren();",";}"],
    ["new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Addis_Ababa',dateStyle:'short',timeStyle:'medium'}).format", "clock.format"],
    ['rail.append(article);\n  }', 'cards.append(article);\n  }\n  rail.replaceChildren(cards); mover.schedule();'],
    ["const refresh=()=>{if(visible())void load();};", "function refresh(){if(visible()&&mover.visible()&&!rail.matches(':focus-within'))void load();}"],
    ["const at=Date.now(),message=", "const at=Date.now(),recorded=Date.parse(data.updated_at),message="],
    ["'Updated '+new Intl", "(Number.isFinite(recorded)?'Updated ':'Checked ')+new Intl"],
    ['format(new Date(at))', 'format(new Date(Number.isFinite(recorded)?recorded:at))'],
    ['heading.append(orderPicker);', "orderPicker.value=order;heading.insertBefore(orderPicker,heading.lastChild);"],
    ["'Largest wins'", "'Largest'"], ["'Recent wins'", "'Most recent'"],
    ["'Settled ETB payouts'", "'ETB payouts include any returned stake'"],
    ['disposed=true;sequence++', 'disposed=true;mover.dispose();sequence++'],
    ["stored=cache.get(key);", "stored=cache.get(key),today=new Date(Date.now()+10800000).toISOString().slice(0,period==='day'?10:7);if(stored&&stored.bucket!==today){cache.delete(key);return load(force);}"],
    ["cache.set(key,{at,rows,message})", "cache.set(key,{at,rows,message,bucket:today})"]
  ];
  for (const [anchor,next] of edits) s=change(s,anchor,next);
  return 'const {createLiveHeader,createPromotions,liveWinnersPanel}=(()=>{\n'+motion.toString()+'\n'+s+
    '\nreturn {createLiveHeader,createPromotions,liveWinnersPanel:createWinnersPanel};})();';
}

const catalogueImport="import {createLiveHeader,createPromotions,createWinnersPanel as liveWinnersPanel} from '/csa-assets-r3/dashboard-live.mjs?v=direct-play-20261214-r1';";
const css=`<style id="sw-motion">
#zplay-live-catalog.csa-r3 .csa-winner-heading{display:flex;align-items:center;gap:6px;padding:6px 12px;flex-wrap:wrap}
#zplay-live-catalog.csa-r3 .csa-winner-heading .csa-winner-label{font-size:15px!important;margin-right:auto!important}
#zplay-live-catalog.csa-r3 .csa-winner-order{min-height:42px;max-width:100%;font-size:13px}
#zplay-live-catalog.csa-r3 .sw-motion{width:44px;min-height:44px;background:#14283a;color:#aef9d1;border:0;border-radius:10px;font-weight:bold}
#zplay-live-catalog.csa-r3 .csa-winner-description{order:4;width:100%;font-size:12px}
#zplay-live-catalog.csa-r3 .csa-winner-rail{scroll-padding-inline:12px;padding:0 12px;min-height:88px}
#zplay-live-catalog.csa-r3 .csa-winner-card{min-height:88px;padding:7px;gap:9px;border-radius:12px}
#zplay-live-catalog.csa-r3 .csa-winner-card img{height:68px;max-width:100px;border-radius:8px}
#zplay-live-catalog.csa-r3 .csa-winner-copy{gap:2px}
#zplay-live-catalog.csa-r3 .csa-winner-entry .csa-winner-time{font-size:12px!important;font-variant-numeric:tabular-nums}
#zplay-live-catalog.csa-r3 .csa-winner-footer{padding:5px 12px}
#zplay-live-catalog.csa-r3 .csa-winner-status{font-size:12px}
#zplay-live-catalog.csa-r3 .csa-promotions{margin:10px 12px}
#zplay-live-catalog.csa-r3 :is(.csa-winner-card,.csa-feature-card,.csa-promotions a){touch-action:manipulation}
@media(prefers-reduced-motion:no-preference){
#zplay-live-catalog.csa-r3 .csa-hero-slide:not([hidden]){animation:sw-in .28s ease-out}
@keyframes sw-in{from{opacity:.68;transform:translateX(8px)}to{opacity:1;transform:none}}
}
</style>`;
export function patch(edge,live){
  const inline=tune(live);
  const mobileCss=css.slice(css.indexOf('>')+1,css.indexOf('</style>')).replaceAll('\n',' ');
  edge=change(edge,"const script=document.createElement('script');", "if(!document.getElementById('sw-motion')){const style=document.createElement('style');style.id='sw-motion';style.textContent="+JSON.stringify(mobileCss)+";document.head.append(style); }\n  const script=document.createElement('script');");
  let out=change(edge,'const src=await res.text(),next=lighter(src),headers=new Headers(res.headers);',
    `const src=await res.text(),base=lighter(src),headers=new Headers(res.headers);
 const marker=${JSON.stringify(catalogueImport)};
 const enabled=base!==src&&base.split(marker).length===2;
 const next=enabled?base.replace(marker,()=>${JSON.stringify(inline)}):base;`);
  out=change(out,"next===src?'native':'r1'","enabled?'motion-1':next===src?'native':'r1'");
  out=change(out,"u.search!=='?offset=0&filter=all'","!/^\\?offset=(0|48|96)&filter=all$/.test(u.search)");
  out=change(out,"data.offset===0","data.offset===Number(u.searchParams.get('offset'))");
  out=change(out,"const extra = [", "const extra = [\n      "+JSON.stringify(css)+",");
  return change(out,'<script defer src="/seo-title.js">','<link rel="modulepreload" href="/csa-assets-r3/dashboard-catalogue.mjs?v=direct-play-20261214-r1"><link rel="modulepreload" href="/csa-assets-r3/preferences.mjs?v=direct-play-20261214-r1"><script defer src="/seo-title.js">');
}
