// Presentation only. The current catalogue must still validate every game and destination.
export function recordedTitle(game) {
 if (game.studio !== 'smartsoft') return game.title.trim();
 const key = game.title.toLowerCase().replace(/\s+/g,'');
 return key === 'multihot5' ? 'Multi Hot 5' : key === 'foxyhot20' ? 'Foxy Hot 20' : game.title.trim();
}

export function exactPage(data, p) {
 if (data.offset || !p.has('q') || p.has('type') || p.has('ids') ||
     !['all','featured'].includes(p.get('filter')) || !['all','smartsoft'].includes(p.get('studio')||'all')) return data;
 const key = p.get('q').toLowerCase().replace(/\s+/g,'');
 if (!['multihot5','foxyhot20'].includes(key)) return data;
 const list = p.get('filter')==='featured' ? data.featured : [...data.featured,...data.hero];
 const hit = list.find(g=>g.studio==='smartsoft' && g.status==='available' &&
    g.title.toLowerCase().replace(/\s+/g,'')===key &&
    (!p.has('category') || p.get('category')===g.category));
 if (!hit || data.games.some(g=>g.id===hit.id) || data.total!==data.games.length ||
     data.total>=data.limit || data.total>=data.overallTotal) return data;
 return {...data,games:[hit,...data.games],total:data.total+1};
}

// Keep the original page offsets. When Safari is on page two, trade it
// for the last visible card, then restore that card on Load more.
export function arrangeFirst(games, next) {
 const multi = games.find(g=>g.studio==='smartsoft' && g.title==='Multi Hot 5');
 if (!multi) return {games};
 const rest=games.filter(g=>g.id!==multi.id);
 const isSafari=g=>g.studio==='smartsoft' && g.title==='Safari Simba';
 const simba=rest.find(isSafari) || next?.games.find(isSafari);
 if (!simba || !rest.length) return {games:[multi,...rest]};
 const result=[multi,simba,...rest.filter(g=>g.id!==simba.id)];
 const carry=result.length>games.length ? result.pop() : undefined;
 return {games:result,carry};
}

const prepare = `
 let carryCard=null, pairRead=false;
 function pairFromCache(data){
  if(!fastMode || data.offset || data.games.length!==PAGE_SIZE || data.total<=PAGE_SIZE ||
     params(0).toString()!=='offset=0&filter=all')return data;
  const next=cache.find(x=>x.key==='offset='+PAGE_SIZE+'&filter=all' && x.data.offset===PAGE_SIZE &&
    Date.now()-x.at<CACHE_TTL && x.data.total===data.total && x.data.updated_at===data.updated_at);
  if(!next)return data;
  const plan=arrangeFirst(data.games,next.data);
  if(plan.games[1]?.title!=='Safari Simba')return data;
  carryCard=plan.carry || null;
  pairRead=true;
  return {...data,games:plan.games};
 }
 function preparePair(){
  if(disposed || !fastMode || pairRead || view!=='all' || displayedQuery!=='offset=0&filter=all' ||
     rows.length!==PAGE_SIZE || nextOffset!==PAGE_SIZE || total<=PAGE_SIZE || grid.children.length!==PAGE_SIZE)return;
  pairRead=true;
  const key='offset='+PAGE_SIZE+'&filter=all';
  const stamp=requestId;
  const first=cache.find(x=>x.key===displayedQuery)?.data;
  const valid=()=>stamp===requestId && !disposed && fastMode && displayedQuery==='offset=0&filter=all' && params(0).toString()===displayedQuery &&
    nextOffset===PAGE_SIZE && rows.length===PAGE_SIZE && grid.children.length===PAGE_SIZE;
  function arrange(next){
   if(!valid())return;
   const plan=arrangeFirst(rows,next);
   if(!grid.children[0]?.dataset.catalogGame || plan.games[0]?.title!=='Multi Hot 5')return;
   if(plan.carry){
    if(grid.contains(document.activeElement) || grid.matches(":active") || grid.querySelector(":active") || document.querySelector("#zplay-game-detail-sheet[open]"))return;
    carryCard=plan.carry;
    forgetImages(grid.lastElementChild);
    grid.lastElementChild.remove();
    addCard(plan.games[1]);
   }
   for(let i=0;i<2;i++){
    const node=Array.from(grid.children).find(card=>card.dataset.catalogGame===plan.games[i].id);
    if(node && node!==grid.children[i])grid.insertBefore(node,grid.children[i]);
   }
   rows=plan.games;
   updateSaved();
  }
  arrange(null);
  if(!first || slow || carryCard || rows[0]?.title!=='Multi Hot 5' || rows[1]?.title==='Safari Simba')return;
  function accept(next, fromCache=false){
   if(!valid() || carryCard || next.offset!==PAGE_SIZE || next.total!==first.total || next.updated_at!==first.updated_at)return;
   if(!fromCache)remember(key,next);
   arrange(next);
  }
  const known=cache.find(x=>x.key===key && Date.now()-x.at<CACHE_TTL && x.data.total===first.total && x.data.updated_at===first.updated_at);
  if(known)accept(known.data,true);
  else fetch('/api/csa/lobby?'+key,{credentials:'omit',cache:'no-cache',priority:'low',signal:controller?.signal})
    .then(r=>r.ok?r.json():null).then(raw=>{if(raw)accept(pageData(raw))}).catch(()=>{});
 }
`;

