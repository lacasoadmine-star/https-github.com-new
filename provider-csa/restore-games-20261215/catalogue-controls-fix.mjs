import {createHash} from 'node:crypto';

const encodeJs = value => JSON.stringify(value).slice(1, -1);

function replaceOne(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Unexpected source near ' + before.slice(0, 90));
  return source.replace(before, () => after);
}

// The native cover opens the detail sheet. Do not attach another launch
// control underneath it. Keep the original featured Play form and its own
// submit, login, retry and pageshow handling in preferences.mjs.
export function dashboardCards(source) {
  const hidden = "const details=card.querySelector('.restored-game-details');if(details)details.hidden=true;";
  return source.replace(hidden, "card.querySelector('.restored-game-details')?.remove();");
}

const css = [
  '.sw-notice-copy{display:inline-flex;align-items:center;justify-content:center;gap:7px}',
  '#zplay-live-catalog .csa-winner-amount{font-variant-numeric:tabular-nums}',
  '#zplay-live-catalog.csa-r3 .csa-winner-heading .sw-motion{background:transparent}',
  '.sw-panel .sw-board .sw-periods{grid-template-columns:repeat(2,minmax(0,1fr))}',
  '.sw-panel .sw-board .sw-winner-tools:has(button[hidden]){display:none}',
  'html[data-sw-dashboard] #zplay-game-detail-sheet[open] .sw-launch-form>.restored-sheet-play{height:46px!important;min-height:46px!important;touch-action:manipulation}',
  '@media(max-width:699px) and (prefers-reduced-motion:no-preference){html[data-sw-dashboard] #zplay-game-detail-sheet[open][data-catalog-release]{animation-duration:160ms!important}}',
].join('\n');

const styles = '  style.textContent+=' + JSON.stringify(css) + ';\n';

export function cataloguePageControls(source, encode = value => value) {
  const notice = "header.before(block('div','sw-notice',button('promotions','5% daily cashback','news')));";
  const label = "header.before(block('div','sw-notice','<span class=\"sw-notice-copy\">'+svg('news')+'<span>5% daily cashback</span></span>'));";
  source = replaceOne(source, encode(notice), encode(label));
  const marker = '  const smsField=';
  return replaceOne(source, marker, encode(styles) + marker);
}

export function updateCatalogueControls(modules) {
  let worker = cataloguePageControls(modules['worker.mjs'], encodeJs);
  const start = worker.indexOf('function gamesWinnersPosition(source) {');
  const end = worker.indexOf('async function renderMobileAsset(request,env){', start);
  if (start < 0 || end <= start) throw Error('Dashboard asset handler is missing');
  worker = worker.slice(0, start) + dashboardCards.toString() + '\n' + worker.slice(end);
  worker = replaceOne(worker, 'enabled?gamesWinnersPosition(next):next', 'enabled?dashboardCards(next):next');
  return updateWinnerPeriods({ ...modules, 'worker.mjs': worker });
}

function replaceBinding(source, before, after, encode) {
  return replaceOne(source, encode(before), encode(after));
}

function replaceSection(source, start, end, transform, encode) {
  const from = source.indexOf(encode(start));
  const to = source.indexOf(encode(end), from + start.length);
  if (from < 0 || to <= from) throw Error('Missing section ' + start);
  return source.slice(0, from) + transform(source.slice(from, to), encode) + source.slice(to);
}

export function dashboardPeriods(source, encode = value => value) {
  const changes = [
    ['repeat(3,minmax(0,1fr))', 'repeat(2,minmax(0,1fr))'],
    ["heading.append(node('h2','csa-winner-label','Top Winners'),node('span','csa-winner-description','ETB payouts include any returned stake'));",
      "heading.append(node('h2','csa-winner-label','Top Winners'));heading.title='Includes returned stakes · GMT+3';"],
    ["let period='month',order='biggest',", "let period='month',"],
    ['const key=period+order;', 'const key=period;'],
    ["  const title=order==='recent'?'Recent payouts':'Top Winners';\n  heading.querySelector('h2').textContent=title;heading.querySelector('.csa-winner-description').textContent=(period==='all'?'Largest recorded payouts · ':'')+'Includes returned stakes · GMT+3';\n  element.setAttribute('aria-label',title);\n", ''],
    ['element.dataset.period=period;element.dataset.order=order;', 'element.dataset.period=period;'],
    ["const key=period+':'+order;", 'const key=period;'],
    ['wanted=period,wantedOrder=order,', 'wanted=period,'],
    ['readWinners(wanted,wantedOrder)', 'readWinners(wanted)'],
    ["   if(wantedOrder==='biggest')rows.sort((a,b)=>b.amount_minor-a.amount_minor);\n", ''],
    ["[['month','MONTHLY'],['day','DAILY'],['all','ALL TIME']]", "[['month','MONTHLY'],['day','DAILY']]"],
    ["function selectPeriod(value){period=value;orderPicker.querySelector('[value=recent]').disabled=period==='all';if(period==='all'){order='biggest';orderPicker.value=order;}void load();}", 'function selectPeriod(value){period=value;void load();}'],
    ["const values=['month','day','all'];selectPeriod(event.key==='Home'?'month':event.key==='End'?'all':values[(values.indexOf(period)+(event.key==='ArrowLeft'?2:1))%3]);",
      "selectPeriod(event.key==='Home'?'month':event.key==='End'?'day':period==='month'?'day':'month');"],
  ];
  return replaceSection(changes.reduce((text, [before, after]) => replaceBinding(text, before, after, encode), source),
    ' const orderPicker=node(', ' const footer=node(', () => '', encode);
}

