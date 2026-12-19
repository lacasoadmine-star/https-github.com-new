import { board } from './winner-promotion.mjs';

const dashboardAsset = '/csa-assets-r3/dashboard-catalogue.mjs';
const feedQuery = '?v=top-winners-20261219-r2-feed';
export const feedPath = dashboardAsset + feedQuery;
const dashboardStart = 'const {createLiveHeader,createPromotions,liveWinnersPanel}=(()=>{';
const dashboardRoute = "    if(url.pathname.startsWith('/csa-assets-r3/dashboard-catalogue.mjs'))";
const safeReplace = (source, before, after) => {
  if (source.split(before).length !== 2) throw Error('Unexpected source near ' + before.slice(0, 80));
  return source.replace(before, () => after);
};
const encodeJs = value => JSON.stringify(value).slice(1, -1);

function replaceBlock(source, start, end, replacement) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  if (from < 0 || to <= from || source.lastIndexOf(start) !== from) throw Error('Missing block ' + start);
  return source.slice(0, from) + replacement + source.slice(to);
}

export function dashboardWinners(source, encode = value => value) {
  const patch = (before, after) => safeReplace(source, encode(before), encode(after));
  source = patch(dashboardStart, 'import {formatEtb, periodBucket, readWinners} from ' + JSON.stringify(feedPath) + ';\n' + dashboardStart);
  source = replaceBlock(source, encode('   const amount=BigInt(row.amount_minor)'), encode("   const number=copy.querySelector('strong');"),
    encode("   copy.append(node('strong','csa-winner-amount',formatEtb(row.amount_minor)));\n"));
  source = patch("new Date(Date.now()+10800000).toISOString().slice(0,period==='day'?10:7)", 'periodBucket(wanted)');
  source = replaceBlock(source, encode("   const response=await fetch('/api/csa/winners?period='"), encode('\n   const rows=data.winners'),
    encode('   const data=await readWinners(wanted,wantedOrder);'));
  source = patch("status.textContent=stored?.message||'';", "status.textContent=stored?.message||'Reading recorded payouts…';");
  source = patch("element.dataset.delayed='1';retry.hidden=true;", "element.dataset.delayed='1';retry.hidden=false;");
  source = patch("if(period==='all'){order='biggest';orderPicker.value=order;}",
    "orderPicker.querySelector('[value=recent]').disabled=period==='all';if(period==='all'){order='biggest';orderPicker.value=order;}");
  source = patch("order=orderPicker.value;if(period==='all'&&order==='recent')period='day';void load();", 'order=orderPicker.value;void load();');
  return source;
}

export function gamesWinnersPosition(source) {
  const line = "  root.dataset.collectionMode=fastMode?'fast':'casino';";
  const move = '  if(fastMode){if(discover.firstElementChild!==winners.element)discover.prepend(winners.element);}'
    + 'else if(winners.element.previousElementSibling!==promotions){promotions.after(winners.element);}\n';
  return source.replace(line, () => move + line);
}

const css = '.sw-panel .sw-board .sw-periods button,.sw-panel .sw-board .sw-score summary{min-height:44px}'
  + '.sw-panel .sw-board .sw-winner-tools{display:flex;align-items:center;gap:8px;margin:6px 4px}'
  + '.sw-panel .sw-board .sw-winner-tools select,.sw-panel .sw-board .sw-winner-tools button{min-height:44px;padding:0 10px;border:1px solid #28445b;border-radius:8px;background:#112235;color:#eaf2fb;font:inherit}'
  + '.sw-panel .sw-board .sw-winner-tools [hidden]{display:none}';

function promotionImage(figure, photo, caption) {
  const today = Date.now() + 10800000;
  const dates = [...new Set([today, today - 86400000].map(day => new Date(day).toISOString().slice(0,10)).concat('2026-12-15'))];
  figure.hidden = true;
  const displayDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Africa/Addis_Ababa' });
  function nextImage() {
    const day = dates.shift();
    if (!day) {
      figure.remove();
      return;
    }
    caption.textContent = displayDate.format(new Date(day));
    photo.alt = 'Superwin promotion for ' + caption.textContent;
    photo.src = '/telegram/promotion/' + day + '.jpg';
  }
  photo.addEventListener('error', nextImage);
  photo.addEventListener('load', () => { figure.hidden = false; });
  nextImage();
}