const phone = `
@media(max-width:699px) and (orientation:portrait){
 html.csa-dashboard-r3 #zplay-live-catalog[data-collection-mode=fast] .csa-winner-rail{scroll-snap-type:x proximity;scroll-padding-left:20px}
 html.csa-dashboard-r3 #zplay-live-catalog[data-collection-mode=fast] .csa-winner-entry{scroll-snap-align:start;flex-basis:72%}
 html.csa-dashboard-r3 #zplay-live-catalog[data-collection-mode=fast] .csa-filter-tabs{display:flex}
 html.csa-dashboard-r3 #zplay-live-catalog[data-collection-mode=fast] :is([data-catalog-filter=liked],[data-catalog-filter=favorites]){order:0}
 html.csa-dashboard-r3 #zplay-live-catalog[data-collection-mode=fast] [data-catalog-filter=new]{order:-1}
 html.csa-dashboard-r3 #zplay-live-catalog[data-collection-mode=fast] [data-catalog-filter=christmas]{order:-2}
 html.csa-dashboard-r3 #zplay-live-catalog[data-collection-mode=fast] :is([data-catalog-filter=all],[data-catalog-filter=featured],[data-catalog-filter=slots]){order:-3}
 html.csa-dashboard-r3 #root#root#root#root #zplay-live-catalog[data-card-layout=landscape] .restored-catalog-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important;padding-inline:12px!important}
 html.csa-dashboard-r3 #root#root#root#root #zplay-live-catalog[data-card-layout=landscape] :is(.restored-game-card,.restored-game-art){aspect-ratio:1.5!important;border-radius:12px!important}
 html.csa-dashboard-r3 #zplay-game-detail-sheet[open][data-catalog-release]:not([data-card-layout=portrait]){
  box-sizing:border-box!important;position:fixed!important;inset:auto 0 0!important;margin:0!important;width:100%!important;max-width:100%!important;max-height:96dvh!important;
  padding:0!important;border:0!important;border-radius:24px 24px 0 0!important;overflow-y:auto;overscroll-behavior:contain}
 html.csa-dashboard-r3 #zplay-game-detail-sheet[open][data-catalog-release]:not([data-card-layout=portrait])::backdrop{background:rgb(0 0 0/.65)}
 #zplay-game-detail-sheet[open][data-catalog-release]:not([data-card-layout=portrait]) .restored-sheet-panel{
  background:#0b1828!important;color:#f1f6fa!important;border-radius:24px 24px 0 0!important;padding:0!important;
  & .restored-sheet-header{box-sizing:border-box;height:60px!important;min-height:60px!important;padding:12px 6px 0 16px!important;border-bottom:1px solid #243042!important}
  & .restored-sheet-handle{width:48px!important;height:3px!important;top:14px!important;background:#394553!important}
  & .restored-sheet-title{font:600 15px/20px Arial,sans-serif!important;text-align:left!important}
  & .restored-sheet-close{width:44px!important;height:44px!important;color:#c6cdd5!important}
  & .restored-sheet-content{padding:16px 16px calc(24px + env(safe-area-inset-bottom))!important;display:flex!important;flex-direction:column!important;gap:0!important}
  & .restored-sheet-art{width:100%!important;aspect-ratio:1.49!important;height:auto!important;min-height:0!important;max-height:calc(96dvh - 238px)!important;border-radius:12px!important;overflow:hidden;margin:0!important}
  & .restored-sheet-preferences{display:grid!important;grid-template-columns:1fr 1fr!important;gap:16px!important;margin:18px 0 0!important}
  & :is(.restored-sheet-like,.restored-sheet-favorite){height:44px!important;min-height:44px!important;background:#182633!important;color:#f4f7fb!important;border:0!important;border-radius:6px!important;font-size:14px!important;padding:0!important}
  & .restored-sheet-like svg{height:18px!important;width:18px!important}
  & .restored-sheet-star{font-size:21px!important}
  & .restored-sheet-actions{margin:32px 0 0!important;padding:0!important}
  & .restored-sheet-actions .restored-sheet-play{width:100%!important;min-height:44px!important;border-radius:6px!important;background:#2bc358!important;color:#fff!important;font:600 15px/1.2 Arial,sans-serif!important}
 }
}
@media(max-width:699px) and (orientation:portrait) and (prefers-reduced-motion:no-preference){
 @keyframes swSheetRise{from{translate:0 100%}to{translate:0 0}}
 html.csa-dashboard-r3 #zplay-game-detail-sheet[open][data-catalog-release]:not([data-card-layout=portrait]){animation:swSheetRise .29s cubic-bezier(.22,.7,.3,1) both!important}
}
`;

export function alignCatalogue(source) {
 const edits=[
  ["title:game.title.trim(),edition:", "title:recordedTitle(game),edition:"],
  ["function applyPage(data,append=false){",prepare+"\n function applyPage(data,append=false){if(!append){carryCard=null;pairRead=false;data=pairFromCache(exactPage(data,params(0)));}"],
  ["for(const game of data.games)if(!seen.has(game.id))","for(const game of (append&&carryCard?[carryCard,...data.games]:data.games))if(!seen.has(game.id))"],
  ["function updateControls(){","function updateControls(){if(fastMode&&!pairRead)queueMicrotask(preparePair);"],
 ];
 let out=source;
 for (const [a,b] of edits) {
  if(out.split(a).length!==2)return source;
  out=out.replace(a,()=>b);
 }
 return out+'\n'+[recordedTitle,exactPage,arrangeFirst].join('\n')+
  '\nif(!document.getElementById("sw-phone-sheet")){const css=document.createElement("style");css.id="sw-phone-sheet";css.textContent='+JSON.stringify(phone)+';document.head.append(css)}\n';
}

export function install(source) {
 const anchor='next=lighter(src),headers=new Headers(res.headers);';
 if(source.split(anchor).length!==2)throw Error('Review revised edge');
 return "import {alignCatalogue} from './game-sheet.mjs';\n"+source.replace(anchor,'next=alignCatalogue(lighter(src)),headers=new Headers(res.headers);');
}