export function promotionPeriods(source, encode = value => value) {
  const changes = [
    ["const tools=el('div','sw-winner-tools'),sort=el('select',''),retry=el('button','','Refresh');",
      "const tools=el('div','sw-winner-tools'),retry=el('button','','Refresh');"],
    ['tools.append(sort,retry);', 'tools.append(retry);'],
    ["let selected='',order='',", "let selected='',"],
    ["const labels={month:'Monthly',day:'Daily',all:'All time'};", "const labels={month:'Monthly',day:'Daily'};"],
    ["const key=selected+':'+order;", 'const key=selected;'],
    ["const wantedOrder=period==='all'?'biggest':sort.value;\n  const key=period+':'+wantedOrder;", 'const key=period;'],
    ['pendingKey=key;selected=period;order=wantedOrder;', 'pendingKey=key;selected=period;'],
    ["  sort.querySelector('[value=recent]').disabled=period==='all';sort.value=order;\n", ''],
    ["heading.textContent=(order==='recent'?'Recent payouts':'Top Winners')+'  ·  '+label;", "heading.textContent='Top Winners  ·  '+label;"],
    ['feed.readWinners(period,wantedOrder)', 'feed.readWinners(period)'],
    [" sort.addEventListener('change',()=>void load(selected));\n", ''],
    ["cache.get(selected+':'+order)", 'cache.get(selected)'],
  ];
  return replaceSection(changes.reduce((text, [before, after]) => replaceBinding(text, before, after, encode), source),
    " sort.setAttribute('aria-label','Order winners');", " retry.type='button';", () => '', encode);
}

export function updateWinnerPeriods(modules) {
  let worker = replaceSection(modules['worker.mjs'], 'function createWinnersPanel({openDetails,publicGame}){',
    'return {createLiveHeader,createPromotions,liveWinnersPanel:createWinnersPanel};})();', dashboardPeriods, encodeJs);
  worker = replaceSection(worker, '  function board(dialog,', '  function sheet(title, content) {', promotionPeriods, encodeJs);
  return { ...modules, 'worker.mjs': worker };
}

// Build offline from the reviewed Dec 19 edge export. Version 52 was
// uploaded but never activated. It also inlined a second createPlayForm.
// Accept only the inspected inputs and emit the same worker for either one.
export function restoreCataloguePlay(modules) {
  const source = modules['worker.mjs'];
  const hash = createHash('sha256').update(source).digest('hex');
  if (![
    'f101b79a193c13891a6970aad8d3e5733a7c568aa01c92c1ae63cb313ec78428',
    '82c7facd44472655bcb7d2098fda9d7c4d0679bfd80e96da4dfa78b3a4e202d7',
  ].includes(hash)) throw Error('Recheck the dashboard export before restoring Play');

  let worker = replaceSection(source, '  style.textContent+=".sw-notice-copy{', '  const smsField=',
    () => encodeJs(styles), encodeJs);
  worker = replaceSection(worker, 'function dashboardOnePlay(source) {', 'async function renderMobileAsset(',
    () => dashboardCards.toString() + '\n', String);
  const marker = " headers.set('x-sw-touch',enabled?'ranked-2':next===src?'native':'r1');\n";
  worker = replaceSection(worker, marker, '\n}', () => marker +
    " return new Response(request.method==='HEAD'?null:enabled?dashboardCards(next):next,{headers});", String);
  return { ...modules, 'worker.mjs': worker };
}
