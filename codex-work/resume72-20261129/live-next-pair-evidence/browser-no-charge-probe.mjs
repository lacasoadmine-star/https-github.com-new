// Reserved .invalid origins only. Real Player requests are GET-only media reads.
// config.model is the exact current public model; account and receipts are synthetic.
export async function runZeroChargeProbe({ page }, config) {
  const origin = 'https://superwin-player.apdiy61.workers.dev';
  const isolated = 'https://' + config.slug + '.isolated.invalid';
  const context = page.context();
  const media = await context.newPage();
  const blocked = [], networkErrors = [], mediaReads = [], posts = [];
  const snapshots = [], errors = [];
  let account = { authenticated: true, currency: 'ETB', sessionGuard: 'a'.repeat(64),
    balance: '1000.00', game: config.model, round: null, blockedByActiveGame: null };
  let pendingRoute = null;
  const cache = new Map();
  const key = 'zplay.fresh.20261114.' + config.model.id;
  const reject = r => r.fulfill({ status: 503, contentType: 'application/json',
    body: JSON.stringify({ detail: 'HOUSE_RESERVE_INSUFFICIENT' }) });
  function receipt(body) {
    const grid = config.model.id === 'fresh_multihot10'
      ? [['seven','bell','grape','watermelon','lemon'],['plum','orange','cherry','seven','bell'],['grape','watermelon','lemon','plum','orange']]
      : [['j','q','k'],['a','zebra','elephant'],['tiger','lion','smartsoft']];
    return { gameId: config.model.id, roundId: '11111111-2222-4333-8444-555555555555',
      bet: body.bet, currency: 'ETB', isFree: false, grid, wheelMultiplier: 1,
      winLines: [], finalWin: '0.00', balanceAfter: '999.00',
      mathVersion: body.mathVersion, engineVersion: body.engineVersion, mathSha256: body.mathSha256,
      walletReceipt: { currency: 'ETB', balanceBefore: '1000.00', chargedStake: '1.00',
        finalWin: '0.00', balanceAfter: '999.00' } };
  }
  await media.route('**/*', r => {
    if (r.request().method() !== 'GET') { blocked.push({ url: r.request().url(), method: r.request().method() }); return r.abort(); }
    return r.continue();
  });
  await media.goto(origin + '/api/slots/games', { waitUntil: 'domcontentloaded', timeout: 15000 });
  async function readPublic(path) {
    if (!cache.has(path)) cache.set(path, media.evaluate(async path => {
      const response = await fetch(path, { credentials: 'omit', cache: 'no-store' });
      const data = new Uint8Array(await response.arrayBuffer());
      let raw = '';
      for (let i = 0; i < data.length; i += 16384) raw += String.fromCharCode(...data.subarray(i, i + 16384));
      return { status: response.status, contentType: response.headers.get('content-type') || 'application/octet-stream',
        csp: response.headers.get('content-security-policy'), release: response.headers.get('x-zplay-release'),
        body: btoa(raw), bytes: data.length };
    }, path));
    const value = await cache.get(path);
    mediaReads.push({ path, status: value.status, bytes: value.bytes, release: value.release });
    return value;
  }
  await page.unroute('**/*');
  await page.route('**/*', async r => {
    const req = r.request(), url = new URL(req.url());
    if (url.origin !== isolated) {
      blocked.push({ url: req.url(), method: req.method() }); return r.abort();
    }
    if (url.pathname.startsWith('/api/')) {
      if (req.method() === 'GET' && url.pathname === '/api/slots/fresh-state') {
        if (url.searchParams.get('gameId') !== config.model.id) throw Error('WRONG_GAME_STATE');
        snapshots.push({ balance: account.balance, gameId: account.game.id, sessionGuard: account.sessionGuard });
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(account) });
      }
      if (req.method() === 'GET' && url.pathname === '/api/slots/rounds')
        return r.fulfill({ status: 200, contentType: 'application/json', body: '{"items":[]}' });
      if (req.method() === 'POST' && url.pathname === '/api/slots/spin') {
        const body = JSON.parse(req.postData() || '{}');
        if (body.gameId !== config.model.id || body.bet !== '1.00') throw Error('UNEXPECTED_SYNTHETIC_WAGER');
        posts.push({ path: url.pathname, body, synthetic: true });
        if (posts.length === 1) return reject(r);
        if (pendingRoute) throw Error('DUPLICATE_SYNTHETIC_REQUEST');
        pendingRoute = r; return;
      }
      return r.fulfill({ status: 404, contentType: 'application/json', body: '{"detail":"ISOLATED_ROUTE_ONLY"}' });
    }
    if (req.method() !== 'GET') {
      blocked.push({ url: req.url(), method: req.method() }); return r.abort();
    }
    if (config.css && url.pathname.endsWith('/app.css'))
      return r.fulfill({ status: 200, contentType: 'text/css', body: config.css });
    try {
      const asset = await readPublic(url.pathname + url.search);
      const headers = { 'content-type': asset.contentType, 'cache-control': 'no-store' };
      if (asset.csp) headers['content-security-policy'] = asset.csp;
      return r.fulfill({ status: asset.status, headers, body: Buffer.from(asset.body, 'base64') });
    } catch (error) { networkErrors.push({ path: url.pathname, message: error.message }); return r.abort(); }
  });
  await page.addInitScript(() => {
    if (!location.hostname.endsWith('.isolated.invalid')) return;
    localStorage.clear(); sessionStorage.clear();
    window.__qaCanvasText = {};
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...rest) {
      if (/ ETB$/.test(String(text))) window.__qaCanvasText[x + ',' + y] = String(text);
      return original.call(this, text, x, y, ...rest);
    };
  });
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize(config.viewport);
  await page.goto(isolated + config.canonicalPath, { waitUntil: 'networkidle', timeout: 20000 });
  await page.bringToFront();
  await page.waitForFunction(() => document.getElementById('status')?.textContent === '', { timeout: 10000 });
  const isM10 = config.slug === 'mh10';
  async function action(name) {
    if (!isM10) return page.locator('#controls [data-action="' + name + '"]').click();
    const point = await page.evaluate(async ({ name, prefix }) => {
      const { Presentation } = await import(prefix + '/presentation.mjs');
      const { portraitGeometry } = await import(prefix + '/portrait.mjs');
      const b = document.getElementById('game').getBoundingClientRect();
      const g = b.width <= 600 ? portraitGeometry(b.width, b.height) : null;
      const r = Presentation.prototype.hitAreas.call({ geometry: g, model: {} })[name];
      return { x: b.left + (r[0] + r[2] / 2) * b.width / (g ? 390 : 1280),
        y: b.top + (r[1] + r[3] / 2) * b.height / (g ? g.height : 720) };
    }, { name, prefix: config.prefix });
    return page.mouse.click(point.x, point.y);
  }
  const dialog = isM10 ? '#menu' : '#dialog';
  const title = isM10 ? '#menu-title' : '#dialog-title';
  const options = isM10 ? '#menu-body .bets button' : '#dialog-body .choices button';
  const counts = isM10 ? '#menu-body .auto-counts button' : '#dialog-body .choices button';
  const status = () => page.locator('#status').textContent();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const readUI = () => page.evaluate(key => ({
    status: document.getElementById('status').textContent,
    stored: localStorage.getItem(key),
    accountText: document.getElementById('mobile-account')?.textContent || null,
    canvasText: window.__qaCanvasText,
    scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
    viewport: { width: innerWidth, height: innerHeight }
  }), key);
  await action('bet');
  await page.locator(dialog).waitFor({ state: 'visible' });
  const betLevels = await page.locator(options).allTextContents();
  const minimumOk = betLevels[0] === '1.00 ETB' && betLevels.every(s => Number(s.split(' ')[0]) >= 1 && Number(s.split(' ')[0]) <= 40000);
  await page.locator(options).first().click();
  await action('auto');
  await page.locator(dialog).waitFor({ state: 'visible' });
  const autoTitle = await page.locator(title).textContent();
  const defaultCount = await page.locator(counts + (isM10 ? '.active' : '.selected')).textContent();
  await page.locator(counts).filter({ hasText: /^50$/ }).click();
  await pause(250);
  const beforeStartPosts = posts.length;
  const autoScreenshot = (await page.screenshot({ type: 'jpeg', quality: 82 })).toString('base64');
  await page.getByRole('button', { name: 'START PLAY', exact: true }).click();
  await page.waitForFunction(() => /not accepted|declined/.test(document.getElementById('status').textContent), { timeout: 5000 });
  await pause(350);
  const firstRejection = { ui: await readUI(), postCount: posts.length };
  await action('bet');
  await page.locator(dialog).waitFor({ state: 'visible', timeout: 3000 });
  const rejectionReset = true;
  await page.locator('#close').click();
  await action('spin');
  for (let i = 0; !pendingRoute && i < 50; i++) await pause(20);
  if (!pendingRoute) throw Error('DELAYED_REQUEST_NOT_CAPTURED');
  const pendingBefore = await readUI(), delayedPostCount = posts.length;
  await action('spin');
  await pause(250);
  const duplicateSuppressed = posts.length === delayedPostCount;
  const delayed = pendingRoute; pendingRoute = null;
  await reject(delayed);
  await page.waitForFunction(() => /not accepted|declined/.test(document.getElementById('status').textContent), { timeout: 5000 });
  await action('bet');
  await page.locator(dialog).waitFor({ state: 'visible', timeout: 3000 });
  const delayedRejectionReset = { ui: await readUI(), postCount: posts.length };
  await page.locator('#close').click();
  await action('spin');
  for (let i = 0; !pendingRoute && i < 50; i++) await pause(20);
  if (!pendingRoute) throw Error('LATE_RECEIPT_NOT_CAPTURED');
  const originalPending = await page.evaluate(key => localStorage.getItem(key), key);
  account = { ...account, balance: '2500.00' };
  await page.evaluate(key => {
    const saved = localStorage.getItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue: saved, newValue: saved, storageArea: localStorage }));
  }, key);
  await page.waitForFunction(() => Object.values(window.__qaCanvasText).includes('2500.00 ETB') ||
    document.getElementById('mobile-account')?.textContent.includes('2500.00 ETB'), { timeout: 5000 });
  const refreshed = await readUI();
  const late = pendingRoute; pendingRoute = null;
  await late.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(receipt(posts[2].body)) });
  await pause(400);
  const afterLate = await readUI();
  const retainedPending = afterLate.stored === originalPending;
  const freshBalancePreserved = isM10
    ? Object.values(afterLate.canvasText).includes('2500.00 ETB') && !Object.values(afterLate.canvasText).includes('999.00 ETB')
    : afterLate.accountText.includes('2500.00 ETB') && !afterLate.accountText.includes('999.00 ETB');
  const finalScreenshot = (await page.screenshot({ type: 'jpeg', quality: 82 })).toString('base64');
  await media.close();
  return { capturedAt: new Date().toISOString(), game: config.model.id, isolatedOrigin: isolated,
    sourcePrefix: config.prefix, sourceCanonicalPath: config.canonicalPath, exactPublicModelIdentity: {
      mathVersion: config.model.mathVersion, engineVersion: config.model.engineVersion, mathSha256: config.model.mathSha256 },
    viewport: config.viewport, betLevels, minimumOk, autoTitle, defaultCount, beforeStartPosts,
    firstRejection, rejectionReset, pendingBefore, delayedPostCount, duplicateSuppressed, delayedRejectionReset,
    originalPending, refreshed, afterLate, retainedPending, freshBalancePreserved, posts, snapshots,
    productionNonGetSent: 0, blocked, errors, networkErrors, mediaReads, autoScreenshot, finalScreenshot };
}
