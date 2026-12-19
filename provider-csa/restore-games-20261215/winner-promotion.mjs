export function board(dialog, initialPeriod='month'){
 const el=(tag,cls,text)=>{
  const n=document.createElement(tag);n.className=cls;
  if(text!=null)n.textContent=text;
  return n;
 };
 const box=el('div','sw-board');
 const running=el('div','sw-running'),windowBox=el('div',''),strip=el('div','sw-strip'),pause=el('button','','Ⅱ');
 pause.type='button';pause.setAttribute('aria-label','Pause results');
 pause.setAttribute('aria-pressed','false');
 pause.addEventListener('click',()=>{
  const paused=running.classList.toggle('sw-hold');
  pause.textContent=paused?'▶':'Ⅱ';pause.setAttribute('aria-label',paused?'Resume results':'Pause results');
  pause.setAttribute('aria-pressed',String(paused));
 });
 windowBox.append(strip);running.append(windowBox,pause);
 const options=el('div','sw-periods'),card=el('div','sw-scorebox'),rows=el('div','sw-scroll');
 const heading=el('h4','','Top Winners'),status=el('p','sw-clock'),notes=el('p','sw-explain','Payouts include returned stakes. Tap a row for the game and time.');
 const tools=el('div','sw-winner-tools'),sort=el('select',''),retry=el('button','','Refresh');
 sort.setAttribute('aria-label','Order winners');
 for(const [value,label] of [['biggest','Largest'],['recent','Most recent']]){
  const option=el('option','',label);option.value=value;sort.append(option);
 }
 retry.type='button';retry.hidden=true;tools.append(sort,retry);
 rows.tabIndex=0;rows.setAttribute('role','region');rows.setAttribute('aria-label','Superwin leaderboard');
 status.setAttribute('role','status');options.setAttribute('role','group');options.setAttribute('aria-label','Leaderboard period');
 card.append(heading,rows);
 box.append(running,options,tools,card,status,notes);
 dialog.querySelector('.sw-offer').after(box);
 const clock=new Intl.DateTimeFormat('en-GB',{dateStyle:'short',timeStyle:'medium',timeZone:'Africa/Addis_Ababa'});
 let selected='',order='',request=0,pendingKey='',timer,shown='',signature='',failures=0,closed=false;
 const labels={month:'Monthly',day:'Daily',all:'All time'};
 const cache=new Map();
 let feed;
 const alive=()=>dialog.open&&box.isConnected&&!closed;
 const idle=()=>!rows.querySelector('[open]')&&!rows.matches(':active,:focus-within')&&!document.hidden;
 function render(list){
  const key=selected+':'+order;
  const stamp=key+JSON.stringify(list);
  if(signature===stamp)return;
  signature=stamp;
  if(shown!==key)rows.scrollTop=0;
  shown=key;
  const content=document.createDocumentFragment(),rolling=document.createDocumentFragment();
  for(const [i,w] of list.entries()){
   const row=el('details','sw-score'),summary=el('summary',''),price=feed.formatEtb(w.amount_minor);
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
 const later=delay=>{clearTimeout(timer);if(alive())timer=setTimeout(()=>{if(alive()&&!document.hidden)void load(selected,true);},delay);};
 async function load(period,background=false){
  if(!alive())return;
  const wantedOrder=period==='all'?'biggest':sort.value;
  const key=period+':'+wantedOrder;
  if(key===pendingKey)return;
  clearTimeout(timer);
  const current=++request;
  pendingKey=key;selected=period;order=wantedOrder;
  sort.querySelector('[value=recent]').disabled=period==='all';sort.value=order;
  const label=labels[period];
  for(const b of options.children)b.setAttribute('aria-pressed',String(b.dataset.range===period));
  heading.textContent=(order==='recent'?'Recent payouts':'Top Winners')+'  ·  '+label;
  const stored=cache.get(key);
  const old=stored?.bucket===feed?.periodBucket(period)?stored:null;
  if(!background){
   render(old?.list||[]);status.textContent=old?.msg||'Reading recorded payouts…';
  }
  const valid=w=>{
   const g=w?.game,name=g?.name||g?.title;
   return typeof name==='string'&&name.length>0&&name.length<=180&&/^\/games\/csa_[A-Za-z0-9_-]{1,64}$/.test(g.playPath)
     && (g.playPath==='/games/'+g.id||g.playPath==='/games/csa_'+(g.game_id||g.providerGameId));
  };
  rows.setAttribute('aria-busy','true');retry.hidden=true;
  try{
   feed??=await import('WINNER_FEED_PATH');
   if(!alive()||current!==request)return;
   const data=await feed.readWinners(period,wantedOrder);
   if(!alive()||current!==request)return;
   const list=data.winners.filter(valid);
   if(data.winners.length&&!list.length)throw Error('WINNERS_INVALID');
   const when=Date.parse(data.updated_at);
   const msg=list.length?(Number.isFinite(when)?'Updated '+clock.format(new Date(when))+' GMT+3':'Ethiopia time · GMT+3'):'No recorded payouts for this period.';
   cache.set(key,{list,msg,bucket:feed.periodBucket(period)});
   if(!background||idle())render(list);
   status.textContent=msg;failures=0;
   later(60000);
  }catch{
   if(!alive()||current!==request)return;
   status.textContent=rows.childElementCount?'Updates delayed. Showing earlier results.':'Waiting for confirmed payouts.';
   retry.hidden=false;
   later(Math.min(45000,3000*2**Math.min(failures++,4)));
  }finally{if(current===request){pendingKey='';rows.setAttribute('aria-busy','false');}}
 }
 for(const [period,label] of Object.entries(labels)){
  const item=el('button','',label.toUpperCase());item.type='button';item.dataset.range=period;
  item.addEventListener('click',()=>load(period));options.append(item);
 }
 sort.addEventListener('change',()=>void load(selected));
 retry.addEventListener('click',()=>void load(selected,true));
 const resume=()=>{if(alive()&&!document.hidden)void load(selected,true);};
 window.addEventListener('online',resume);
 document.addEventListener('visibilitychange',resume);
 rows.addEventListener('toggle',()=>{
  const latest=cache.get(selected+':'+order);
  if(idle()&&latest&&latest.bucket===feed?.periodBucket(selected))render(latest.list);
 },true);
 const clear=()=>{
  closed=true;request++;clearTimeout(timer);dialog.removeEventListener('close',onClose);
  window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);
 };
 const onClose=()=>{if(!dialog.open)clear();};
 dialog.addEventListener('close',onClose);load(initialPeriod);
 return clear;
}
