/**
 * Serialized into the existing pinned .invalid browser harness by its owner.
 * One phone ticket and one receipt-driven cascade/window; no public game actions.
 * Helpers and browser surfaces are injected by that harness. No imports or free
 * module bindings may be added: the exported function must remain serializable.
 */
export async function runPopXAnimationProbe({ page, context, mediaPage, report, need, capture, geometry, fixture, snapshot, countPosts }) {
  const origin = 'https://popx-resume72-qa.invalid';
  need(new URL(page.url()).origin === origin && report.productionTransactions === 0, 'ANIMATION_FIXTURE_BOUNDARY');
  need([need, capture, geometry, fixture, snapshot, countPosts].every(value => typeof value === 'function'), 'ANIMATION_PROBE_HELPERS');
  const started = Date.now(), deadline = started + 20000, screenshotStart = report.screenshots.length;
  const probe = report.animationProbe = { schema: 'zplay/popx-phone-animation-probe/v1', pass: false,
    viewport: { width: 390, height: 844 }, productionTransactions: 0, taps: [], captures: [], scenarios: [] };
  let cdp;
  const remaining = (maximum = 5000) => { need(Date.now() < deadline, 'ANIMATION_PROBE_DEADLINE'); return Math.min(maximum, deadline - Date.now()); };
  const wait = (predicate, maximum = 5000) => page.waitForFunction(predicate, null, { timeout: remaining(maximum), polling: 25 });
  const frame = kind => page.evaluate(kind => window.__POPX_NATIVE_ANIMATION_PROBE__.read(kind), kind);
  const frames = (kind, count) => page.evaluate(async ({ kind, count }) => {
    const state = window.__POPX_NATIVE_ANIMATION_PROBE__, result = [state.read(kind)];
    for (let index = 1; index < count; index++) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('ANIMATION_FRAME_TIMEOUT')), 2000);
        requestAnimationFrame(() => { clearTimeout(timer); resolve(); });
      });
      result.push(state.read(kind));
    }
    return result;
  }, { kind, count });
  const shot = async label => {
    need(probe.captures.length < 4, 'ANIMATION_CAPTURE_LIMIT'); remaining();
    await capture(label); probe.captures.push(label);
    need(report.screenshots.length - screenshotStart === probe.captures.length, 'ANIMATION_CAPTURE_ACCOUNTING');
  };
  const touch = async (selector, purpose, allowDisabled = false) => {
    remaining();
    const target = await page.locator(selector).evaluate((node, allowDisabled) => {
      const rect = node.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, width: rect.width, height: rect.height,
        visible: x >= 0 && y >= 0 && x < innerWidth && y < innerHeight,
        hit: !!hit && (hit === node || node.contains(hit)), enabled: allowDisabled || !node.disabled };
    }, allowDisabled);
    need(target.width > 0 && target.height > 0 && target.visible && (target.hit || allowDisabled) && target.enabled, 'ANIMATION_TOUCH_HITBOX:' + purpose);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: target.x, y: target.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    probe.taps.push({ selector, purpose, x: target.x, y: target.y, buttonHit: target.hit, disabledRetap: allowDisabled });
  };
  const changed = (samples, name) => {
    need(samples.length >= 2 && new Set(samples.map(sample => sample.hash)).size > 1, name + '_PIXELS_STATIC');
    need(samples.at(-1).native.frameCount > samples[0].native.frameCount, name + '_RENDER_CLOCK_STATIC');
    need(samples.every(sample => sample.native.active && sample.native.events === samples[0].native.events), name + '_EVENT_RESTARTED');
  };
  try {
    need(countPosts() === 0 && (await fixture('diagnostics')).fixtureCalls === 0, 'ANIMATION_REQUIRES_FRESH_FIXTURE');
    const before = await snapshot();
    need(before.connected && before.snapshot.wallet.balance === '100.00' && before.snapshot.round.phase === 'betting'
      && before.snapshot.tickets.length === 0 && before.panels[0].draft.stake === '1.00', 'ANIMATION_INITIAL_STATE');
    await page.setViewportSize({ width: 390, height: 844 });
    cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    await page.bringToFront();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.evaluate(() => {
      if (window.__POPX_NATIVE_ANIMATION_PROBE__) throw Error('ANIMATION_PROBE_ALREADY_INSTALLED');
      const app = window.__POPX_QA__, renderer = app?.renderer;
      if (typeof renderer?.nativeDiagnostics !== 'function' || typeof renderer.animationSet?.diagnostics !== 'function') throw Error('ANIMATION_DIAGNOSTICS_REQUIRED');
      const read = (kind = 'grid') => {
        const native = renderer.nativeDiagnostics();
        if (typeof native.active !== 'boolean' || !Number.isSafeInteger(native.frameCount) || native.frameCount < 0
          || !Number.isSafeInteger(native.events) || native.events < 0 || !Array.isArray(native.lastClips)
          || native.lastClips.some(name => typeof name !== 'string')) throw Error('ANIMATION_DIAGNOSTICS_SHAPE');
        const bounds = renderer.bounds, ratio = renderer.pixelRatio, canvas = renderer.canvas;
        const box = kind === 'footer' ? renderer.layout.front.find(layer => layer.sprite === 'ui-Frame') : renderer.layout.grid;
        if (!bounds || !box || !(ratio > 0) || canvas !== document.querySelector('.popx-canvas')) throw Error('ANIMATION_CANVAS_GEOMETRY');
        const x = Math.max(0, Math.floor((bounds.x + box.x * bounds.scale) * ratio));
        const y = Math.max(0, Math.floor((bounds.y + box.y * bounds.scale) * ratio));
        const right = Math.min(canvas.width, Math.ceil((bounds.x + (box.x + box.w) * bounds.scale) * ratio));
        const bottom = Math.min(canvas.height, Math.ceil((bounds.y + (box.y + box.h) * bounds.scale) * ratio));
        if (right <= x || bottom <= y) throw Error('ANIMATION_SAMPLE_BOUNDS');
        // The grid crop excludes clocks, readouts, logo and footer, so a changing
        // hash here witnesses board pixels rather than a changing time label.
        const pixels = canvas.getContext('2d').getImageData(x, y, right - x, bottom - y).data;
        let hash = 2166136261, painted = 0;
        for (let index = 0; index < pixels.length; index++) {
          hash = Math.imul(hash ^ pixels[index], 16777619);
          if (index % 4 === 3 && pixels[index]) painted++;
        }
        return { at: performance.now(), kind, hash: (hash >>> 0).toString(16).padStart(8, '0'), paintedPixels: painted,
          crop: { x, y, width: right - x, height: bottom - y }, native,
          animationSet: renderer.animationSet.diagnostics() };
      };
      const state = { read, blur: [] };
      state.onBlur = () => state.blur.push({ at: performance.now(), rendererActive: renderer.active,
        audioSuspended: app.audio.playbackSuspended, audioNodes: app.audio.nodes.size,
        autoplay: [app.autoplay.snapshot(1).running, app.autoplay.snapshot(2).running], frame: read('footer') });
      window.__POPX_NATIVE_ANIMATION_PROBE__ = state;
      window.addEventListener('blur', state.onBlur);
    });
    const phone = await geometry(), ready = await frame('grid');
    need(phone.viewport.width === 390 && phone.viewport.height === 844 && !phone.overflow
      && phone.rendererCanvasMatchesBoard && ready.paintedPixels > 1000 && ready.native.active, 'ANIMATION_PHONE_READY');
    report.views.push(phone); probe.ready = ready;
    await shot('native-ready-390');

    const ticketButton = '[data-slot="1"] [data-ticket-action]';
    await touch(ticketButton, 'place-one-ticket');
    await wait(() => window.__POPX_QA__.client.snapshot().panels[0].ticket?.status === 'queued'
      && !window.__POPX_QA__.client.snapshot().panels[0].pending);
    const queued = await snapshot();
    need(countPosts() === 1 && queued.snapshot.wallet.balance === '99.00' && queued.snapshot.tickets.length === 1
      && queued.panels[0].ticket.stake === '1.00' && !queued.panels[1].ticket, 'ANIMATION_PHONE_BET_RECEIPT');
    await fixture('running'); await page.evaluate(() => window.__POPX_QA__.refresh());
    await fixture('cascade');
    probe.cascade = await page.evaluate(async () => {
      await window.__POPX_QA__.refresh();
      const app = window.__POPX_QA__, round = app.client.snapshot().snapshot.round;
      return { moves: app.renderer.motion?.moves.length ?? 0, removed: app.renderer.motion?.removed.length ?? 0,
        receiptMoves: round.transition?.survivorMoves.length ?? 0, receiptRemoved: round.transition?.removedPositions.length ?? 0,
        multiplier: round.multiplier_bps, version: round.version, frame: window.__POPX_NATIVE_ANIMATION_PROBE__.read('grid') };
    });
    need(probe.cascade.moves === 24 && probe.cascade.removed === 6 && probe.cascade.receiptMoves === 24
      && probe.cascade.receiptRemoved === 6 && probe.cascade.multiplier === 20000, 'ANIMATION_AUTHORITATIVE_CASCADE');
    need(probe.cascade.frame.native.events > ready.native.events
      && probe.cascade.frame.native.lastClips.some(name => /Drop|Explosion|Pulse|bounce/.test(name)), 'ANIMATION_NATIVE_CLIPS_NOT_USED');
    probe.motionFrames = await frames('grid', 6); changed(probe.motionFrames, 'ANIMATION_CASCADE');
    await shot('native-motion-390');
    await wait(() => window.__POPX_QA__.renderer.motion === null, 2500);
    probe.settled = await frame('grid');
    const settled = await snapshot();
    need(settled.snapshot.round.multiplier_bps === 20000 && settled.snapshot.wallet.balance === '99.00'
      && settled.snapshot.round.transition.survivorMoves.length === 24 && countPosts() === 1, 'ANIMATION_SETTLED_RECEIPT_CHANGED');
    await shot('native-settled-390');
    // Repeated fresh GETs must not mint presentation events or restart cues.
    await page.evaluate(async () => { await window.__POPX_QA__.refresh(); await window.__POPX_QA__.refresh(); });
    probe.duplicateSnapshot = await frame('grid');
    need(probe.duplicateSnapshot.native.events === probe.settled.native.events && countPosts() === 1, 'ANIMATION_DUPLICATE_SNAPSHOT_REPLAY');
    probe.scenarios.push('phone-touch-bet-and-native-authoritative-cascade');

    const windowBefore = await snapshot();
    await fixture('cashoutWindow', { durationMs: 2000 }); await page.evaluate(() => window.__POPX_QA__.refresh());
    const windowView = await snapshot(), windowRound = windowView.snapshot.round;
    need(windowRound.phase === 'running' && windowRound.cashout_window.closes_at - windowRound.cashout_window.opens_at === 2000
      && windowView.snapshot.wallet.balance === '99.00'
      && JSON.stringify(windowView.panels[0].ticket.allowed_actions) === JSON.stringify(windowBefore.panels[0].ticket.allowed_actions), 'ANIMATION_EXPLICIT_WINDOW_CONTRACT');
    probe.window = { opensAt: windowRound.cashout_window.opens_at, closesAt: windowRound.cashout_window.closes_at,
      multiplier: windowRound.multiplier_bps, frame: await frame('footer') };
    need(probe.window.frame.native.lastClips.includes('Loader_Frame'), 'ANIMATION_NATIVE_WINDOW_CLIP');
    probe.windowFrames = await frames('footer', 5); changed(probe.windowFrames, 'ANIMATION_WINDOW');
    await shot('native-window-390');
    probe.scenarios.push('explicit-window-native-footer-frames');

    await fixture('behavior', { hold: 'animation-cashout' });
    await touch(ticketButton, 'collect-one-ticket');
    await wait(() => window.__POPX_QA_FIXTURE__.diagnostics().heldResponses.includes('animation-cashout'));
    const accepted = await fixture('diagnostics');
    need(accepted.balance === '101.00' && countPosts() === 2, 'ANIMATION_CASHOUT_ACCEPTED');
    await touch(ticketButton, 'duplicate-collect-while-pending', true);
    need(countPosts() === 2, 'ANIMATION_DUPLICATE_COLLECT_POST');
    // Keep the expected101.00 balance while publishing a newer wallet revision.
    // The held accepted reply is now genuinely older; releasing it must not
    // regress that revision. Numeric balance-regression cases are covered by
    // the existing broader fixture and are not repeated here.
    await fixture('externalBalance', '101.00'); await page.evaluate(() => window.__POPX_QA__.refresh());
    const newer = await snapshot();
    need(newer.snapshot.wallet.balance === '101.00' && newer.snapshot.wallet.revision > accepted.walletRevision, 'ANIMATION_NEWER_WALLET_REVISION');
    await fixture('release', 'animation-cashout');
    await wait(() => !window.__POPX_QA__.client.snapshot().panels[0].pending
      && window.__POPX_QA__.client.snapshot().panels[0].ticket?.status === 'cashed_out');
    const collected = await snapshot(), afterCollect = await fixture('diagnostics');
    need(collected.snapshot.wallet.balance === '101.00' && collected.snapshot.wallet.revision === newer.snapshot.wallet.revision
      && collected.snapshot.revision >= newer.snapshot.revision && collected.panels[0].ticket.payout === '2.00'
      && afterCollect.acceptedCommands === 2 && afterCollect.fixtureCalls === 2 && countPosts() === 2, 'ANIMATION_COLLECT_STALE_OR_DUPLICATE_WRITE');
    probe.cashout = { balance: collected.snapshot.wallet.balance, payout: collected.panels[0].ticket.payout,
      heldReceiptWalletRevision: accepted.walletRevision, newerWalletRevision: newer.snapshot.wallet.revision,
      finalWalletRevision: collected.snapshot.wallet.revision, acceptedCommands: afterCollect.acceptedCommands, posts: countPosts() };
    probe.scenarios.push('phone-collect-deduplicates-and-preserves-newer-wallet-revision');

    await mediaPage.bringToFront();
    await wait(() => window.__POPX_NATIVE_ANIMATION_PROBE__.blur.length > 0);
    probe.blur = await page.evaluate(() => window.__POPX_NATIVE_ANIMATION_PROBE__.blur);
    const blur = probe.blur.at(-1);
    need(blur.rendererActive === false && blur.frame.native.active === false && blur.audioSuspended === true
      && blur.audioNodes === 0 && blur.autoplay.every(value => value === false), 'ANIMATION_BLUR_NOT_IMMEDIATE');
    await page.waitForTimeout(150);
    probe.paused = await frame('footer');
    need(probe.paused.native.active === false && probe.paused.native.frameCount === blur.frame.native.frameCount
      && probe.paused.native.events === blur.frame.native.events && probe.paused.hash === blur.frame.hash
      && countPosts() === 2, 'ANIMATION_CONTINUED_AFTER_BLUR');
    probe.scenarios.push('actual-blur-freezes-native-frames-and-audio-without-commands');
    const final = await fixture('diagnostics');
    const posts = report.fixtureRequests.filter(request => request.method === 'POST');
    need(final.productionTransactions === 0 && final.balance === '101.00' && final.fixtureCalls === 2
      && final.heldResponses.length === 0 && posts.length === 2
      && posts.every(request => request.path === '/qa/action' && request.slot === 1)
      && posts[0].action === 'place' && posts[1].action === 'cashout'
      && new Set(posts.map(request => request.request_id)).size === 2, 'ANIMATION_FINAL_TRANSACTION_BOUNDARY');
    need(report.failures.length === 0 && !report.blocked.some(request => !['GET', 'HEAD'].includes(request.method)), 'ANIMATION_RESOURCE_FAILURE');
    report.fixture = final; report.mode = 'mobile-native-animation';
    for (const name of probe.scenarios) report.scenarios.push({ name, passed: true });
    probe.pass = true;
    return probe;
  } catch (error) {
    probe.error = error.message; throw error;
  } finally {
    probe.elapsedMs = Date.now() - started;
    try { if (!page.isClosed()) await page.evaluate(() => {
      const state = window.__POPX_NATIVE_ANIMATION_PROBE__;
      if (state) window.removeEventListener('blur', state.onBlur);
      delete window.__POPX_NATIVE_ANIMATION_PROBE__;
    }); } catch { /* The harness still closes its isolated context. */ }
    try { await cdp?.detach(); } catch { /* A closed context already released it. */ }
  }
}
