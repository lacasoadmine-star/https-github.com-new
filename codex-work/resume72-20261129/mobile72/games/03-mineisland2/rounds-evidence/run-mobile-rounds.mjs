/** Public nonredeemable reference observation only; no Player account or autoplay. */
export default async function observeMineIsland2Rounds({page}) {
  const started = Date.now();
  const result = {schema: 'zplay.mineisland2.public-mobile-rounds/v1',
    startedAt: new Date().toISOString(), viewport: {width: 390, height: 844},
    referenceMode: 'official public DEMO', requestedMaximumAcceptedRounds: 7,
    fixedPlan: 'For each accepted round: PLAY, up to two additional JUMPs while available, then COLLECT. No bonus hunting or autoplay.',
    rounds: [], screenshots: [], transport: [], missingPublicAssets: [],
    acceptedRounds: 0, attemptedPlayTouches: 0, stopReason: null,
    playerActions: 0, paidActions: 0, autoplayStartActions: 0};
  const methods = new Set(['bet', 'makemove', 'cashout']);
  const wireRequests = new Map();
  page.on('websocket', socket => {
    socket.on('framesent', frame => {
      try {
        const data = JSON.parse(String(frame.payload));
        if (!methods.has(String(data.M).toLowerCase())) return;
        const item = {at: new Date().toISOString(), direction: 'request',
          method: data.M, invocationCounter: String(data.I), transport: 'websocket'};
        wireRequests.set(String(data.I), item);
        result.transport.push(item);
      } catch {}
    });
    socket.on('framereceived', frame => {
      try {
        const data = JSON.parse(String(frame.payload));
        const request = wireRequests.get(String(data.I));
        if (!request) return;
        result.transport.push({at: new Date().toISOString(), direction: 'response',
          method: request.method, invocationCounter: String(data.I), transport: 'websocket',
          hasResult: Object.hasOwn(data, 'R'), hasError: Boolean(data.E),
          resultKeys: data.R && typeof data.R === 'object' ? Object.keys(data.R).slice(0, 30) : []});
      } catch {}
    });
  });
  page.on('response', response => {
    try {
      const u = new URL(response.url());
      if (response.status() >= 400 && u.hostname === 'static.ssg-public.com' &&
          u.pathname.includes('MineIsland2')) {
        result.missingPublicAssets.push({url: u.origin + u.pathname,
          status: response.status(), observedDuringNativeLoadingOrActions: true});
      }
    } catch {}
  });
  await page.route('**/*', async route => {
    const request = route.request(), u = new URL(request.url());
    if (u.hostname === 'superwin-player.apdiy61.workers.dev' ||
        (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) &&
          !u.hostname.endsWith('.ssgportal.com'))) return route.abort();
    return route.continue();
  });
  await page.setViewportSize(result.viewport);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    platform: 'Android'});
  await cdp.send('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 1});
  const launcher = 'https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?GameCategory=Games&GameName=MineIsland2&Token=DEMO&PortalName=DEMO&ReturnUrl=https%3A%2F%2Fwww.smartsoftgaming.com&Lang=en';
  result.launcher = launcher;
  await page.goto(launcher, {waitUntil: 'domcontentloaded', timeout: 30000});
  let frame;
  while (Date.now() - started < 30000) {
    frame = page.frames().find(f => f.url().includes('/Mobile/OtherGames/MineIsland2/Board.aspx'));
    if (frame) break;
    await page.waitForTimeout(100);
  }
  if (!frame) throw new Error('Own dedicated mobile DEMO frame did not load');
  result.framePath = new URL(frame.url()).origin + new URL(frame.url()).pathname;
  await frame.waitForFunction(() => typeof gameClass !== 'undefined' &&
    gameClass.kangaroo?.state && /DMO/.test(document.body.innerText) &&
    document.querySelector('.start-button')?.innerText.trim() === 'PLAY', null, {timeout: 25000});

  // Observe the native promises that the real touch handlers invoke. The same
  // original promise is returned unchanged; no game method is invoked by this observer.
  await frame.evaluate(() => {
    const audit = window.__mineRoundObservation = {context: null, invocations: [], sounds: []};
    const scalars = value => value && typeof value === 'object' ? Object.fromEntries(
      Object.entries(value).filter(([k, v]) => !/(?:token|session|client|user|account|auth|password|email|phone|seed|^id$)/i.test(k) &&
        (typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length < 100))).slice(0, 30)) : null;
    const summary = data => {
      if (!data || typeof data !== 'object') return {type: typeof data};
      const out = {keys: Object.keys(data).slice(0, 40)};
      for (const k of ['Message', 'Error', 'Success', 'IsWin', 'BetAmount', 'BetValue',
        'WinAmount', 'Multiplayer', 'Multiplier', 'Coefficient', 'IsPortal', 'HasPortal',
        'IsBoost', 'BoostValue', 'IsGameOver', 'GameFinished', 'Status']) {
        if (['number', 'boolean', 'string'].includes(typeof data[k])) out[k] = data[k];
      }
      if (data.CurrentPosition) out.CurrentPosition = scalars(data.CurrentPosition);
      if (data.PlayerInfo) {
        out.PlayerInfo = {};
        for (const k of ['AvailableAmount', 'CurrencyCode', 'IsDemo']) {
          if (['number', 'boolean', 'string'].includes(typeof data.PlayerInfo[k])) out.PlayerInfo[k] = data.PlayerInfo[k];
        }
      }
      return out;
    };
    for (const method of ['bet', 'makeMove', 'cashout']) {
      const original = window.hub.server[method];
      if (typeof original !== 'function') throw new Error('Expected native hub method absent');
      window.hub.server[method] = function (...args) {
        const entry = {method, at: new Date().toISOString(), context: {...audit.context},
          status: 'sent', stake: method === 'bet' ? Number(args[2]) : undefined};
        audit.invocations.push(entry);
        const nativePromise = Reflect.apply(original, this, args);
        const success = data => {entry.status = 'resolved'; entry.completedAt = new Date().toISOString(); entry.response = summary(data);};
        const failure = error => {entry.status = 'rejected'; entry.completedAt = new Date().toISOString(); entry.error = String(error?.message || error).slice(0, 180);};
        if (typeof nativePromise.done === 'function') nativePromise.done(success).fail(failure);
        else nativePromise.then(success, failure);
        return nativePromise;
      };
    }
    if (window.Howl?.prototype?.play) {
      const seen = new WeakSet(), original = window.Howl.prototype.play;
      window.Howl.prototype.play = function (...args) {
        if (!seen.has(this)) {
          seen.add(this);
          this.on('play', () => audit.sounds.push({at: new Date().toISOString(),
            event: 'native_play', src: this._src, context: {...audit.context}}));
          this.on('end', () => audit.sounds.push({at: new Date().toISOString(),
            event: 'native_end', src: this._src, context: {...audit.context}}));
        }
        return Reflect.apply(original, this, args);
      };
    }
    audit.read = () => {
      const g = gameClass, start = document.querySelector('.start-button'), collect = document.querySelector('.collect-button');
      const visible = e => {if (!e) return false; const r = e.getBoundingClientRect(), s = getComputedStyle(e);
        return r.width > 5 && r.height > 5 && s.visibility !== 'hidden' && s.display !== 'none';};
      const hit = e => {if (!visible(e)) return false; const r = e.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return Boolean(top && (e === top || e.contains(top)));};
      const blocked = e => !e || /disable/.test(e.className);
      const label = start?.innerText.trim();
      return {at: new Date().toISOString(), dmo: /DMO/.test(document.body.innerText),
        mode: document.querySelector('.choosen-text')?.innerText,
        balance: document.querySelector('.balance-amount')?.innerText,
        bet: document.querySelector('.bet-amount')?.innerText, label,
        startClass: start?.className, collectClass: collect?.className,
        collectValue: document.querySelector('.collect-value')?.innerText,
        canStart: label === 'PLAY' && !blocked(start) && hit(start) && !g.betIsActive && !g.isActiveAutoplay,
        canMove: label === 'JUMP' && !blocked(start) && hit(start) && Boolean(g.betIsActive),
        canCollect: visible(collect) && collect.classList.contains('active') && !blocked(collect) && hit(collect) && Boolean(g.betIsActive),
        native: {betIsActive: g.betIsActive, betIsavailable: g.betIsavailable,
          isAvailableMakeMove: g.isAvailableMakeMove, isJumpButton: g.isJumpButton,
          currentPositionIndex: g.currentPositionIndex, currentWinValue: g.currentWinValue,
          isCashout: g.isCashout, isWin: g.isWin, isActiveAutoplay: g.isActiveAutoplay,
          portalAnimationActive: g.portalAnimationActive, isMaxWin: g.isMaxWin},
        animation: {timeScale: g.kangaroo?.state?.timeScale,
          tracks: (g.kangaroo?.state?.tracks || []).filter(Boolean).map(t => ({name: t.animation?.name,
            trackTime: t.trackTime, animationEnd: t.animationEnd, loop: t.loop})).slice(0, 4)}};
    };
  });
  const read = () => frame.evaluate(() => window.__mineRoundObservation.read());
  const waitFor = async (predicate, timeout) => {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      const state = await read();
      if (predicate(state)) return state;
      await page.waitForTimeout(80);
    }
    return null;
  };
  const screenshot = async (name, context) => {
    if (result.screenshots.length >= 5) return;
    result.screenshots.push({name, at: new Date().toISOString(), context,
      base64: (await page.screenshot({type: 'jpeg', quality: 84})).toString('base64')});
  };
  const action = async (round, label, selector, method) => {
    const before = await read();
    if (!before.dmo || before.native.isActiveAutoplay ||
      !(label === 'PLAY' ? before.canStart : label === 'JUMP' ? before.canMove : before.canCollect)) {
      throw new Error(`Native control unavailable before ${label}`);
    }
    await frame.evaluate(context => {window.__mineRoundObservation.context = context;},
      {round: round.ordinal, action: round.actions.length + 1, label});
    const count = await frame.evaluate(() => window.__mineRoundObservation.invocations.length);
    const box = await frame.locator(selector).boundingBox();
    if (!box || box.width < 5 || box.height < 5) throw new Error('Native touch target missing');
    const record = {label, methodExpected: method, before,
      touch: {x: box.x + box.width / 2, y: box.y + box.height / 2, heldMs: 45}};
    round.actions.push(record);
    if (label === 'PLAY') result.attemptedPlayTouches++;
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: record.touch.x, y: record.touch.y}]});
    await page.waitForTimeout(45);
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    const until = Date.now() + 6000;
    let invoked;
    while (Date.now() < until) {
      const entries = await frame.evaluate(n => window.__mineRoundObservation.invocations.slice(n), count);
      invoked = entries.find(e => e.method === method);
      if (invoked && invoked.status !== 'sent') break;
      await page.waitForTimeout(70);
    }
    record.receipt = invoked || null;
    record.during = await read();
    if (!invoked || invoked.status === 'sent') throw new Error(`Uncertain ${label} acceptance; no retry`);
    if (invoked.status === 'rejected' || invoked.response?.Message || invoked.response?.Error) {
      record.outcome = 'native_rejection';
      throw new Error(`Native ${label} rejected; no retry`);
    }
    const response = invoked.response || {};
    const accepted = method === 'cashout' ? Number.isFinite(response.WinAmount) &&
      Number.isFinite(response.PlayerInfo?.AvailableAmount) :
      typeof response.IsWin === 'boolean' && Number.isFinite(response.CurrentPosition?.Index);
    if (!accepted) throw new Error(`Unrecognized ${label} receipt shape; no retry`);
    record.outcome = 'native_response_confirmed';
    if (label === 'PLAY') {result.acceptedRounds++; round.accepted = true;}
    if ((round.ordinal === 1 && label === 'PLAY') || (round.ordinal === 1 && label === 'COLLECT') ||
        (record.during.native.portalAnimationActive && result.screenshots.length < 4)) {
      await screenshot(`round-${round.ordinal}-${label.toLowerCase()}`, record.during);
    }
    return record;
  };
  try {
    result.initial = await read();
    if (!result.initial.dmo || result.initial.balance !== '20,000.00' || Number(result.initial.bet) !== 0.10 ||
        !result.initial.canStart) throw new Error('Fresh free DMO/bet/readiness guard failed');
    for (let ordinal = 1; ordinal <= 7; ordinal++) {
      if (Date.now() - started > 70000) {result.stopReason = 'Time budget reached before another round'; break;}
      const round = {ordinal, accepted: false, actions: []};
      result.rounds.push(round);
      await action(round, 'PLAY', '.start-button', 'bet');
      let state = await waitFor(s => s.canStart || s.canCollect || s.canMove, 8000);
      if (!state) throw new Error('Native animation/action window did not settle; no retry');
      for (let move = 0; move < 2 && !state.canStart; move++) {
        if (!state.canMove) throw new Error('JUMP window unavailable; stopping instead of guessing');
        await action(round, 'JUMP', '.start-button', 'makeMove');
        state = await waitFor(s => s.canStart || s.canCollect || s.canMove, 8000);
        if (!state) throw new Error('JUMP did not settle into a known native window; no retry');
      }
      if (!state.canStart) {
        if (!state.canCollect) throw new Error('COLLECT window unavailable; no retry');
        await action(round, 'COLLECT', '.collect-button', 'cashout');
        state = await waitFor(s => s.canStart, 8000);
        if (!state) throw new Error('Accepted COLLECT has not returned to ready; stop');
        round.terminal = 'collected';
      } else round.terminal = 'native_round_ended_before_collect';
      round.final = state;
    }
    if (!result.stopReason) result.stopReason = 'Seven-round reference cap reached';
  } catch (error) {
    result.stopReason = String(error.message || error);
    result.stoppedOnUncertaintyOrRejection = true;
  }
  result.final = await read();
  result.nativeAudit = await frame.evaluate(() => ({
    invocations: window.__mineRoundObservation.invocations,
    sounds: window.__mineRoundObservation.sounds,
    loadedAudio: window.Howler?._howls.map(h => ({src: h._src, state: h.state(), playing: h.playing()})) || []}));
  await screenshot('final-native-state', result.final);
  result.finishedAt = new Date().toISOString();
  result.elapsedMs = Date.now() - started;
  result.missingPublicAssets = [...new Map(result.missingPublicAssets.map(x => [x.url, x])).values()];
  return result;
}
