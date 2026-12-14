// Presentation in the original catalogue host. Only the public winners feed
// is fetched here; personal wallet activity stays in its native signed-in view.
const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const button=(text,action)=>{const e=node('button','',text);e.type='button';e.addEventListener('click',action);return e;};
function activityLink(cls,text){
 const link=node('a',cls,text);link.href='/?view=history&period=day';
 link.addEventListener('click',event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;const login=document.querySelector('.player-header .login-button');if(login&&login.getClientRects().length){event.preventDefault();login.click();}});
 return link;
}
export function createLiveHeader(){
 const element=node('section','csa-daily-activity');element.setAttribute('aria-label','Daily activity');
 const label=node('span','csa-live-label','Live'),time=node('time','csa-live-clock');time.setAttribute('aria-live','off');
 const activity=activityLink('csa-activity-link','My daily activity');
 const format=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Addis_Ababa',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const tick=()=>{if(document.visibilityState==='hidden')return;const now=new Date();time.dateTime=now.toISOString();time.textContent=format.format(now)+' · GMT+3';};
 element.append(label,time,activity);tick();const timer=setInterval(tick,1000);document.addEventListener('visibilitychange',tick);
 return{element,dispose(){clearInterval(timer);document.removeEventListener('visibilitychange',tick);}};
}
export function createPromotions(){
 const element=node('section','csa-promotions');element.setAttribute('aria-label','Promotions');
 const links=node('div','csa-promotion-copy');
 links.append(node('h2','','Superwin updates'));
 const channel=node('a','','Official Telegram channel');
 channel.href='https://t.me/SuperwinnNetOfficial';
 channel.target='_blank';
 channel.rel='noopener noreferrer';
 links.append(channel);
 const photo=node('img','csa-daily-promotion-image');
 photo.alt='Superwin daily update';photo.width=72;photo.height=72;photo.loading='lazy';photo.decoding='async';
 photo.hidden=true;
 const day=offset=>new Date(Date.now()+3*3600000-offset*86400000).toISOString().slice(0,10);
 let fallback=false;
 photo.addEventListener('load',()=>{photo.hidden=false;});
 photo.addEventListener('error',()=>{
  if(!fallback){fallback=true;photo.src='/telegram/promotion/'+day(1)+'.jpg';}
 });
 photo.src='/telegram/promotion/'+day(0)+'.jpg';
 element.append(photo,links);
 return element;
}
export function createWinnersPanel({openDetails,publicGame}){
 const element=node('section','csa-winners');element.setAttribute('aria-label','Top Winners');
 const tabs=node('div','csa-winner-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Winner period');
 const rail=node('div','csa-winner-rail');rail.setAttribute('role','list');
 const heading=node('div','csa-winner-heading');heading.append(node('h2','csa-winner-label','Top Winners'),node('span','csa-winner-description','Settled ETB payouts'));
 const status=node('p','csa-winner-status');status.setAttribute('role','status');
 let period='month',order='biggest',disposed=false,controller=null,sequence=0,pendingPeriod=null;const cache=new Map();
 const retry=button('Refresh',()=>void load(true));retry.className='csa-winner-refresh';retry.hidden=true;
 function paint(rows=[]){
  element.dataset.period=period;element.dataset.order=order;for(const item of tabs.children){item.setAttribute('aria-selected',String(item.dataset.period===period));item.tabIndex=item.dataset.period===period?0:-1;}rail.replaceChildren();
  for(const row of rows){
   const article=node('article','csa-winner-entry');article.setAttribute('role','listitem');
   const card=button('',()=>openDetails(row.game,card));card.className='csa-winner-card';card.setAttribute('aria-label','Open '+row.game.title);
   const image=node('img');image.alt=row.game.title;image.src=row.game.landscape||row.game.cover;image.loading='lazy';image.decoding='async';image.width=130;image.height=90;
   const copy=node('span','csa-winner-copy');copy.append(node('span','csa-winner-player',row.player));
   const amount=BigInt(row.amount_minor),whole=(amount/100n).toLocaleString('en-US').replaceAll(',',' '),cents=amount%100n;
   copy.append(node('strong','csa-winner-amount',whole+(cents?'.'+String(cents).padStart(2,'0'):'')+' ETB'));
   const time=node('time','csa-winner-time',new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Addis_Ababa',dateStyle:'short',timeStyle:'medium'}).format(new Date(row.played_at)));time.dateTime=row.played_at;copy.append(time);
   card.append(image,copy);article.append(card);rail.append(article);
  }
 }
 const visible=()=>document.visibilityState!=='hidden'&&element.isConnected&&!element.closest('[hidden]');
 async function load(force=false){
  const key=period+':'+order;
  if(disposed||controller&&pendingPeriod===key)return;
  const current=++sequence,wanted=period,wantedOrder=order,stored=cache.get(key);controller?.abort();controller=null;pendingPeriod=null;paint(stored?.rows);
  if(!force&&stored&&Date.now()-stored.at<60000){element.setAttribute('aria-busy','false');status.textContent=stored.message;retry.hidden=true;return;}
  const active=new AbortController();controller=active;pendingPeriod=key;const timer=setTimeout(()=>active.abort(),7000);element.setAttribute('aria-busy','true');retry.hidden=true;status.textContent=stored?'Refreshing recorded payouts…':'Reading settled ETB payouts…';
  try{
   const response=await fetch('/api/csa/winners?period='+wanted+(wantedOrder==='recent'?'&order=recent':''),{credentials:'omit',cache:'no-store',signal:active.signal});if(!response.ok)throw Error('WINNERS_UNAVAILABLE');
   const data=await response.json();if(data?.currency!=='ETB'||data.period!==wanted||(wantedOrder==='recent'&&data.order!=='recent')||!Array.isArray(data.winners)||data.winners.length>10)throw Error('WINNERS_INVALID');
   const rows=data.winners.flatMap(row=>{const game=publicGame(row.game);return game&&/^\d{2}\*{4}\d{3}$/.test(row.player)&&Number.isSafeInteger(row.amount_minor)&&row.amount_minor>0&&Number.isFinite(Date.parse(row.played_at))?[{player:row.player,game,amount_minor:row.amount_minor,played_at:row.played_at}]:[];});
   if(disposed||current!==sequence)return;
   const at=Date.now(),message=rows.length?'Updated '+new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Addis_Ababa',timeStyle:'short'}).format(new Date(at))+' · GMT+3':'No settled ETB payouts recorded in this period yet.';
   cache.set(key,{at,rows,message});paint(rows);status.textContent=message;
  }catch{
   if(disposed||current!==sequence)return;status.textContent=stored?'Updates are delayed. Showing the last recorded payouts.':'Winner updates are temporarily unavailable.';retry.hidden=false;
  }finally{clearTimeout(timer);if(!disposed&&current===sequence){controller=null;pendingPeriod=null;element.setAttribute('aria-busy','false');}}
 }
 for(const[value,text]of[['month','MONTHLY'],['day','DAILY']]){const item=button(text,()=>{period=value;void load();});item.dataset.period=value;item.setAttribute('role','tab');tabs.append(item);}
 tabs.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();period=event.key==='Home'?'month':event.key==='End'?'day':period==='month'?'day':'month';void load();tabs.querySelector('[aria-selected=true]')?.focus();});
 const refresh=()=>{if(visible())void load();};
 const timer=setInterval(refresh,60000+Math.floor(Math.random()*15000));document.addEventListener('visibilitychange',refresh);
 const orderPicker=node('select','csa-winner-order');
 orderPicker.setAttribute('aria-label','Order winners');
 for(const [value,label] of [['biggest','Largest wins'],['recent','Recent wins']]){
  const option=node('option','',label);option.value=value;orderPicker.append(option);
 }
 orderPicker.addEventListener('change',()=>{order=orderPicker.value;void load();});
 heading.append(orderPicker);
 const footer=node('div','csa-winner-footer');footer.append(status,retry);
 element.append(tabs,heading,rail,footer);paint();queueMicrotask(refresh);
 return{element,refresh,dispose(){disposed=true;sequence++;controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);}};
}
