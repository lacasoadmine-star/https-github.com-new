/** Serialized by prepare-browser-fixture.mjs for Cloudflare Playwright.
 * Only pinned public GETs and a private .invalid receipt fixture are admitted.
 */
export async function runPopXBrowserFixture({ browser }, data, nativeAnimationProbe = null) {
  const need = (ok, message) => { if (!ok) throw Error(message); };
  need(data.origin === 'https://popx-resume72-qa.invalid' && data.productionTransactions === 0, 'FIXTURE_BOUNDARY');
  const started = Date.now(), report = { schema: 'zplay/popx-browser-fixture/v1', sourceOnly: true, checkedAt: new Date().toISOString(), productionTransactions: 0,
    pass: false, sourcePins: data.sourcePins, publicReads: [], fixtureRequests: [], blocked: [], failures: [], views: [], scenarios: [], screenshots: [] };
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = await context.newPage(), mediaPage = await context.newPage(), cache = new Map();
  const publicByURL = new Map(Object.values(data.publicAssets).map(value => [value.url, value]));
  const sha = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), value => value.toString(16).padStart(2, '0')).join('');
  const sourceByPath = new Map(Object.entries(data.sources));
  const json = (route, value) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'cache-control': 'no-store', 'x-local-qa': 'isolated-popx' }, body: JSON.stringify(value) });
  async function publicAsset(pin) {
    if (!cache.has(pin.url)) cache.set(pin.url, (async () => {
      const result = await mediaPage.evaluate(async pin => {
        const response = await fetch(pin.url, { credentials: 'omit', cache: 'no-store', redirect: 'error' });
        if (!response.ok || response.status !== 200) throw Error('PUBLIC_ASSET_HTTP:' + response.status + ':' + pin.file);
        const reader = response.body.getReader(), chunks = []; let size = 0;
        for (;;) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength;
          if (size > pin.bytes) { await reader.cancel(); throw Error('PUBLIC_ASSET_SIZE:' + pin.file); } chunks.push(next.value); }
        if (size !== pin.bytes) throw Error('PUBLIC_ASSET_SIZE:' + pin.file);
        const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), value => value.toString(16).padStart(2, '0')).join('');
        if (hash !== pin.sha256) throw Error('PUBLIC_ASSET_HASH:' + pin.file);
        let binary = ''; for (let at = 0; at < bytes.length; at += 16384) binary += String.fromCharCode(...bytes.subarray(at, at + 16384));
        return { base64: btoa(binary), bytes: size, sha256: hash };
      }, pin);
      const bytes = Buffer.from(result.base64, 'base64'); need(bytes.length === pin.bytes && result.sha256 === pin.sha256, 'PUBLIC_TRANSFER');
      report.publicReads.push({ file: pin.file, bytes: pin.bytes, sha256: pin.sha256, url: pin.url }); return bytes;
    })());
    return cache.get(pin.url);
  }
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method(); let owner;
    try { owner = request.frame().page(); } catch {}
    try {
      if (owner === mediaPage && ['GET', 'HEAD'].includes(method) && publicByURL.has(url.href)) return route.continue();
      if (owner !== page || url.origin !== data.origin) { report.blocked.push({ method, origin: url.origin, path: url.pathname }); return route.abort('blockedbyclient'); }
      if (method === 'GET' && url.pathname === '/favicon.ico') return route.fulfill({ status: 204 });
      if (method === 'GET' && sourceByPath.has(url.pathname)) {
        const source = sourceByPath.get(url.pathname), bytes = Buffer.from(source.body, 'utf8');
        need(bytes.length === source.bytes && await sha(bytes) === source.sha256, 'SOURCE_PIN:' + url.pathname);
        return route.fulfill({ status: 200, contentType: source.type, body: bytes });
      }
      if (method === 'GET' && data.publicAssets[url.pathname]) {
        const pin = data.publicAssets[url.pathname]; return route.fulfill({ status: 200, contentType: pin.type, body: await publicAsset(pin) });
      }
      if (method === 'GET' && url.pathname === '/qa/state') {
        report.fixtureRequests.push({ method, path: url.pathname }); return json(route, await page.evaluate(() => window.__POPX_QA_FIXTURE__.snapshot()));
      }
      if (method === 'POST' && url.pathname === '/qa/action') {
        const body = request.postDataJSON(); report.fixtureRequests.push({ method, path: url.pathname, slot: body.slot, action: body.action, request_id: body.request_id });
        return json(route, await page.evaluate(body => window.__POPX_QA_FIXTURE__.action(body), body));
      }
      report.blocked.push({ method, origin: url.origin, path: url.pathname }); return route.abort('blockedbyclient');
    } catch (error) { report.failures.push({ phase: 'resource', path: url.pathname, error: error.message }); return route.abort('failed'); }
  });
  page.on('pageerror', error => report.failures.push({ phase: 'page', error: error.message }));
  page.setDefaultTimeout(7000);
  const snapshot = () => page.evaluate(() => window.__POPX_QA__.client.snapshot());
  const fixture = (method, value) => page.evaluate(({ method, value }) => window.__POPX_QA_FIXTURE__[method](value), { method, value });
  const wait = expression => page.waitForFunction(expression, null, { timeout: 7000 });
  const capture = async label => { const size = page.viewportSize(); report.screenshots.push({ label, ...size, base64: (await page.screenshot({ type: 'jpeg', quality: 85 })).toString('base64') }); };
  const countPosts = () => report.fixtureRequests.filter(item => item.method === 'POST').length;
  async function geometry() {
    return page.evaluate(() => {
      const rect = node => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
      const canvas = document.querySelector('.popx-canvas'), app = window.__POPX_QA__, pixel = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0; for (let i = 3; i < pixel.length; i += 4) if (pixel[i]) painted++;
      return { viewport: { width: innerWidth, height: innerHeight }, canvas: rect(canvas), rendererCanvasMatchesBoard: app.renderer.canvas === canvas,
        paintedPixels: painted, mediaImages: app.media.images.size, mediaFiles: app.media.bytes.size, boardBounds: app.renderer.bounds,
        overflow: document.documentElement.scrollWidth > innerWidth, buttons: [...document.querySelectorAll('[data-ticket-action]')].map(node => ({ ...rect(node), label: node.textContent.trim(), disabled: node.disabled })) };
    });
  }
  try {
    const first = Object.values(data.publicAssets).find(pin => pin.type === 'image/png' && new URL(pin.url).hostname === 'static.ssg-public.com'); need(first, 'PUBLIC_MEDIA_BOOTSTRAP');
    await mediaPage.goto(first.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.goto(data.origin + data.entryPath, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => window.__POPX_QA__ || window.__POPX_QA_ERROR__, null, { timeout: 80000 });
    const boot = await page.evaluate(() => ({ error: window.__POPX_QA_ERROR__ ?? null, connected: window.__POPX_QA__?.client.snapshot().connected }));
    need(!boot.error && boot.connected, 'APP_START:' + JSON.stringify(boot)); await page.bringToFront();
    const initial = await geometry(); need(initial.rendererCanvasMatchesBoard && initial.paintedPixels > 1000 && initial.buttons.length === 2 && !initial.overflow, 'NATIVE_BOARD_READY');
    report.views.push(initial); if (data.mobilePresentationOnly !== true && data.nativeAnimations !== true) await capture('ready-1280'); need(countPosts() === 0, 'LOAD_PLACED_BET');
    if (data.nativeAnimations === true) {
      need(typeof nativeAnimationProbe === 'function', 'NATIVE_ANIMATION_PROBE_REQUIRED');
      await nativeAnimationProbe({ page, context, mediaPage, report, need, capture, geometry, fixture, snapshot, countPosts });
      report.fixture = await fixture('diagnostics'); report.mode = 'native-animations';
      need(report.fixture.productionTransactions === 0 && report.failures.length === 0 && report.blocked.length === 0, 'NATIVE_ANIMATION_RESOURCE_FAILURE');
      report.pass = true; return report;
    }
    if (data.mobilePresentationOnly === true) {
      await page.setViewportSize({ width: 390, height: 844 }); const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 }); await page.bringToFront();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const phone = await geometry(); need(!phone.overflow, 'PHONE_OVERFLOW'); report.views.push(phone); await capture('ready-390');
      const touch = async locator => { const r = await locator.boundingBox(); need(r && r.width > 0, 'TOUCH_HITBOX');
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
      await touch(page.locator('[data-slot="1"] [data-repeat]')); await page.locator('dialog').waitFor({ state: 'visible' });
      report.mobileAutoplay = await page.locator('dialog').evaluate(node => {
        const r = node.getBoundingClientRect(), start = node.querySelector('[data-autoplay-start]').getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, selected: node.querySelector('[data-round-count]:checked')?.value,
          blur: getComputedStyle(node).backdropFilter, closeBlur: getComputedStyle(node.querySelector('[data-close-dialog]')).backdropFilter,
          start: { x: start.x, y: start.y, width: start.width, height: start.height } };
      });
      const a = report.mobileAutoplay;
      need(a.x === 0 && a.y === 472 && a.width === 390 && a.height === 372 && a.selected === 'infinite', 'NATIVE_PHONE_SHEET');
      need(a.start.x === 203 && a.start.y === 776 && a.start.width === 167 && a.start.height === 48, 'NATIVE_PHONE_START');
      need(a.blur === 'blur(32px)' && a.closeBlur === 'blur(16px)', 'NATIVE_MODAL_GLASS');
      await touch(page.locator('[data-autoplay-stake-step="1"]'));
      need((await page.locator('[data-auto-cost="10"]').textContent()).replace(/\s/g, '').includes('20.00'), 'PHONE_COST');
      await touch(page.locator('[data-autoplay-stake-step="-1"]'));
      await capture('autoplay-390'); await touch(page.locator('[data-close-dialog]'));
      need(countPosts() === 0 && (await snapshot()).snapshot.wallet.balance === '100.00', 'PRESENTATION_ONLY_WAGER');
      await cdp.detach(); report.fixture = await fixture('diagnostics'); report.mode = 'mobile-presentation-only';
      report.scenarios.push({ name: 'native-phone-bottom-sheet-glass-hitbox-and-inert-cost-preview', passed: true });
      need(report.failures.length === 0 && report.blocked.length === 0, 'PRESENTATION_RESOURCE_FAILURE'); report.pass = true; return report;
    }
    await page.locator('[data-slot="1"] [data-repeat]').click();
    await page.locator('dialog').waitFor({ state: 'visible' }); await page.locator('[data-round-count][value="25"]').check();
    need(countPosts() === 0 && !(await snapshot()).panels.some(panel => panel.pending), 'AUTO_OPEN_PLACED_BET');
    await page.locator('[data-close-dialog]').click(); report.scenarios.push({ name: 'autoplay-open-and-choice-inert', passed: true });
    const one = page.locator('[data-slot="1"] [data-ticket-action]'), two = page.locator('[data-slot="2"] [data-ticket-action]');
    await fixture('behavior', { reject: true }); await one.click();
    await wait(() => window.__POPX_QA__.client.snapshot().panels[0].status === 'rejected');
    need((await snapshot()).snapshot.wallet.balance === '100.00' && await one.isEnabled(), 'REJECTION_NOT_RESET');
    report.scenarios.push({ name: 'correlated-refusal-resets-button-no-debit', passed: true });
    await fixture('behavior', { hold: 'place-one' }); await one.click();
    await wait(() => window.__POPX_QA_FIXTURE__.diagnostics().heldResponses.includes('place-one'));
    const b = await one.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.locator('[data-slot="2"] [data-stake]').fill('2.00'); await page.locator('[data-slot="2"] [data-stake]').press('Tab'); await two.click();
    await wait(() => window.__POPX_QA__.client.snapshot().panels[1].ticket?.status === 'queued');
    need(countPosts() === 3 && (await snapshot()).snapshot.wallet.balance === '97.00', 'INDEPENDENT_TICKETS');
    await fixture('release', 'place-one'); await wait(() => !window.__POPX_QA__.client.snapshot().panels.some(panel => panel.pending));
    need((await snapshot()).snapshot.wallet.balance === '97.00', 'OLD_PLACE_RECEIPT_OVERWROTE_BALANCE');
    report.scenarios.push({ name: 'delayed-first-panel-duplicate-taps-second-panel-fresh-balance', passed: true });
    await fixture('ticketActions', { slot: 1, actions: [] }); await fixture('ticketActions', { slot: 2, actions: [] }); await page.evaluate(() => window.__POPX_QA__.refresh());
    need(await one.isDisabled() && await two.isDisabled() && (await one.textContent()).includes('Bet Accepted') && (await two.textContent()).includes('Bet Accepted'), 'CLOSED_NATIVE_WINDOW_PRESENTATION');
    await capture('accepted-1280'); await fixture('ticketActions', { slot: 2, actions: ['cancel'] }); await page.evaluate(() => window.__POPX_QA__.refresh());
    report.scenarios.push({ name: 'accepted-native-window-disables-cancel-and-collect', passed: true });
    await two.click(); await wait(() => window.__POPX_QA__.client.snapshot().panels[1].ticket?.status === 'cancelled');
    need((await snapshot()).snapshot.wallet.balance === '99.00', 'CANCEL_REFUND');
    await fixture('running'); await page.evaluate(() => window.__POPX_QA__.refresh());
    await fixture('cascade'); await page.evaluate(() => window.__POPX_QA__.refresh());
    const motion = await page.evaluate(() => ({ moves: window.__POPX_QA__.renderer.motion?.moves.length ?? 0, removed: window.__POPX_QA__.renderer.motion?.removed.length ?? 0, multiplier: window.__POPX_QA__.client.snapshot().snapshot.round.multiplier_bps }));
    need(motion.moves === 24 && motion.removed === 6 && motion.multiplier === 20000, 'CASCADE_MOTION');
    await capture('cascade-1280'); report.scenarios.push({ name: 'cancel-refund-and-authoritative-cascade-motion', passed: true, motion });
    await fixture('behavior', { hold: 'cashout-one' }); await one.click();
    await wait(() => window.__POPX_QA_FIXTURE__.diagnostics().heldResponses.includes('cashout-one'));
    await fixture('externalBalance', '250.00'); await page.evaluate(() => window.__POPX_QA__.refresh()); await fixture('release', 'cashout-one');
    await wait(() => !window.__POPX_QA__.client.snapshot().panels[0].pending);
    need((await snapshot()).snapshot.wallet.balance === '250.00', 'OLD_CASHOUT_OVERWROTE_BALANCE');
    report.scenarios.push({ name: 'accepted-cashout-cannot-overwrite-newer-wallet', passed: true });
    await fixture('nextRound'); await page.evaluate(() => window.__POPX_QA__.refresh());
    await page.setViewportSize({ width: 390, height: 844 }); const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false }); await page.bringToFront();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const phone = await geometry(); need(!phone.overflow && phone.buttons.every(button => button.width >= 80 && button.height >= 40), 'PHONE_CONTROLS'); report.views.push(phone); await capture('ready-390');
    const touch = async locator => { const r = await locator.boundingBox(); need(r && r.width > 0, 'TOUCH_HITBOX'); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    const phoneControlPosts = countPosts(), originalStake = (await snapshot()).panels[0].draft.stake;
    await touch(page.locator('[data-slot="1"] [data-step="1"]'));
    need((await snapshot()).panels[0].draft.stake !== originalStake, 'PHONE_STAKE_PLUS');
    await touch(page.locator('[data-slot="1"] [data-step="-1"]'));
    need((await snapshot()).panels[0].draft.stake === originalStake, 'PHONE_STAKE_RESTORE');
    await touch(page.locator('[data-menu]'));
    await touch(page.locator('[data-music]')); await touch(page.locator('[data-sounds]'));
    const muted = await page.evaluate(() => ({ music: window.__POPX_QA__.audio.backgroundEnabled, sounds: window.__POPX_QA__.audio.effectsEnabled,
      nodes: window.__POPX_QA__.audio.nodes.size, preferences: JSON.parse(localStorage.getItem('zplay.popx.audio.v1')) }));
    need(!muted.music && !muted.sounds && muted.nodes === 0 && !muted.preferences.music && !muted.preferences.sounds, 'PHONE_AUDIO_SWITCHES_OFF');
    await touch(page.locator('[data-music]')); await touch(page.locator('[data-sounds]'));
    need(await page.evaluate(() => window.__POPX_QA__.audio.backgroundEnabled && window.__POPX_QA__.audio.effectsEnabled), 'PHONE_AUDIO_SWITCHES_RESTORE');
    await capture('settings-390'); await touch(page.locator('[data-menu]'));
    need(countPosts() === phoneControlPosts, 'PHONE_SETTINGS_PLACED_BET');
    report.scenarios.push({ name: 'phone-touch-stake-and-sound-settings-without-wager', passed: true, muted });
    const beforeStart = countPosts(); await touch(page.locator('[data-slot="1"] [data-repeat]'));
    await page.locator('dialog').waitFor({ state: 'visible' });
    const autoPhone = await page.locator('dialog').evaluate(node => {
      const r = node.getBoundingClientRect(), start = node.querySelector('[data-autoplay-start]').getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, selected: node.querySelector('[data-round-count]:checked')?.value,
        start: { x: start.x, y: start.y, width: start.width, height: start.height } };
    });
    need(Math.abs(autoPhone.x) < 0.1 && Math.abs(autoPhone.y - 472) < 0.1 && Math.abs(autoPhone.width - 390) < 0.1 && Math.abs(autoPhone.height - 372) < 0.1, 'PHONE_NATIVE_BOTTOM_SHEET');
    need(autoPhone.selected === 'infinite', 'PHONE_NATIVE_INITIAL_AUTO_SELECTION');
    need(Math.abs(autoPhone.start.x - 203) < 0.1 && Math.abs(autoPhone.start.y - 776) < 0.1 && Math.abs(autoPhone.start.width - 167) < 0.1 && Math.abs(autoPhone.start.height - 48) < 0.1, 'PHONE_NATIVE_START_HITBOX');
    report.mobileAutoplay = autoPhone;
    const autoStakeBefore = await page.locator('[data-autoplay-stake]').inputValue();
    await touch(page.locator('[data-autoplay-stake-step="1"]'));
    need(await page.locator('[data-autoplay-stake]').inputValue() !== autoStakeBefore, 'PHONE_AUTO_STAKE_PLUS');
    need((await page.locator('[data-auto-cost="10"]').textContent()).replace(/\s/g, '').includes('20.00'), 'PHONE_AUTO_COST_PREVIEW');
    await touch(page.locator('[data-autoplay-stake-step="-1"]'));
    need(await page.locator('[data-autoplay-stake]').inputValue() === autoStakeBefore, 'PHONE_AUTO_STAKE_RESTORE');
    need((await page.locator('[data-auto-cost="10"]').textContent()).replace(/\s/g, '').includes('10.00'), 'PHONE_AUTO_COST_RESTORE');
    await capture('autoplay-390'); need(countPosts() === beforeStart, 'PHONE_AUTO_OPEN_WAGER');
    await touch(page.locator('[data-autoplay-start]')); await wait(() => window.__POPX_QA__.client.snapshot().panels[0].ticket?.status === 'queued');
    need(countPosts() === beforeStart + 1, 'START_GATE');
    await page.evaluate(() => { window.__POPX_QA_FOCUS__ = []; window.addEventListener('blur', () => window.__POPX_QA_FOCUS__.push({ type: 'blur', active: window.__POPX_QA__.renderer.active, audioSuspended: window.__POPX_QA__.audio.playbackSuspended, nodes: window.__POPX_QA__.audio.nodes.size, autoplay: window.__POPX_QA__.autoplay.snapshot(1).running })); });
    await mediaPage.bringToFront(); await wait(() => window.__POPX_QA_FOCUS__.some(event => event.type === 'blur'));
    report.lifecycle = await page.evaluate(() => window.__POPX_QA_FOCUS__);
    need(report.lifecycle.some(event => event.active === false && event.audioSuspended === true && event.nodes === 0 && event.autoplay === false), 'BLUR_NOT_SUSPENDED');
    await page.bringToFront(); await page.locator('[data-slot="1"] [data-ticket-action]').click();
    await wait(() => window.__POPX_QA__.client.snapshot().panels[0].ticket?.status === 'cancelled');
    await fixture('nextRound'); await page.evaluate(() => window.__POPX_QA__.refresh());
    need(countPosts() === beforeStart + 2 && !await page.evaluate(() => window.__POPX_QA__.autoplay.snapshot(1).running), 'AUTOPLAY_RESTARTED_AFTER_BLUR');
    await cdp.detach(); report.scenarios.push({ name: 'phone-touch-start-only-autoplay-and-blur-stop', passed: true });
    report.fixture = await fixture('diagnostics'); need(report.fixture.productionTransactions === 0, 'PRODUCTION_TRANSACTION');
    need(report.failures.length === 0 && !report.blocked.some(item => !['GET', 'HEAD'].includes(item.method)), 'BROWSER_FAILURE'); report.pass = true;
  } catch (error) { report.error = error.message; }
  finally {
    report.elapsedMs = Date.now() - started;
    try { if (!page.isClosed()) await page.evaluate(async () => { await window.__POPX_QA__?.dispose(); }); } catch {}
    await context.close(); report.contextClosed = true;
  }
  return report;
}
