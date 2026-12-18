const encodeJs = value => JSON.stringify(value).slice(1, -1);

function replaceOne(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Unexpected source near ' + before.slice(0, 90));
  return source.replace(before, () => after);
}

export function dashboardOnePlay(source) {
  const heroPlay = "const play=createPlayForm(g.playPath,'Play · ETB','csa-hero-play');play.querySelector('button').setAttribute('aria-label','Play · ETB · '+g.title);";
  const heroDetails = "const play=button('csa-hero-play','View game',event=>openDetails(g,event.currentTarget));play.setAttribute('aria-label','View '+g.title);";
  return source.replace(heroPlay, () => heroDetails);
}

// The real launch still runs through the native Play form. Restore the existing
// post-login intent for a known guest before initiating a launch request.
function waitForPlayerLogin() {
  let openingLogin = false;
  window.addEventListener('pageshow', () => { openingLogin = false; });
  document.addEventListener('submit', event => {
    const form = event.target;
    if (event.defaultPrevented || !form?.matches?.('form.sw-launch-form') ||
      !document.querySelector('.player-header button.login-button')) return;

    const target = new URL(form.action);
    if (target.origin !== location.origin || target.search || target.hash ||
      !/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(target.pathname) ||
      form.querySelector('input[name=mode]')?.value !== 'real') return;
    if (openingLogin) {
      event.preventDefault();
      return;
    }

    try {
      sessionStorage.setItem('nextwin:pending-play:v1', JSON.stringify({ path: target.pathname }));
    } catch {
      return;
    }
    event.preventDefault();
    openingLogin = true;
    const button = event.submitter || form.querySelector('button[type=submit]');
    if (button) {
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
    }
    const login = new URL('/', location.origin);
    login.searchParams.set('view', 'games');
    login.searchParams.set('return_to', target.pathname);
    location.assign(login.href);
  }, true);
}

const css = [
  '.sw-notice-copy{display:inline-flex;align-items:center;justify-content:center;gap:7px}',
  '#zplay-live-catalog .csa-hero-copy>button.csa-hero-play{cursor:pointer;min-height:40px}',
  '#zplay-game-detail-sheet .sw-launch-form button[aria-busy=true]{font-size:0!important}',
  '#zplay-game-detail-sheet .sw-launch-form button[aria-busy=true]::after{content:"Opening game…";font-size:14px}',
  '#zplay-live-catalog .csa-winner-amount{font-variant-numeric:tabular-nums}',
  '#zplay-live-catalog.csa-r3 .csa-winner-heading .sw-motion{background:transparent}',
  '#zplay-live-catalog.csa-r3 .csa-winner-heading .csa-winner-description[hidden]{display:none}',
  '.sw-panel .sw-board .sw-periods{grid-template-columns:repeat(2,minmax(0,1fr))}',
  '.sw-panel .sw-board .sw-winner-tools:has(button[hidden]){display:none}',
].join('\n');

export function cataloguePageControls(source, encode = value => value) {
  const notice = "header.before(block('div','sw-notice',button('promotions','5% daily cashback','news')));";
  const label = "header.before(block('div','sw-notice','<span class=\"sw-notice-copy\">'+svg('news')+'<span>5% daily cashback</span></span>'));";
  source = replaceOne(source, encode(notice), encode(label));
  const marker = '  const smsField=';
  const hook = '  style.textContent+=' + JSON.stringify(css) + ';\n  (' + waitForPlayerLogin.toString() + ')();\n';
  return replaceOne(source, marker, encode(hook) + marker);
}

export function updateCatalogueControls(modules) {
  let worker = cataloguePageControls(modules['worker.mjs'], encodeJs);
  const start = worker.indexOf('function gamesWinnersPosition(source) {');
  const end = worker.indexOf('async function renderMobileAsset(request,env){', start);
  if (start < 0 || end <= start) throw Error('Dashboard asset handler is missing');
  worker = worker.slice(0, start) + dashboardOnePlay.toString() + '\n' + worker.slice(end);
  worker = replaceOne(worker, 'enabled?gamesWinnersPosition(next):next', 'enabled?dashboardOnePlay(next):next');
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

export function updateStagedCatalogueControls(modules) {
  const oldCss = css.split('\n').slice(0, 5).join('\n');
  const worker = replaceOne(modules['worker.mjs'], encodeJs(JSON.stringify(oldCss)), encodeJs(JSON.stringify(css)));
  return updateWinnerPeriods({ ...modules, 'worker.mjs': worker });
}
