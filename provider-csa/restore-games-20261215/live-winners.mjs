import { board, createWinnersPanel, motion } from './winner-views.mjs';

const oldQuery = '?v=top-winners-20261219-r2-feed';
export const query = '?v=top-winners-20261219-r3-feed';
export const path = '/csa-assets-r3/dashboard-catalogue.mjs' + query;

const css = `
html[data-sw-dashboard] #zplay-live-catalog .csa-winners {margin-top:16px;padding-bottom:9px}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-tabs {grid-template-columns:repeat(2,minmax(0,1fr));gap:2px}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-tabs button {min-height:44px!important;padding-inline:2px;touch-action:manipulation}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-tabs button[aria-selected=true] {box-shadow:inset 0 -2px #32d473}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-heading {flex-wrap:nowrap;padding-block:0}
html[data-sw-dashboard] body[data-portal-view=home] #zplay-live-catalog .csa-winner-heading {order:0}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-rail {scroll-snap-type:x proximity;scroll-padding-inline:5vw}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-entry {scroll-snap-align:start}
html[data-sw-dashboard] body[data-portal-view=home] #zplay-live-catalog .csa-winners {gap:2px}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-heading h2 {flex:1}
#zplay-live-catalog .csa-winner-heading .sw-see-winners {background:none;border:none;color:inherit;padding:0;font:inherit;display:flex;justify-content:space-between;align-items:center;min-height:44px;width:100%;touch-action:manipulation}
#zplay-live-catalog .sw-see-winners span {font-size:13px;font-weight:600;color:var(--sw-green)}
#zplay-live-catalog .csa-winner-heading .sw-motion {display:grid;place-items:center;border:none;color:#51dd8d;padding:0;width:44px;height:44px;touch-action:manipulation}
#zplay-live-catalog .csa-winner-heading .sw-motion[hidden] {display:none}
#zplay-live-catalog .sw-motion::after {content:"";border-inline:4px solid currentColor;height:14px;width:5px;box-sizing:content-box}
#zplay-live-catalog .sw-motion[aria-pressed=true]::after {border:8px solid transparent;border-left:13px solid currentColor;height:0;width:0;margin-left:8px}
#zplay-live-catalog .csa-winner-card .csa-winner-amount {color:#43da80!important;font-size:clamp(14px,4.3vw,20px)!important}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-entry .csa-share {flex-basis:44px;align-items:center}
html[data-sw-dashboard] #zplay-live-catalog .csa-winners .csa-winner-footer {display:flex!important;min-height:20px}
html[data-sw-dashboard] #zplay-live-catalog .csa-winners .csa-winner-status {display:block!important;margin:0;font-size:12px}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-refresh[hidden] {display:none!important}
#zplay-live-catalog .csa-winners button:active,.sw-panel .sw-board button:active {filter:brightness(1.35)}
.sw-panel .sw-board {padding-block:6px}
.sw-panel .sw-board .sw-periods {grid-template-columns:repeat(4,minmax(0,1fr))}
.sw-panel .sw-board .sw-periods button {font-size:13px}
.sw-panel .sw-board .sw-periods button[aria-pressed=true] {box-shadow:inset 0 0 0 1px #2eb771}
.sw-panel .sw-board .sw-scorebox {background:#0d1a2b;border-radius:18px;padding:0 6px 8px}
.sw-panel .sw-board .sw-scorebox h4 {padding:15px 9px 10px;font-size:15px}
.sw-panel .sw-board .sw-scroll {min-height:min(300px,49dvh);max-height:min(380px,54dvh);scroll-padding:3px;scrollbar-width:none}
.sw-panel .sw-board .sw-scroll::-webkit-scrollbar {display:none}
.sw-panel .sw-board .sw-columns,.sw-panel .sw-board .sw-score summary {
  display:grid;align-items:center;grid-template-columns:30px minmax(61px,.95fr) minmax(32px,1.3fr) minmax(85px,1.3fr);
  gap:5px;padding-inline:6px;font-size:clamp(11px,3.2vw,14px);line-height:1.35;font-variant-numeric:tabular-nums}
.sw-panel .sw-board .sw-columns {min-height:36px;color:#a8bbce;font-weight:500}
.sw-panel .sw-columns :is(:first-child,:nth-child(3)) {text-align:center}
.sw-panel .sw-columns :last-child {text-align:right}
.sw-panel .sw-board .sw-score summary {min-height:48px;font-weight:600}
.sw-panel .sw-board .sw-score summary span:nth-child(3) {white-space:normal;overflow-wrap:anywhere;font-weight:500;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.sw-panel .sw-board .sw-score summary span:last-child {font-weight:700}
.sw-panel .sw-board .sw-score:has(.sw-medal) {background:linear-gradient(90deg,#17273a,transparent);border-radius:13px;overflow:hidden}
.sw-panel .sw-board .sw-score:first-child:has(.sw-medal) {background:linear-gradient(90deg,#282b2c,transparent)}
.sw-panel .sw-board .sw-score .sw-medal {height:24px;width:24px;justify-self:center;border:2px dotted currentColor}
.sw-panel .sw-board .sw-more {font-size:12px;padding:9px;gap:6px}
.sw-panel .sw-board .sw-more .sw-board-play {flex:none;min-height:44px;background:#39d878;color:#021622;font-size:14px;font-weight:700;border-radius:24px;padding:0 17px}
.sw-panel .sw-board .sw-more .sw-board-play[aria-busy=true] {cursor:progress;background:#b0f3ce}
.sw-panel .sw-board .sw-more .sw-board-play[aria-busy=true]::after {content:"…"}
.sw-panel .sw-board .sw-clock {color:#82d9ab}
.sw-panel .sw-board .sw-clock,.sw-panel .sw-board .sw-explain {line-height:1.4}
.sw-panel .sw-access {flex-wrap:wrap;gap:4px 19px}
.sw-panel .sw-access a,dialog.sw-panel:has(.sw-board)>section>header button {min-height:44px;min-width:44px}
.sw-panel:has(.sw-board) .sw-promo-hero {display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:82px}
.sw-panel:has(.sw-board) .sw-promo-hero a {width:auto;min-height:44px;padding-inline:16px}
#root .tournament-page:not(.management-page) .tournament-card table tbody tr:nth-child(-n+3) {background:linear-gradient(90deg,#17273a,transparent);font-weight:600}
#root .tournament-page:not(.management-page) .tournament-card table tbody tr:nth-child(1) td:first-child{color:#ffd061}
#root .tournament-page:not(.management-page) .tournament-card table tbody tr:nth-child(2) td:first-child{color:#cbd9e4}
#root .tournament-page:not(.management-page) .tournament-card table tbody tr:nth-child(3) td:first-child{color:#e69e68}
@media(max-width:359px){
 .sw-panel .sw-board .sw-columns,.sw-panel .sw-board .sw-score summary{padding-inline:1px;gap:2px}
 .sw-panel .sw-board .sw-periods button{font-size:12px}
 .sw-panel:has(.sw-board) .sw-promo-hero{padding:10px}
}
`;

