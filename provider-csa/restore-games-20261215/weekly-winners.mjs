// Apply only to the exported studio 206 and SEO 54 modules. Keep the
// wallet transport, settlements, game launches and old feeds intact.
import {board,createWinnersPanel} from './winner-views.mjs';
function replace(s,from,to){
 if(!from||s.split(from).length!==2)throw Error('Unexpected source: '+from.slice(0,48));
 return s.replace(from,()=>to);
}
function options(s){
 const prev="['day','month','all'].includes(period)";
 if(!s.includes(prev))throw Error('Check public report periods');
 return s.replaceAll(prev,"['day','week','month','all'].includes(period)")
   .replaceAll("period==='day'?10:7","period==='day'||period==='week'?10:7")
   .replaceAll("period==='all'?600000:90000","period==='all'||period==='week'?600000:90000")
   .replaceAll("['biggest','recent'].includes(order)","(order==='biggest'||order===((period==='week'||period==='all')?'games':'recent'))");
}
export function weeklyProvider(raw){
 const out={...raw}, source=raw['worker.mjs'];
 const i=source.indexOf("if(request.method==='GET'&&path==='/api/csa/winners')");
 const j=source.indexOf("if(request.method==='GET'&&path==='/api/csa/games')",i);
 if(i<0||j<i)throw Error('Missing public report');
 const before=source.slice(i,j);
 let route=options(before);
 route=replace(route,"(period==='all'&&order!=='biggest')||","");
 route=replace(route,'played_at:w.played_at,game:',"played_at:w.played_at,...order==='games'?{paid_rounds:w.paid_rounds,last_paid_at:w.last_paid_at}:{},game:");
 route=replace(route,"...order==='recent'?{order}:{},winners,","...order==='biggest'?{}:{order},winners:order==='games'?winners.slice(0,7):winners,");
 out['worker.mjs']=replace(source,before,route);
 out['report-read.mjs']=options(raw['report-read.mjs']);
 let wallet=options(raw['wallet-backend.mjs']);
 wallet=replace(wallet,"(order==='recent'?'&order=recent':'')","(order==='recent'?'&order=recent':order==='games'?'&order=games':'')");
 wallet=replace(wallet,"if(!['day','week','month','all'].includes(period)||!env.CSA_WALLET_ORIGIN", "if(!['day','week','month','all'].includes(period)||!(order==='biggest'||order===((period==='week'||period==='all')?'games':'recent'))||!env.CSA_WALLET_ORIGIN");
 wallet=replace(wallet,"played_at:w.played_at}]:[]);","played_at:w.played_at,...order==='games'?{paid_rounds:w.paid_rounds,last_paid_at:w.last_paid_at}:{}}]:[]);");
 wallet=replace(wallet,"const updated=Date.parse(data.updated_at);",`const updated=Date.parse(data.updated_at);
   if(order==='games'&&(new Set(winners.map(w=>w.game_id)).size!==winners.length||
     winners.some((w,i)=>!Number.isSafeInteger(w.paid_rounds)||w.paid_rounds<1||
       (i>0&&w.paid_rounds>winners[i-1].paid_rounds)||typeof w.last_paid_at!=='string'||
       !(Date.parse(w.last_paid_at)>=Date.parse(w.played_at)&&Date.parse(w.last_paid_at)<=updated))))throw Error('INVALID_GAME_RANKS');
   if(period==='week'){
     const day=86400000,offset=10800000;
     const from=Math.floor((updated+offset)/day)*day-offset-6*day;
     if(!Number.isFinite(updated)||winners.some(w=>Date.parse(w.played_at)<from||Date.parse(w.played_at)>updated))throw Error('INVALID_WEEK');
   }`);
 wallet=replace(wallet,"winners,...(order==='recent'?{order}:{})","winners,...(order==='biggest'?{}:{order})");
 wallet=replace(wallet,"entry.next=period==='all'?now()+60000:","entry.next=(period==='all'||period==='week')?now()+60000:");
 out['wallet-backend.mjs']=wallet;
 return out;
}

