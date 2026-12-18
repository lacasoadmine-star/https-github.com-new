// Player shell only. Signed, public ranking data is supplied by the same
// endpoint used in Games. No second wallet, game engine or tournament payouts.
function changeOne(text,from,to){
 if(text.split(from).length!==2)throw Error('Unexpected dashboard: '+from.slice(0,44));
 return text.replace(from,()=>to);
}
const promoCss=`
dialog.sw-panel:has(.sw-board){font-family:Roboto,Arial,sans-serif;background:#020f1c;width:min(100vw,640px);max-width:100vw;max-height:96dvh;border:0;border-radius:18px;color:#f2f6fb;color-scheme:dark;scrollbar-width:thin}
dialog.sw-panel:has(.sw-board)>section{padding:0 12px calc(18px + env(safe-area-inset-bottom))}
dialog.sw-panel:has(.sw-board)>section>header{position:sticky;inset:0 0 auto;z-index:3;margin:0 -12px 12px;padding:6px 12px;background:#0e1b2a;border-bottom:1px solid #1d3044}
dialog.sw-panel:has(.sw-board)>section>header button{display:grid;place-items:center;padding:0;line-height:1;flex:none;font:normal 26px/1 Arial,sans-serif}
dialog.sw-panel:has(.sw-board) h2{font-size:18px;font-weight:700}
dialog.sw-panel:has(.sw-board) h3{font-size:24px}
dialog.sw-panel:has(.sw-board) .sw-promo-hero{padding:18px;background-color:#102c41}
.sw-panel .sw-board {font:500 12px/1.4 Roboto,Arial,sans-serif;letter-spacing:0;padding:0 0 12px;color:#eaf2fb}
.sw-panel .sw-board *{box-sizing:border-box}
.sw-panel .sw-board .sw-running{display:flex;align-items:center;overflow:hidden;background:#091a29;margin:10px -12px 14px;height:40px;border-block:1px solid #1c3042}
.sw-panel .sw-board .sw-running>div{flex:1;min-width:0;overflow:hidden}
.sw-panel .sw-board .sw-strip{display:flex;width:max-content;animation:swSweep var(--seconds,55s) linear infinite}
.sw-panel .sw-board .sw-strip span{display:inline-flex;align-items:center;gap:9px;white-space:nowrap;padding:0 14px;border-right:1px solid #28445b}
.sw-panel .sw-board .sw-strip b{color:#38d475}
.sw-panel .sw-board .sw-running button{display:grid;place-content:center;min-width:42px;height:40px;font-size:14px;color:#e9f8f7;background:#17293d;border-radius:0}
.sw-panel .sw-board .sw-hold .sw-strip,.sw-panel .sw-board .sw-running:active .sw-strip{animation-play-state:paused}
@keyframes swSweep{to{transform:translateX(-50%)}}
.sw-panel .sw-board .sw-periods{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;margin:0 0 10px;padding:3px;border-radius:12px;background:#112235}
.sw-panel .sw-board .sw-periods button{display:flex;justify-content:center;align-items:center;min-height:40px;padding:5px 0;background:none;border-radius:10px;font:600 11px/1.2 Roboto,Arial,sans-serif;color:#c4cfdd}
.sw-panel .sw-board .sw-periods button[aria-pressed=true]{color:#42dc7b;background:#021423}
.sw-panel .sw-scorebox{background:#0e1b2a;border:1px solid #273441;border-radius:17px;padding:0 0 8px;overflow:hidden}
.sw-panel .sw-scorebox h4{margin:0;padding:12px 17px 9px;font:700 13px/18px Roboto,Arial,sans-serif;color:#f2f6fc}
.sw-panel .sw-scroll{max-height:min(305px,55dvh);overflow-y:auto;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:#345268 transparent;-webkit-overflow-scrolling:touch}
.sw-panel .sw-scorebox .sw-score{margin:0;border:0;padding:0;background:transparent;border-radius:0}
.sw-panel .sw-scorebox summary{display:grid;grid-template-columns:26px minmax(56px,0.87fr) minmax(36px,1.4fr) minmax(83px,auto);padding:0 12px;align-items:center;column-gap:4px;min-height:41px;cursor:pointer;list-style:none;touch-action:manipulation;color:#eff5fa;font:500 11px/1.3 Roboto,Arial,sans-serif;font-variant-numeric:tabular-nums}
.sw-panel .sw-scorebox summary::-webkit-details-marker{display:none}
.sw-panel .sw-scorebox summary:active,.sw-panel .sw-scorebox [open] summary{background:#1a3249}
.sw-panel .sw-scorebox summary span:nth-child(3){overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:#c7d6e4;text-align:center}
.sw-panel .sw-scorebox summary span:last-child{text-align:right;overflow-wrap:anywhere}
.sw-panel .sw-scorebox summary span:first-child{text-align:center;font-weight:700}
.sw-panel .sw-scorebox .sw-medal{display:grid;place-items:center;width:23px;height:23px;border:1px solid currentColor;border-radius:50%;color:#ffd061}
.sw-panel .sw-scorebox .sw-score:nth-child(2) .sw-medal{color:#cbd9e4}
.sw-panel .sw-scorebox .sw-score:nth-child(3) .sw-medal{color:#e69e68}
.sw-panel .sw-scorebox .sw-more{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 12px 8px 14px;font-size:12px;overflow-wrap:anywhere;color:#cedeec;background:#142b3e}
.sw-panel .sw-scorebox .sw-more a{display:inline-flex;justify-content:center;align-items:center;min-height:40px;flex:none;color:#48dc82}
.sw-panel .sw-board .sw-explain,.sw-panel .sw-board .sw-clock{margin:8px 4px 0;font:400 12px/1.4 Roboto,Arial,sans-serif;color:#b6c5d3}
.sw-panel .sw-board .sw-clock{color:#80cda7;min-height:17px}
.sw-panel .sw-board .sw-explain{margin-bottom:6px}
.sw-panel .sw-board+.sw-offer summary,.sw-panel:has(.sw-board) .sw-offer summary{padding:12px 6px;font-size:15px;cursor:pointer;min-height:44px}
.sw-panel:has(.sw-board) .sw-promo-dec15 img{max-height:42dvh}
.sw-panel:has(.sw-board) .sw-promo-dec15 figcaption{color:#adbdce}
.sw-panel .sw-access{display:flex;gap:18px;align-items:center;justify-content:center;padding-top:8px}
.sw-panel .sw-access a{color:#5fe18f;display:flex;align-items:center;min-height:42px}
@media(max-width:349px){.sw-panel .sw-scorebox summary{padding-inline:6px;column-gap:3px;grid-template-columns:23px minmax(54px,1fr) minmax(33px,1.1fr) minmax(74px,auto)}}
@media(min-width:410px){.sw-panel .sw-scorebox summary{font-size:12px;padding-inline:16px}}
@media(prefers-reduced-motion:reduce){.sw-panel .sw-board .sw-strip{animation:none}.sw-panel .sw-board .sw-running button{display:none}.sw-panel .sw-board .sw-running>div{overflow-x:auto;scrollbar-width:none}}
`;
function board(dialog){
 const el=(tag,cls,text)=>{
  const n=document.createElement(tag);n.className=cls;
  if(text!=null)n.textContent=text;
  return n;
 };
 const box=el('div','sw-board');
 const running=el('div','sw-running'),windowBox=el('div',''),strip=el('div','sw-strip'),pause=el('button','','Ⅱ');
 pause.type='button';pause.setAttribute('aria-label','Pause results');
 pause.addEventListener('click',()=>{
  const paused=running.classList.toggle('sw-hold');
  pause.textContent=paused?'▶':'Ⅱ';pause.setAttribute('aria-label',paused?'Resume results':'Pause results');
 });
 windowBox.append(strip);running.append(windowBox,pause);
 const options=el('div','sw-periods'),card=el('div','sw-scorebox'),rows=el('div','sw-scroll');
 const heading=el('h4','','Top Winners'),status=el('p','sw-clock'),notes=el('p','sw-explain','Payouts include returned stakes. Tap a row for the game and time.');
 rows.tabIndex=0;rows.setAttribute('role','region');rows.setAttribute('aria-label','Superwin leaderboard');
 status.setAttribute('role','status');options.setAttribute('role','group');options.setAttribute('aria-label','Leaderboard period');
 card.append(heading,rows);
 box.append(running,options,card,status,notes);
 dialog.querySelector('.sw-offer').after(box);
 const money=n=>{
  const s=String(n).padStart(3,'0'),cents=s.slice(-2);
  return s.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,',')+(cents==='00'?'':'.'+cents)+' ETB';
 };
 const clock=new Intl.DateTimeFormat('en-GB',{dateStyle:'short',timeStyle:'medium',timeZone:'Africa/Addis_Ababa'});
 let selected='',controller,timer,shown='',signature='',failures=0,closed=false;
 const labels={month:'Monthly',day:'Daily',all:'All time'};
 const cache=new Map();
 const alive=()=>dialog.open&&box.isConnected&&!closed;
 const idle=()=>!rows.querySelector('[open]')&&!running.classList.contains('sw-hold')&&!rows.matches(':active,:focus-within')&&!running.matches(':active')&&!document.hidden;
 function render(list){
  const stamp=selected+JSON.stringify(list);
  if(signature===stamp)return;
  signature=stamp;
  if(shown!==selected)rows.scrollTop=0;
  shown=selected;
  const content=document.createDocumentFragment(),rolling=document.createDocumentFragment();
  for(const [i,w] of list.entries()){
   const row=el('details','sw-score'),summary=el('summary',''),price=money(w.amount_minor);
   const name=w.game.name||w.game.title,when=clock.format(new Date(w.played_at))+' GMT+3';
   summary.append(el('span',i<3?'sw-medal':'',i+1),el('span','',w.player),el('span','',name),el('span','',price));
   const more=el('div','sw-more'),label=el('div','',name),go=el('a','','View game');
   go.href=w.game.playPath;label.append(el('br',''),document.createTextNode(when));more.append(label,go);
   row.append(summary,more);content.append(row);
   const line=el('span','',name);line.append(el('b','',price));rolling.append(line);
  }
  if(!list.length)rolling.append(el('span','','Superwin  ·  Top Winners'));
  rows.replaceChildren(content);
  const twin=rolling.cloneNode(true);
  for(const part of twin.children)part.setAttribute('aria-hidden','true');
  strip.replaceChildren(rolling,twin);
  strip.style.setProperty('--seconds',Math.max(12,strip.scrollWidth/92)+'s');
 }
 const later=delay=>{clearTimeout(timer);if(alive())timer=setTimeout(()=>{if(!alive())return;if(idle())load(selected,true);else later(7000);},delay);};
 async function load(period,background=false){
  if(!alive()||(!background&&selected===period))return;
  clearTimeout(timer);controller?.abort();
  const current=controller=new AbortController();
  selected=period;const label=labels[period];
  for(const b of options.children)b.setAttribute('aria-pressed',String(b.dataset.range===period));
  heading.textContent='Top Winners  ·  '+label;
  const stored=cache.get(period),bucket=()=>new Date(Date.now()+10800000).toISOString().slice(0,period==='day'?10:7);
  const old=stored?.bucket===bucket()&&Date.now()-stored.at<90000?stored:null;
  if(!background){
   render(old?.list||[]);status.textContent=old?.msg||'';
   if(old&&Date.now()-old.at<30000){rows.setAttribute('aria-busy','false');later(60000);return;}
  }
  const valid=w=>{
   const g=w?.game,name=g?.name||g?.title;
   return typeof name==='string'&&name.length>0&&name.length<=160&&/^\d{2}\*{4}\d{3}$/.test(w.player)&&Number.isSafeInteger(w.amount_minor)&&w.amount_minor>0&&Number.isFinite(Date.parse(w.played_at))&&/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(g.playPath)&&g.playPath==='/games/csa_'+(g.game_id||g.providerGameId);
  };
  rows.setAttribute('aria-busy','true');
  try{
   const response=await fetch('/api/csa/winners?period='+period,{credentials:'omit',cache:'no-store',signal:current.signal});
   if(!response.ok)throw Error();
   const data=await response.json();
   if(!alive()||current!==controller)return;
   if(data.currency!=='ETB'||data.period!==period||(data.order||'biggest')!=='biggest'||!Array.isArray(data.winners)||data.winners.length>10||!data.winners.every(valid))throw Error();
   const list=data.winners.slice().sort((a,b)=>b.amount_minor-a.amount_minor);
   if(background&&!idle()){later(7000);return;}
   const when=Date.parse(data.updated_at);
   const msg=list.length?(Number.isFinite(when)?'Updated '+clock.format(new Date(when))+' GMT+3':'Ethiopia time · GMT+3'):'No recorded payouts for this period.';
   cache.set(period,{list,msg,at:Date.now(),bucket:bucket()});render(list);status.textContent=msg;failures=0;
   later(60000);
  }catch{
   if(!alive()||current!==controller)return;
   status.textContent=rows.childElementCount?'Updates delayed. Showing earlier results.':'Waiting for confirmed payouts.';
   later(Math.min(45000,3000*2**Math.min(failures++,4)));
  }finally{if(controller===current)rows.setAttribute('aria-busy','false')}
 }
 for(const [period,label] of Object.entries(labels)){
  const item=el('button','',label.toUpperCase());item.type='button';item.dataset.range=period;
  item.addEventListener('click',()=>load(period));options.append(item);
 }
 const clear=()=>{
  closed=true;controller?.abort();clearTimeout(timer);dialog.removeEventListener('close',onClose);
 };
 const onClose=()=>{if(!dialog.open)clear();};
 dialog.addEventListener('close',onClose);load('month');
 return clear;
}
const encode=text=>JSON.stringify(text).slice(1,-1);
export function promotions45(src){
 let code=src['worker.mjs'];
 code=changeOne(code,'const aliases=["Superwin Games"];','const aliases=["Superwinn.net","Superwinn","Superwinbet","Superwnin bet","Superwin Games"];');
 code=changeOne(code,'Browse Superwin Games, manage your ETB wallet and find support. 21+ only.', 'Superwin on Superwinn.net. Browse games, see recorded ETB payouts and current promotions, and manage your wallet. 21+ only.');

 code=changeOne(code,'  document.head.append(style);',encode('  style.textContent+='+JSON.stringify(promoCss)+';\n  document.head.append(style);'));
 code=changeOne(code,'  function sheet(title, content) {',encode('  let disposeBoard;\n  '+board.toString()+'\n  function sheet(title, content) {\n    disposeBoard?.();disposeBoard=null;'));
 code=changeOne(code,encode('<details><summary>5% daily cashback'),encode('<details class="sw-offer"><summary>5% daily cashback'));
 code=changeOne(code,"    one('.sw-promo-hero',dialog).after(figure);",encode(`    const section=one('section',dialog);
    section.append(figure);
    const links=block('nav','sw-access','<a href="/?view=games">All games</a>'+external(bot,'Support'));
    section.append(links);
    disposeBoard=board(dialog);`));
 code=changeOne(code,'  let pending=false;\\n  function mount(){',encode(`  let openPromotions=location.search==='?view=promotions'&&!location.hash;
  let pending=false;
  function mount(){`));
 code=changeOne(code,'    if(!one(\'.sw-desktop\',header))headerTools(header);',encode(`    if(!one('.sw-desktop',header))headerTools(header);
    if(openPromotions){
      openPromotions=false;
      if(!one('dialog[open],.modal-backdrop,.drawer')&&!document.body.hasAttribute('data-superwin-playing')){
       promotions();
       history.replaceState(history.state,'','/');
      }
    }`));
 code=changeOne(code,"    one('.sw-footer-responsible',section).after(block('div','sw-info',button('responsible','Responsible gaming')+button('history','My daily activity')+button('promotions','Promotions')));",encode(`    const info=block('div','sw-info',button('responsible','Responsible gaming')+button('history','My daily activity')+'<a href="/?view=promotions">Promotions</a><a href="/?view=games">Games</a>');
    one('a',info).addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();go('promotions')});
    one('.sw-footer-responsible',section).after(info);`));
 return {...src,'worker.mjs':code};
}