const encode = text => JSON.stringify(text).slice(1, -1);
function replace(text, from, to) {
  if (!from || text.split(from).length !== 2) throw Error('Unexpected version at ' + from.slice(0, 45));
  return text.replace(from, () => to);
}
function span(text, start, end, next) {
  const i = text.indexOf(start);
  const j = text.indexOf(end, i + start.length);
  if (i < 0 || j <= i || text.lastIndexOf(start) !== i) throw Error('Missing block at ' + start);
  return text.slice(0, i) + next + text.slice(j);
}

export function catalogue(source) {
  let s = replace(source, 'import {formatEtb, periodBucket, readWinners}', 'import {formatEtb, periods, readWinners, watchResults}');
  s = replace(s, oldQuery, query);
  s = span(s, 'function motion(rail, heading, refresh)', '// Presentation in the original catalogue host.', motion.toString() + '\n');
  // The daily image endpoint was retired. Keep the channel link and never
  // start background image requests from a hidden Promotions placeholder.
  s = span(s, " const photo=node('img','csa-daily-promotion-image');", ' return element;', ' element.append(links);\n');
  return span(s, 'function createWinnersPanel(', 'return {createLiveHeader,createPromotions,liveWinnersPanel:',
    createWinnersPanel.toString() + '\n');
}