export const query='?v=top-winners-20261219-r4-feed';
const old='?v=top-winners-20261219-r3-feed';
const path='/csa-assets-r3/dashboard-catalogue.mjs';
const css=`
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-tabs{grid-template-columns:repeat(3,minmax(0,1fr))}
.sw-panel .sw-board .sw-periods{grid-template-columns:repeat(5,minmax(0,1fr));gap:3px}
.sw-panel .sw-board .sw-periods button{font-size:clamp(11px,3.15vw,14px);padding-inline:1px;min-width:0;white-space:nowrap}
.sw-panel .sw-board .sw-modes:not([hidden]){display:grid;grid-template-columns:1fr 1fr;margin:0 0 9px;gap:6px}
.sw-panel .sw-board .sw-modes button{background:none;border:none;border-bottom:2px solid #24384b;color:#b6c5d8;min-height:44px;font:600 14px Roboto,Arial,sans-serif;touch-action:manipulation}
.sw-panel .sw-board .sw-modes button[aria-pressed=true]{border-color:#3bd987;color:#49dc8d}
.sw-panel .sw-board [data-games=true] :is(.sw-columns,.sw-score summary){grid-template-columns:27px minmax(52px,1.6fr) minmax(47px,.9fr) minmax(86px,1.4fr)}
.sw-panel .sw-board [data-games=true] .sw-score summary span:nth-child(2){white-space:normal;overflow-wrap:anywhere;text-align:left;line-height:1.27}
.sw-panel .sw-board [data-games=true] .sw-score summary span:nth-child(3){font-weight:700;color:#55df99;white-space:nowrap}
.sw-panel .sw-board [data-games=true] .sw-more{line-height:1.45}
.sw-panel .sw-board [data-games=true] .sw-more>div{min-width:0;overflow-wrap:anywhere;white-space:normal}
@media(max-width:359px){.sw-panel .sw-board [data-games=true] :is(.sw-columns,.sw-score summary){grid-template-columns:25px minmax(47px,1fr) 51px minmax(81px,1.1fr)}}
`;
export function weeklyEdge(worker,feed){
 const encode=s=>JSON.stringify(s).slice(1,-1);
 function block(start,end,content){
  const i=worker.indexOf(start),j=worker.indexOf(end,i);
  if(i<0||j<=i)throw Error('Missing embedded element');
  worker=replace(worker,worker.slice(i,j),encode(content));
 }
 block('function createWinnersPanel({ openDetails, publicGame })','return {createLiveHeader,createPromotions,liveWinnersPanel:',createWinnersPanel.toString()+'\n');
 block('  function board(dialog, initial, first) {','  function sheet(', '  '+board.toString().replace('WINNER_FEED_PATH',path+query)+'\n');
 worker=replace(worker,encode("const range=value=>['day','month','all','live']"),encode("const range=value=>['day','week','month','all','live']"));
 worker=replace(worker,encode("promotions(range(entry.searchParams.get('period')||(first?'live':'day')),first);"),
   encode(`const requested=range(entry.searchParams.get('period')||(first?'live':'day'));
        const showGames=['week','all'].includes(requested)&&entry.searchParams.get('order')==='games';
        promotions(requested+(showGames?'-games':''),first);
        if(showGames)entry.searchParams.delete('order');`));
 worker=replace(worker,'  const smsField=',encode('  style.textContent+='+JSON.stringify(css)+';\n')+'  const smsField=');
 const line='    if (url.pathname === "'+path+'" && url.search === "'+old+'"';
 worker=replace(worker,encode('import {formatEtb, periods, readWinners, watchResults} from "'+path+old+'"'),
   encode('import {formatEtb, periods, readWinners, watchResults} from "'+path+query+'"'));
 worker=replace(worker,line,line.replace(old,query)+' && ["GET","HEAD"].includes(request.method)) return staticResponse('+JSON.stringify(feed)+', "application/javascript; charset=utf-8", request);\n'+line);
 // Anonymous reads are keyed by the full allowlisted query and local day.
 return replace(worker,'((month|day)(&order=recent)?|all)$','((month|day)(&order=recent)?|(week|all)(&order=games)?)$');
}
