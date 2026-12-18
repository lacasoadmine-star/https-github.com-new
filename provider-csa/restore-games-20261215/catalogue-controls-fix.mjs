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
  return { ...modules, 'worker.mjs': worker };
}