export function promotionsWinners(source, encode = value => value) {
  const markup = '  ' + board.toString().replace('WINNER_FEED_PATH', feedPath) + '\n';
  let next = replaceBlock(source, '  function board(dialog){', '  function sheet(title, content) {', encode(markup));
  const mark = '  document.head.append(style);';
  const end = next.indexOf('function board(dialog,');
  const at = next.lastIndexOf(mark, end);
  if (at < 0) throw Error('Promotion stylesheet insertion point is missing');
  const injection = '  style.textContent+=' + JSON.stringify(css) + ';\n' + mark;
  next = next.slice(0, at) + encode(injection) + next.slice(at + mark.length);
  const imageStart = "    figure.className='sw-promo-dec15';caption.textContent=";
  const imageEnd = '\n    figure.append(photo,caption);';
  return replaceBlock(next, encode(imageStart), encode(imageEnd),
    encode("    figure.className='sw-promo-dec15';\n    (" + promotionImage.toString() + ")(figure,photo,caption);"));
}

export function edgeWinners(modules, browserSource) {
  const baseline = modules['worker.mjs'];
  const endMarker = 'return {createLiveHeader,createPromotions,liveWinnersPanel:createWinnersPanel};})();';
  const start = baseline.indexOf(dashboardStart);
  const end = baseline.indexOf(endMarker, start);
  if (start < 0 || end <= start) throw Error('Embedded dashboard module was not found');
  let worker = baseline.slice(0, start) + dashboardWinners(baseline.slice(start, end), encodeJs) + baseline.slice(end);
  worker = promotionsWinners(worker, encodeJs);
  const aliases = 'const aliases=["Superwin","Superwinn.net","Superwinnbet","Superwin bet","Superwinbet","Superwin games","Superwinn games","Superwin homepage"];';
  worker = safeReplace(worker, aliases, 'const aliases=' + JSON.stringify([
    'Superwin', 'Superwinn.net', 'Superwin.net', 'Superwinnbet', 'Superwin bet',
    'Superwinbet', 'Superwin betting', 'Superwin sport', 'Superwin sports',
    'Superwin games', 'Superwinn games', 'Superwin homepage'
  ]) + ';');
  return { ...modules, 'worker.mjs': finishEdge(worker, browserSource) };
}

export const firstPaint = '<div id="root"><div class="sw-first-paint" role="status">'
  + '<img src="/logo-192x192.png" alt="" width="36" height="36"><span>Superwinn</span></div></div>';

export const firstPaintCss = '<style id="sw-first-paint">'
  + '.sw-first-paint{min-height:100svh;display:flex;align-items:center;justify-content:center;gap:9px;background:#0b0e14;color:#effcf6;font:700 20px/1.2 system-ui,sans-serif}'
  + 'body>.sw-public-guide{display:none}html[data-sw-dashboard] body[data-portal-view="home"]:has(#root .player-header)>.sw-public-guide{display:block}'
  + '#root .tournament-page:not(.management-page) .tournament-card table{display:block;max-height:min(52dvh,540px);overflow:auto;overscroll-behavior:contain;font-variant-numeric:tabular-nums}'
  + '#root .tournament-page:not(.management-page) .tournament-card :is(thead,tbody tr){display:table;width:100%;table-layout:fixed}'
  + '#root .tournament-page:not(.management-page) .tournament-card thead{position:sticky;top:0;background:#102032}'
  + '#root .tournament-page:not(.management-page) .tournament-card :is(td,th){padding:8px 5px;min-height:40px}'
  + '#root .tournament-page:not(.management-page) .tournament-card :is(td,th):last-child{text-align:right}'
  + '</style><noscript><style>.sw-first-paint{min-height:80px}body>.sw-public-guide{display:block;padding:16px}</style></noscript>';

export function finishEdge(worker, browserSource) {
  worker = safeReplace(worker, dashboardRoute, '    if (url.pathname === ' + JSON.stringify(dashboardAsset)
    + ' && url.search === ' + JSON.stringify(feedQuery) + ' && ["GET","HEAD"].includes(request.method)) return staticResponse('
    + JSON.stringify(browserSource) + ', "application/javascript; charset=utf-8", request);\n' + dashboardRoute);
  const renderer = 'async function renderMobileAsset(request,env){';
  worker = safeReplace(worker, renderer, gamesWinnersPosition.toString() + '\n' + renderer);
  const originalReturn = " return new Response(request.method==='HEAD'?null:next,{headers});";
  worker = safeReplace(worker, originalReturn, " return new Response(request.method==='HEAD'?null:enabled?gamesWinnersPosition(next):next,{headers});");
  worker = safeReplace(worker, '    const extra = [\n', '    const extra = [\n      ' + JSON.stringify(firstPaintCss) + ',\n');
  return safeReplace(worker, '    if(!crawled)return rendered;\n    const html=await rendered.text();',
    '    const html=(await rendered.text()).replace(' + JSON.stringify('<div id="root"></div>') + ',' + JSON.stringify(firstPaint) + ');\n'
    + '    if(!crawled)return new Response(html,{headers:rendered.headers,status:rendered.status});');
}