export function shell(source) {
  let s = span(source, '  function board(', '  function sheet(', '  ' + board.toString().replace('WINNER_FEED_PATH', path) + '\n');
  s = span(s, '  function promotions(){', '      <details class="sw-offer">', `  function promotions(period='day',first=false){
    sheet(first?'Top Winners':'Promotions',\`<div class="sw-promo-hero"><b>Superwin</b>\${external(channel,'Telegram channel')}</div>
`);
  s = span(s, "    const photo=document.createElement('img');", "    const links=block('nav','sw-access'", "    const section=one('section',dialog);\n");
  s = replace(s, "external(bot,'Support'));", "external(bot+'?start=promo','Latest on Telegram')+external(bot,'Support'));");
  s = replace(s, 'disposeBoard=board(dialog);', 'disposeBoard=board(dialog,period,first);');
  s = replace(s, '  let intent=0;', `  let intent=0;
  const range=value=>['day','month','all','live'].includes(value)?value:'day';
  document.addEventListener('sw-open-winners',event=>{
    event.preventDefault();
    if(one('dialog[open],.drawer,.modal-backdrop')||document.body.hasAttribute('data-superwin-playing'))return;
    intent++;
    promotions(range(event.detail),true);
  });`);
  s = span(s, "    }else if(key==='results'){", "    }else if(key==='withdraw'){",
    "    }else if(key==='results'){\n      promotions(range(one('.csa-winners')?.dataset.period),true);\n");
  s = span(s, '  let openPromotions=', '  let pending=false;', `  const entry=new URL(location.href);
  const destination=entry.searchParams.get('view');
  let openPromotions=location.pathname==='/'&&!location.hash&&['promotions','winners'].includes(destination)
    && !['return_to','login','token','code'].some(key=>entry.searchParams.has(key));
`);
  s = span(s, '    if(openPromotions){', "    const root=one('#zplay-live-catalog');", `    if(openPromotions){
      openPromotions=false;
      if(!intent&&!one('dialog[open],.modal-backdrop,.drawer')&&!document.body.hasAttribute('data-superwin-playing')){
        const first=destination==='winners';
        promotions(range(entry.searchParams.get('period')||(first?'live':'day')),first);
        entry.searchParams.delete('view');
        entry.searchParams.delete('period');
        history.replaceState(history.state,'',entry.pathname+entry.search);
      }
    }
`);
  s = span(s, '.sw-panel .sw-board .sw-running{', '.sw-panel .sw-board .sw-periods{', '');
  return replace(s, "  const smsField=", "  style.textContent+=" + JSON.stringify(css) + ";\n  const smsField=");
}

export function edgeWinners(worker, feed) {
  const embedded = (start, end, patch) => {
    const i = worker.indexOf(start), j = worker.indexOf(end, i);
    if (i < 0 || j < i) throw Error('Missing asset ' + start);
    const encoded = worker.slice(i, j + end.length);
    const source = JSON.parse('"' + encoded + '"');
    worker = replace(worker, encoded, encode(patch(source)));
  };
  embedded('import {formatEtb, periodBucket, readWinners}', 'return {createLiveHeader,createPromotions,liveWinnersPanel:createWinnersPanel};})();', catalogue);
  embedded('// Keep the native React account, payment screens', encode('  mount();\n})();\n'), shell);
  // Leave the v2 feed URL usable for previously cached dashboards.
  const route = '    if (url.pathname === "/csa-assets-r3/dashboard-catalogue.mjs" && url.search === "' + oldQuery + '"';
  worker = replace(worker, route, route.replace(oldQuery, query) +
    ' && ["GET","HEAD"].includes(request.method)) return staticResponse(' + JSON.stringify(feed) +
    ', "application/javascript; charset=utf-8", request);\n' + route);
  worker = replace(worker, 'return source.replace(hidden,', `return source.replace(/function updateHomeLink\\(\\)\\{[^\\n]+/, "function updateHomeLink(){homeTelegram.href='https://t.me/SuperwinSupport_bot';homeTelegram.target='_blank';homeTelegram.rel='noopener noreferrer';homeTelegram.hidden=false;}").replace(hidden,`);
  worker = replace(worker, '/^\\?period=(month|day)(&order=recent)?$/', '/^\\?period=((month|day)(&order=recent)?|all)$/');
  worker = replace(worker, 'const ttl=lobby?15000:45000,keep=lobby?45000:150000;',
    "const live=u.searchParams.get('order')==='recent',ttl=lobby?15000:live?12000:40000,keep=lobby?45000:live?45000:150000;");
  worker = replace(worker, "if(item.data&&now-item.data.at<keep){if(item.job)ctx.waitUntil(item.job);return response(item.data,'refresh')}",
    `if(lobby&&item.data&&now-item.data.at<keep){if(item.job)ctx.waitUntil(item.job);return response(item.data,'refresh')}`);
  return replace(worker, "if(value)return response(value,'origin');",
    "if(value)return response(value,'origin');\n if(item.data&&now-item.data.at<keep)return response(item.data,'delayed');");
}
