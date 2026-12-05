// Public catalogue presentation only. Account, wallet and gameplay stay with the existing Player.
import {readLikedGames,preparePlayLink} from '/csa-assets-r3/preferences.mjs?v=one-play-20261204-r2';
const PAGE_SIZE=48,CACHE_KEY='zplay:csa:public-pages:fast-v2',CACHE_VERSION=2,CACHE_TTL=86400000,CACHE_MAX=6,CACHE_BYTES=480000;
const names={baccarat:'Baccarat',roulette:'Roulette',blackjack:'BlackJack',poker:'Poker',card:'Card Games',turbo:'Turbo Games',christmas:'Christmas',live:'Live Casino',crash:'Crash Games',slots:'Slots',table:'Table Games',instant:'Instant Games',fishing:'Fishing',bingo:'Bingo',keno:'Keno',virtual:'Virtual Sport'};
const order=['live','crash','slots','table','instant','keno','virtual','fishing','bingo'];
const paths={all:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',slots:'M4 6h16v14H4zM7 3h10M8 10l2 2-2 4M14 10l2 2-2 4',live:'M12 3l8 9-8 9-8-9zM12 8v8M8 12h8',crash:'M3 18l5-5 4 2 8-11M14 4h6v6',table:'M4 5h11v15H4zM9 2h11v15M8 10l3 3-3 3-2-3z',instant:'M13 2L5 14h6l-1 8 9-13h-7z',fishing:'M3 12c5-8 12-8 16 0-4 8-11 8-16 0zM19 12l3-5v10zM8 10h.01',bingo:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 8h4a2 2 0 0 1 0 4H9h4a2 2 0 0 1 0 4H9z',keno:'M5 3h14v18H5zM8 7h1M12 7h1M16 7h1M8 12h1M12 12h1M16 12h1M8 17h1M12 17h1M16 17h1',virtual:'M3 16l3-9h12l3 9M5 16h14M7 16v3M17 16v3M8 10h8',search:'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM17 17l5 5',filter:'M3 6h18M3 12h18M3 18h18M7 4v4M16 10v4M10 16v4'};
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function icon(name){const n=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const[k,v]of Object.entries({viewBox:'0 0 24 24','aria-hidden':'true',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round'}))n.setAttribute(k,v);const p=document.createElementNS(n.namespaceURI,'path');p.setAttribute('d',paths[name]||paths.all);n.append(p);return n;}
function button(cls,label,handler){const n=el('button',cls,label);n.type='button';if(handler)n.addEventListener('click',handler);return n;}
const labelFor=key=>names[key]||key;
const validId=value=>typeof value==='string'&&/^csa_[A-Za-z0-9_-]{1,64}$/.test(value);
function imageUrl(value){if(typeof value!=='string'||!value)return null;try{const u=new URL(value,location.origin);return u.protocol==='https:'||u.origin===location.origin?u.href:null;}catch{return null;}}
function publicGame(game){
 if(!game||!validId(game.id)||typeof game.title!=='string'||!game.title.trim()||game.title.length>180||game.accountPath!=='/games/'+game.id)return null;
 const cover=imageUrl(game.landscape||game.cover);if(!cover)return null;
 return {id:game.id,title:game.title.trim(),edition:String(game.edition||'').slice(0,100),studio:String(game.studio||'').slice(0,100),category:String(game.category||'slots').slice(0,50),accountPath:'/games/'+game.id,cover,landscape:cover,portrait:imageUrl(game.portrait)||cover,group:'all',status:'available',symbols:[],hue:145,new:game.new===true,featured:game.featured===true};
}
function records(rows,max=48){const ids=new Set();return (Array.isArray(rows)?rows:[]).slice(0,max).map(publicGame).filter(g=>g&&!ids.has(g.id)&&ids.add(g.id));}
function pageData(value){
 if(!value||!Number.isSafeInteger(value.total)||value.total<0||!Number.isSafeInteger(value.overallTotal)||value.overallTotal<value.total||!Number.isSafeInteger(value.offset)||value.offset<0||value.limit!==PAGE_SIZE||!Array.isArray(value.games)||value.games.length>PAGE_SIZE)throw Error('CATALOGUE_RESPONSE_INVALID');
 const games=records(value.games);if(games.length!==value.games.length)throw Error('CATALOGUE_RESPONSE_INVALID');
 return {games,total:value.total,overallTotal:value.overallTotal,offset:value.offset,limit:PAGE_SIZE,studios:(Array.isArray(value.studios)?value.studios:[]).slice(0,200).filter(s=>s&&typeof s.studio==='string'&&typeof s.name==='string'&&Number.isSafeInteger(s.games)&&s.games>=0).map(s=>({studio:s.studio.slice(0,100),name:s.name.slice(0,100),games:s.games})),categories:(Array.isArray(value.categories)?value.categories:[]).slice(0,30).filter(c=>c&&typeof c.id==='string'&&Number.isSafeInteger(c.count)&&c.count>=0).map(c=>({id:c.id.slice(0,50),count:c.count})),hero:records(value.hero,4),featured:records(value.featured,12),updated_at:typeof value.updated_at==='string'?value.updated_at.slice(0,50):''};
}
// Begin only the public first page while the unchanged original app signs in.
// This overlaps catalogue I/O with its startup; no account/cookie/balance is read.
let firstPageUsed=false;
try{localStorage.removeItem('zplay:csa:public-pages:fast-v1');}catch{}
const firstPageAt=Date.now(),firstPage=location.pathname==='/'?fetch('/api/csa/lobby?offset=0&filter=all',{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(20000)}).then(async response=>{if(!response.ok)throw Error('CATALOGUE_UNAVAILABLE');return pageData(await response.json());}):null;
firstPage?.catch(()=>{});
function readCache(){try{const raw=localStorage.getItem(CACHE_KEY);if(!raw||raw.length>CACHE_BYTES)return[];const stored=JSON.parse(raw);if(stored.version!==CACHE_VERSION||!Array.isArray(stored.entries))return[];return stored.entries.slice(0,CACHE_MAX).filter(x=>x&&typeof x.key==='string'&&x.key.length<9000&&Number.isFinite(x.at)&&Date.now()-x.at<CACHE_TTL).map(x=>({key:x.key,at:x.at,data:pageData(x.data)}));}catch{return[];}}
function writeCache(entries){try{let selected=entries.slice(0,CACHE_MAX),raw=JSON.stringify({version:CACHE_VERSION,entries:selected});while(raw.length>CACHE_BYTES&&selected.length){selected.pop();raw=JSON.stringify({version:CACHE_VERSION,entries:selected});}localStorage.setItem(CACHE_KEY,raw);}catch{}}
let chosenCollection=null,forwardingCollection=false,menuSelection=null;
const menuGames=new Map();
function rememberMenuGames(data){for(const game of [...data.games,...data.hero,...data.featured])if(game.studio==='smartsoft')menuGames.set(game.title.toLowerCase(),game.accountPath);}
firstPage?.then(rememberMenuGames).catch(()=>{});
function originalNavLabel(button){return(button.getAttribute('aria-label')||button.textContent).trim().toUpperCase();}
document.addEventListener('click',event=>{
 if(forwardingCollection)return;
 const menu=event.target.closest?.('.drawer>button');
 if(menu){
  const name=originalNavLabel(menu),category={'LIVE CASINO':'live','VIRTUAL SPORT':'virtual'}[name],jetx=/^(?:NEXTWIN|SUPERWIN|ZPLAY) JETX$/.test(name);
  if(category||jetx){
   const games=[...document.querySelectorAll('.bottom-nav button')].find(n=>/GAMES$/.test(originalNavLabel(n)));if(!games)return;
   event.preventDefault();event.stopImmediatePropagation();document.querySelector('.drawer [aria-label="Close menu"]')?.click();
   const path=jetx&&menuGames.get('jetx');if(path){location.assign(path);return;}
   chosenCollection='casino';menuSelection={category:category||'all',query:jetx?'JetX':''};document.body.dataset.csaCollection='casino';
   forwardingCollection=true;try{games.click();}finally{forwardingCollection=false;}window.dispatchEvent(new Event('csa-collection-select'));return;
  }
 }
 const button=event.target.closest?.('.bottom-nav button');if(!button)return;const name=originalNavLabel(button);menuSelection=null;
 if(/POPULAR$/.test(name)){
  const games=[...button.closest('.bottom-nav').querySelectorAll('button')].find(n=>/GAMES$/.test(originalNavLabel(n)));if(!games)return;
  chosenCollection='casino';document.body.dataset.csaCollection='casino';event.preventDefault();event.stopImmediatePropagation();forwardingCollection=true;try{games.click();}finally{forwardingCollection=false;}window.dispatchEvent(new Event('csa-collection-select'));
 }else{chosenCollection=/GAMES$/.test(name)?'fast':null;document.body.dataset.csaCollection=chosenCollection||'';window.dispatchEvent(new Event('csa-collection-select'));}
},true);
export function createWinnersPanel({openDetails}){
 const element=el('section','csa-winners');element.setAttribute('aria-label','Top Winners');
 const tabs=el('div','csa-winner-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Winner period');
 const rail=el('div','csa-winner-rail');rail.setAttribute('role','list');const label=el('p','csa-winner-label','Top Winners');
 let period='month',disposed=false,controller=null,sequence=0;const cache=new Map();
 function paint(rows=[]){
  element.dataset.period=period;for(const button of tabs.children){button.setAttribute('aria-selected',String(button.dataset.period===period));button.tabIndex=button.dataset.period===period?0:-1;}rail.replaceChildren();
  for(const row of rows){
   const article=el('article','csa-winner-entry');article.setAttribute('role','listitem');const card=button('csa-winner-card',undefined,()=>openDetails(row.game,card));card.setAttribute('aria-label','Open '+row.game.title);
   const image=el('img');image.alt=row.game.title;image.src=row.game.landscape||row.game.cover;image.loading='lazy';image.decoding='async';image.width=130;image.height=90;
   const copy=el('span','csa-winner-copy');copy.append(el('span','csa-winner-player',row.player));const minor=BigInt(row.amount_minor),whole=(minor/100n).toLocaleString('en-US').replaceAll(',',' '),cents=minor%100n;copy.append(el('strong','csa-winner-amount',whole+(cents?'.'+String(cents).padStart(2,'0'):'')+' ETB'));
   const time=el('time','csa-winner-time',new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Addis_Ababa',dateStyle:'short',timeStyle:'medium'}).format(new Date(row.played_at)));time.dateTime=row.played_at;copy.append(time);
   const arrow=el('span','csa-winner-arrow');arrow.setAttribute('aria-hidden','true');const arrowIcon=icon('all');arrowIcon.firstElementChild.setAttribute('d','M5 19L19 5M5 5h14v14');arrow.append(arrowIcon);card.append(image,copy,arrow);article.append(card);rail.append(article);
  }
 }
 async function load(){
  if(disposed)return;const current=++sequence,wanted=period,stored=cache.get(period);controller?.abort();controller=null;paint(stored?.rows);if(stored&&Date.now()-stored.at<60000){element.setAttribute('aria-busy','false');return;}const activeController=new AbortController();controller=activeController;const timer=setTimeout(()=>activeController.abort(),7000);element.setAttribute('aria-busy','true');
  try{
   const response=await fetch('/api/csa/winners?period='+wanted,{credentials:'omit',cache:'no-store',signal:activeController.signal});if(!response.ok)throw Error('WINNERS_UNAVAILABLE');const data=await response.json();if(data?.currency!=='ETB'||data.period!==wanted||!Array.isArray(data.winners)||data.winners.length>10)throw Error('WINNERS_INVALID');
   const rows=data.winners.flatMap(row=>{const game=publicGame(row.game);return game&&/^\d{2}\*{4}\d{3}$/.test(row.player)&&Number.isSafeInteger(row.amount_minor)&&row.amount_minor>0&&Number.isFinite(Date.parse(row.played_at))?[{player:row.player,game,amount_minor:row.amount_minor,played_at:row.played_at}]:[];});
   if(disposed||current!==sequence)return;cache.set(wanted,{at:Date.now(),rows});paint(rows);
  }catch{}finally{clearTimeout(timer);if(!disposed&&current===sequence)element.setAttribute('aria-busy','false');}
 }
 for(const[value,text]of[['month','MONTHLY'],['day','DAILY']]){const item=button('',text,()=>{period=value;void load();});item.dataset.period=value;item.setAttribute('role','tab');tabs.append(item);}
 tabs.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();period=event.key==='Home'?'month':event.key==='End'?'day':period==='month'?'day':'month';void load();tabs.querySelector('[aria-selected=true]').focus();});
 function refresh(){if(document.visibilityState==='visible')void load();}
 const refreshTimer=setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);
 element.append(tabs,label,rail);paint();queueMicrotask(()=>void load());
 return{element,dispose(){disposed=true;sequence++;controller?.abort();clearInterval(refreshTimer);document.removeEventListener('visibilitychange',refresh);}};
}
export function createDashboard({createCard,openDetails:originalDetails,getFavorites,source}){
 const root=el('section','restored-catalog csa-r3');root.id='zplay-live-catalog';root.dataset.catalogSource=source;root.dataset.catalogRelease='csa-dashboard-fast-v1';root.setAttribute('aria-label','All Games');
 let view='all',category=menuSelection?.category||'all',studio='all',query=menuSelection?.query||'',filter='all',heroIndex=0,disposed=false,loading=true,rows=[],total=0,overallTotal=0,nextOffset=0,displayedQuery='',metadataSignature='',heroGames=[],fastMode=document.body.dataset.portalView==='games'&&chosenCollection!=='casino',navMode=chosenCollection,appliedMenu=menuSelection,heroTimer=null,heroHeld=false,requestId=0,controller=null,timeout=null,searchTimer=null,reconnectTimer=null,reconnectAttempt=0,lastFavorites='',cache=readCache();
 const slow=globalThis.navigator?.connection?.saveData||/^(slow-2g|2g|3g)$/.test(globalThis.navigator?.connection?.effectiveType||'');
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){const img=e.target;if(img.dataset.csaSrc){img.src=img.dataset.csaSrc;delete img.dataset.csaSrc;}observer.unobserve(img);}},{rootMargin:slow?'120px':'320px'}):null;
 function prepareImage(img,src,eager=false){img.loading=eager?'eager':'lazy';img.decoding='async';img.width=500;img.height=350;if(eager)img.fetchPriority='high';if(!observer||eager)img.src=src;else{img.removeAttribute('src');img.dataset.csaSrc=src;observer.observe(img);}}
 function forgetImages(container){for(const img of container.querySelectorAll('img[data-csa-src]'))observer?.unobserve(img);}
 function clearGrid(){forgetImages(grid);grid.replaceChildren();}
 function art(game,eager=false){const n=el('img');n.alt='';prepareImage(n,game.landscape||game.cover,eager);return n;}
 function cardGame(game){return{...game,cover:fastMode||view==='mine'?game.landscape||game.cover:game.portrait||game.cover};}
 function openDetails(game,opener){originalDetails(cardGame(game),opener);}
 function originalNav(name){return[...document.querySelectorAll('.bottom-nav button')].find(n=>new RegExp(name+'$','i').test(originalNavLabel(n)));}
 function browseHome(type){
  if(type==='jetx'){const path=menuGames.get('jetx');if(path){location.assign(path);return;}}
  originalNav(type==='fast'?'GAMES':'POPULAR')?.click();view=type==='mine'?'mine':'all';category=type==='slots'?'slots':type==='live'?'live':'all';query=type==='jetx'?'JetX':'';studio='all';filter='all';search.value=query;clearSearch.hidden=!query;startQuery();
 }
 const homeNav=el('nav','csa-home-nav');homeNav.setAttribute('aria-label','Home shortcuts');for(const[type,label,glyph]of[['fast','GAMES','all'],['slots','Slots','slots'],['live','Live Casino','live'],['jetx','JetX','crash'],['mine','My Games','all']]){const item=button('',undefined,()=>browseHome(type));item.append(icon(glyph),el('span','',label));homeNav.append(item);}root.append(homeNav);
 const homeTelegram=el('a','csa-home-telegram','Nextwin Telegram bot');homeTelegram.hidden=true;root.append(homeTelegram);
 function updateHomeLink(){const link=[...document.querySelectorAll('footer a')].find(n=>{try{const u=new URL(n.href);return u.protocol==='https:'&&u.hostname==='t.me'&&u.pathname.length>1;}catch{return false;}});if(link){homeTelegram.href=link.href;homeTelegram.target='_blank';homeTelegram.rel='noopener noreferrer';homeTelegram.hidden=false;}}
 const tabs=el('div','csa-view-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Game collection');
 for(const[value,label]of[['all','ALL GAMES'],['mine','MY GAMES']]){const b=button('',label,()=>{view=value;startQuery();});b.dataset.csaView=value;b.setAttribute('role','tab');b.id='csa-tab-'+value;b.setAttribute('aria-controls','csa-collection');tabs.append(b);}root.append(tabs);
 const localGame=el('a','csa-local-game','Nextwin Local · From 1 ETB');localGame.href='/operations#local-game';root.append(localGame);
 const collection=el('div','csa-collection');collection.id='csa-collection';collection.setAttribute('role','tabpanel');root.append(collection);
 const discover=el('div','csa-discover');collection.append(discover);
 const hero=el('section','csa-hero csa-hero-placeholder');hero.setAttribute('aria-label','Discover games');const track=el('div','csa-hero-track');hero.append(track);
 const dots=el('div','csa-hero-dots');hero.append(dots);discover.append(hero);
 let swipeStart=null,swiped=false;hero.addEventListener('pointerdown',e=>{swiped=false;if(e.pointerType==='touch')swipeStart=e.clientX;});hero.addEventListener('pointerup',e=>{if(swipeStart!==null&&heroGames.length&&Math.abs(e.clientX-swipeStart)>40){heroIndex=(heroIndex+(e.clientX<swipeStart?1:-1)+heroGames.length)%heroGames.length;swiped=true;renderHero();}swipeStart=null;});hero.addEventListener('pointercancel',()=>{swipeStart=null;swiped=false;});hero.addEventListener('click',e=>{if(swiped){swiped=false;e.preventDefault();e.stopPropagation();}},true);
 const homeWallet=el('section','csa-home-wallet');homeWallet.setAttribute('aria-label','Wallet');homeWallet.append(el('strong','','Wallet'),button('','Deposit',()=>originalNav('DEPOSIT')?.click()),button('','Withdraw',()=>{const control=[...document.querySelectorAll('.deposit-actions button')].find(n=>/^withdraw$/i.test(n.textContent.trim()));control?.click();}));discover.append(homeWallet);
 const categoryRail=el('nav','csa-category-rail');categoryRail.setAttribute('aria-label','Game types');discover.append(categoryRail);
 const featured=el('section','csa-featured');featured.setAttribute('aria-label','Featured games');const homeHeading=el('div','csa-home-heading');homeHeading.append(el('strong','','GAMES'),button('','See all',()=>browseHome('fast')));const featureRail=el('div','csa-feature-rail');featured.append(homeHeading,featureRail);discover.append(featured);
 const winners=createWinnersPanel({openDetails});discover.append(winners.element);
 const catalogue=el('section','csa-catalogue');catalogue.setAttribute('aria-label','Browse games');collection.append(catalogue);
 const savedHeading=el('h2','csa-section-label','FAVOURITES');savedHeading.hidden=true;catalogue.append(savedHeading);
 const filters=el('nav','csa-filter-tabs');filters.setAttribute('aria-label','Browse collections');for(const[value,label]of[['all','All'],['liked','Most Liked'],['featured','Most Popular'],['slots','Slots'],['favorites','Favourites'],['new','New'],['turbo','Turbo Games'],['card','Card Games'],['christmas','Christmas'],['baccarat','Baccarat'],['roulette','Roulette'],['blackjack','BlackJack'],['poker','Poker'],['table','Table Games'],['crash','Crash Games'],['live','Live Casino'],['keno','Keno']]){const b=button('',label,()=>{filter=value;startQuery();});b.dataset.catalogFilter=value;if(value==='liked')b.title='Games you like on this device';if(value==='featured')b.title='Provider featured games';filters.append(b);}catalogue.append(filters);
 const searchBar=el('div','csa-search-bar'),searchLabel=el('label','restored-catalog-search');searchLabel.append(icon('search'));const search=el('input');search.type='search';search.placeholder='Search games';search.autocomplete='off';search.value=query;search.setAttribute('aria-label','Search games or studios');search.addEventListener('input',()=>{query=search.value;clearSearch.hidden=!query;startQuery(120);});const clearSearch=button('csa-search-clear','×',()=>{search.value='';query='';clearSearch.hidden=true;startQuery();search.focus();});clearSearch.setAttribute('aria-label','Clear search');clearSearch.hidden=!query;searchLabel.append(search,clearSearch);
 const toggle=button('csa-filter-toggle',undefined,()=>{panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));});toggle.append(icon('filter'));toggle.setAttribute('aria-label','Game filters');toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','csa-game-filters');searchBar.append(searchLabel,toggle);catalogue.append(searchBar);
 const panel=el('div','csa-filter-panel');panel.id='csa-game-filters';panel.hidden=true;const categoryLabel=el('label','','Game type'),select=el('select');select.setAttribute('aria-label','Game type');const allOption=el('option','','All game types');allOption.value='all';select.append(allOption);select.addEventListener('change',()=>{category=select.value;startQuery();});categoryLabel.append(select);panel.append(categoryLabel,button('csa-reset','Reset filters',()=>{category='all';studio='all';query='';filter='all';search.value='';clearSearch.hidden=true;startQuery();}));panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();panel.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.focus();}});catalogue.append(panel);
 const studioRail=el('nav','csa-studio-rail');studioRail.setAttribute('aria-label','Game studios');catalogue.append(studioRail);
 const statusRow=el('div','csa-results-row'),heading=el('h2','','All games'),status=el('p','restored-catalog-count');status.dataset.catalogCount='';status.setAttribute('role','status');status.setAttribute('aria-live','polite');statusRow.append(heading,status);catalogue.append(statusRow);
 const notice=el('p','csa-network-notice');notice.setAttribute('role','status');notice.hidden=true;notice.dataset.csaNetwork='';catalogue.append(notice);
 const grid=el('div','restored-catalog-grid');grid.dataset.csaGrid='';catalogue.append(grid);const empty=el('div','restored-catalog-empty');empty.dataset.catalogEmpty='';empty.hidden=true;catalogue.append(empty);
 const actions=el('div','csa-catalogue-actions'),more=button('csa-load-more','Load more games',()=>void loadPage(true)),retry=button('csa-load-more','↻',()=>startQuery());more.dataset.catalogMore='';retry.setAttribute('aria-label','Refresh games');retry.dataset.catalogRetry='';more.hidden=true;retry.hidden=true;actions.append(more,retry);catalogue.append(actions);
 function favoriteIds(){return[...getFavorites()].filter(validId).slice(0,500).sort();}
 function likedIds(){return[...readLikedGames()].filter(validId).slice(0,500).sort();}
 function params(offset){const p=new URLSearchParams({offset:String(offset)});if(view==='mine'){p.set('filter','favorites');p.set('ids',favoriteIds().join(','));return p;}if(query.trim())p.set('q',query.trim().slice(0,100));if(filter==='turbo')p.set('studio','turbogames');else if(studio!=='all')p.set('studio',studio);const wantedCategory=['slots','table','crash','live','keno'].includes(filter)?filter:category;if(['baccarat','roulette','blackjack','poker','card','christmas'].includes(filter))p.set('type',filter);if(wantedCategory!=='all')p.set('category',wantedCategory);const wantedFilter=filter==='favorites'||filter==='liked'?'favorites':filter==='new'?'new':filter==='featured'?'featured':'all';p.set('filter',wantedFilter);if(wantedFilter==='favorites')p.set('ids',(filter==='liked'?likedIds():favoriteIds()).join(','));return p;}
 function updateControls(){
  updateHomeLink();
  const mine=view==='mine',layout=fastMode||mine?'landscape':'portrait';discover.hidden=mine;categoryRail.hidden=fastMode;featured.hidden=fastMode||featureRail.children.length===0;savedHeading.hidden=!mine;filters.hidden=mine;searchBar.hidden=mine;studioRail.hidden=mine;if(mine){panel.hidden=true;toggle.setAttribute('aria-expanded','false');}
  root.dataset.collectionMode=fastMode?'fast':'casino';root.dataset.savedView=String(mine);if(root.dataset.cardLayout!==layout){root.dataset.cardLayout=layout;if(rows.length){clearGrid();for(const game of rows)addCard(game);updateSaved();}}
  collection.setAttribute('aria-labelledby','csa-tab-'+view);for(const b of tabs.children){b.setAttribute('aria-selected',String(b.dataset.csaView===view));b.tabIndex=b.dataset.csaView===view?0:-1;}for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.catalogFilter===filter));for(const b of categoryRail.children)b.setAttribute('aria-pressed',String(b.dataset.csaCategory===category));select.value=category;for(const b of studioRail.children)b.setAttribute('aria-pressed',String(b.dataset.csaStudio===(filter==='turbo'?'turbogames':studio)));toggle.classList.toggle('csa-has-filter',category!=='all'||studio!=='all');heading.textContent=mine?'My games':filter==='favorites'?'Favourites':filter==='liked'?'Most Liked':category!=='all'?labelFor(category):filter==='new'?'New games':filter==='featured'?'Most Popular':['baccarat','roulette','blackjack','poker','card','turbo','christmas','slots','table','crash','live','keno'].includes(filter)?labelFor(filter):'All games';
 }
 function scheduleHero(){clearTimeout(heroTimer);heroTimer=null;if(disposed||document.visibilityState==='hidden'||view!=='all'||heroGames.length<2||matchMedia('(prefers-reduced-motion:reduce)').matches)return;heroTimer=setTimeout(()=>{const box=hero.getBoundingClientRect();if(!heroHeld&&box.bottom>0&&box.top<innerHeight&&!hero.contains(document.activeElement)){heroIndex=(heroIndex+1)%heroGames.length;renderHero();}else scheduleHero();},7000);}
 function renderHero(){for(const slide of track.children)slide.hidden=Number(slide.dataset.csaHero)!==heroIndex;[...dots.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===heroIndex)));const next=track.children[(heroIndex+1)%heroGames.length]?.querySelector('img[data-csa-src]');if(next){next.fetchPriority='low';next.src=next.dataset.csaSrc;delete next.dataset.csaSrc;observer?.unobserve(next);}scheduleHero();}
 const heroVisibility=()=>{if(document.visibilityState==='hidden'){heroHeld=false;swipeStart=null;swiped=false;clearTimeout(heroTimer);heroTimer=null;}else scheduleHero();};document.addEventListener('visibilitychange',heroVisibility);hero.addEventListener('pointerdown',()=>{heroHeld=true;});const releaseHero=event=>{if(!heroHeld)return;heroHeld=false;if(event.type==='pointercancel'||!hero.contains(event.target)){swipeStart=null;swiped=false;}scheduleHero();};for(const type of ['pointerup','pointercancel'])window.addEventListener(type,releaseHero);

 function updateMetadata(data){
  rememberMenuGames(data);overallTotal=data.overallTotal;const signature=JSON.stringify([data.studios,data.categories,data.hero,data.featured]);if(signature===metadataSignature)return;metadataSignature=signature;heroGames=data.hero;heroIndex=Math.min(heroIndex,Math.max(0,heroGames.length-1));forgetImages(track);track.replaceChildren();dots.replaceChildren();hero.classList.toggle('csa-hero-placeholder',heroGames.length===0);hero.hidden=heroGames.length===0;
  heroGames.forEach((g,i)=>{const slide=el('article','csa-hero-slide');slide.dataset.csaHero=String(i);const artwork=button('csa-hero-art',undefined,e=>openDetails(g,e.currentTarget));artwork.setAttribute('aria-label','Explore '+g.title);artwork.append(art(g,i===0));const copy=el('div','csa-hero-copy');if(g.edition)copy.append(el('span','csa-eyebrow',g.edition));copy.append(el('strong','',g.title));const play=el('a','csa-hero-play','Play Now');play.href=g.accountPath;play.setAttribute('aria-label','Play '+g.title);preparePlayLink(play);copy.append(play);slide.append(artwork,copy);track.append(slide);const dot=button('','',()=>{heroIndex=i;renderHero();});dot.setAttribute('aria-label','Show '+g.title);dots.append(dot);});renderHero();
  const categoryKeys=[...order.filter(k=>data.categories.some(c=>c.id===k)),...data.categories.map(c=>c.id).filter(k=>!order.includes(k))],categoryLeft=categoryRail.scrollLeft;forgetImages(categoryRail);categoryRail.replaceChildren();select.replaceChildren(allOption);
  for(const key of categoryKeys){const b=button('csa-category',undefined,()=>{category=category===key?'all':key;startQuery();});b.dataset.csaCategory=key;const circle=el('span','csa-category-icon'),representative=data.featured.find(g=>g.category===key)||data.hero.find(g=>g.category===key);if(representative)circle.append(art(representative));circle.append(icon(key));b.append(circle,el('span','',labelFor(key)));categoryRail.append(b);const o=el('option','',labelFor(key));o.value=key;select.append(o);}categoryRail.scrollLeft=categoryLeft;
  forgetImages(featureRail);featureRail.replaceChildren();for(const g of data.featured){const b=button('csa-feature-card',undefined,e=>openDetails(g,e.currentTarget));b.dataset.csaExplore=g.id;b.setAttribute('aria-label','Explore '+g.title);b.append(art(g));featureRail.append(b);}featured.hidden=data.featured.length===0;
  const studioLeft=studioRail.scrollLeft;studioRail.replaceChildren();for(const row of[{studio:'all',name:'ALL',games:overallTotal},...data.studios]){const b=button('',row.name+' ('+row.games.toLocaleString('en-US')+')',()=>{studio=row.studio;if(filter==='turbo')filter='all';startQuery();});b.dataset.csaStudio=row.studio;studioRail.append(b);}studioRail.scrollLeft=studioLeft;
 }
 function addCard(game){const card=createCard(cardGame(game));const details=card.querySelector('.restored-game-details');if(details)details.hidden=true;for(const img of card.querySelectorAll('img')){const src=img.getAttribute('src');if(src)prepareImage(img,src);}if(game.new)card.append(el('span','csa-game-badge','NEW'));grid.append(card);}
 function updateSaved(){const favorites=getFavorites();for(const card of grid.querySelectorAll('[data-catalog-game]')){let saved=card.querySelector('.csa-game-saved');if(favorites.has(card.dataset.catalogGame)){if(!saved){saved=el('span','csa-game-saved','★');saved.setAttribute('aria-label','Saved game');card.append(saved);}}else saved?.remove();}}
 function showSkeleton(){clearGrid();for(let i=0;i<8;i++){const card=el('div','csa-card-skeleton');card.setAttribute('aria-hidden','true');grid.append(card);}empty.hidden=true;}
 function countLabel(){status.textContent=total===overallTotal?overallTotal.toLocaleString('en-US')+' games':total.toLocaleString('en-US')+' / '+overallTotal.toLocaleString('en-US')+' games';}
 function applyPage(data,append=false){displayedQuery=params(0).toString();const unchanged=!append&&JSON.stringify(rows)===JSON.stringify(data.games);updateMetadata(data);total=data.total;nextOffset=data.offset+data.games.length;if(!append&&!unchanged){rows=[];clearGrid();}const seen=new Set(rows.map(g=>g.id));for(const game of data.games)if(!seen.has(game.id)){seen.add(game.id);rows.push(game);addCard(game);}grid.dataset.csaLoaded=String(rows.length);updateSaved();updateControls();countLabel();more.hidden=nextOffset>=total;empty.hidden=rows.length!==0;if(!rows.length){empty.replaceChildren(el('strong','',filter==='liked'?'No liked games yet':view==='mine'||filter==='favorites'?'Your favourites are waiting':'No games found'),el('p','',filter==='liked'?'Open a game and tap Like to keep it here.':view==='mine'||filter==='favorites'?'Open a game and tap the star to save it here.':'Try another name, studio or game type.'));}retry.hidden=true;}
 function remember(key,data){cache=[{key,at:Date.now(),data},...cache.filter(x=>x.key!==key)].slice(0,CACHE_MAX);writeCache(cache);}
 function stopReconnect(){clearTimeout(reconnectTimer);reconnectTimer=null;}
 function scheduleReconnect(append=false){
  if(disposed||reconnectAttempt>=3||document.visibilityState==='hidden'||navigator.onLine===false)return;
  stopReconnect();reconnectTimer=setTimeout(()=>{reconnectTimer=null;void loadPage(append);},[1500,3500,7500][reconnectAttempt++]);
 }
 async function loadPage(append=false){
  if(disposed)return;clearTimeout(searchTimer);controller?.abort();clearTimeout(timeout);controller=new AbortController();const active=++requestId,key=params(append?nextOffset:0).toString(),cached=cache.find(x=>x.key===key&&Date.now()-x.at<CACHE_TTL);loading=true;root.setAttribute('aria-busy','true');more.disabled=true;updateControls();
  notice.hidden=true;notice.textContent='';
  if(cached)applyPage(cached.data,append);else if(!append&&(!rows.length||displayedQuery!==params(0).toString())){rows=[];nextOffset=0;total=0;showSkeleton();status.textContent='';}
  timeout=setTimeout(()=>controller?.abort(),20000);
  try{
   let data;if(!append&&key==='offset=0&filter=all'&&!firstPageUsed&&firstPage&&Date.now()-firstPageAt<30000){firstPageUsed=true;data=await firstPage;}else{const response=await fetch('/api/csa/lobby?'+key,{credentials:'omit',cache:'no-cache',signal:controller.signal});if(!response.ok)throw Error('CATALOGUE_UNAVAILABLE');data=pageData(await response.json());}if(active!==requestId||disposed)return;if(data.offset!==Number(new URLSearchParams(key).get('offset')))throw Error('CATALOGUE_OFFSET_INVALID');remember(key,data);applyPage(data,append);root.dataset.connection='ready';reconnectAttempt=0;stopReconnect();
  }catch(error){
   if(active!==requestId||disposed)return;
   root.dataset.connection='waiting';notice.hidden=true;notice.textContent='';retry.hidden=false;retry.setAttribute('aria-label','Refresh games when connected');
   // Retain only real cached/previous cards; never replace them with error prose.
   // With no prior data the quiet placeholder stays, and reconnect is bounded.
   if(!rows.length){empty.hidden=true;status.textContent='';}
   scheduleReconnect(append);
  }finally{if(active===requestId){clearTimeout(timeout);loading=false;root.setAttribute('aria-busy','false');more.disabled=false;}}
 }
 function startQuery(delay=0){stopReconnect();reconnectAttempt=0;controller?.abort();++requestId;clearTimeout(timeout);clearTimeout(searchTimer);loading=true;updateControls();more.hidden=true;retry.hidden=true;root.setAttribute('aria-busy','true');if(delay)searchTimer=setTimeout(()=>void loadPage(false),delay);else void loadPage(false);}
 function render(){if(disposed)return;const signature=favoriteIds().join(',');if(signature!==lastFavorites){lastFavorites=signature;updateSaved();if(view==='mine'||filter==='favorites'){startQuery();return;}}updateControls();}
 tabs.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();view=e.key==='Home'?'all':e.key==='End'?'mine':view==='all'?'mine':'all';startQuery();tabs.querySelector('[aria-selected="true"]').focus();});
 const selection=()=>{navMode=chosenCollection;fastMode=navMode==='fast';if(appliedMenu!==menuSelection){appliedMenu=menuSelection;view='all';category=menuSelection?.category||'all';query=menuSelection?.query||'';filter='all';studio='all';search.value=query;clearSearch.hidden=!query;startQuery();}else updateControls();scheduleHero();};window.addEventListener('csa-collection-select',selection);
 const likesChanged=()=>{if(!disposed&&view==='all'&&filter==='liked')startQuery();};window.addEventListener('nextwin-likes-change',likesChanged);
 const modeObserver=new MutationObserver(()=>{const home=document.body.dataset.portalView==='home',next=document.body.dataset.portalView==='games'&&navMode!=='casino';fastMode=next;if(home&&view!=='all'){view='all';category='all';query='';studio='all';filter='all';search.value='';clearSearch.hidden=true;startQuery();}else updateControls();scheduleHero();});modeObserver.observe(document.body,{attributes:true,attributeFilter:['data-portal-view']});
 const online=()=>{if(!disposed&&root.dataset.connection==='waiting')startQuery();};window.addEventListener('online',online);
 lastFavorites=favoriteIds().join(',');showSkeleton();updateControls();status.textContent='';root.setAttribute('aria-busy','true');queueMicrotask(()=>void loadPage(false));
 return{element:root,render,selectedGames:()=>rows.slice(),dispose(){disposed=true;winners.dispose();stopReconnect();clearTimeout(heroTimer);modeObserver.disconnect();window.removeEventListener('csa-collection-select',selection);window.removeEventListener('nextwin-likes-change',likesChanged);document.removeEventListener('visibilitychange',heroVisibility);for(const type of ['pointerup','pointercancel'])window.removeEventListener(type,releaseHero);controller?.abort();clearTimeout(timeout);clearTimeout(searchTimer);observer?.disconnect();window.removeEventListener('online',online);}};
}
