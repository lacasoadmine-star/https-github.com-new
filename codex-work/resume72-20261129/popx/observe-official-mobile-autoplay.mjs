// Current public DEMO only. One-invocation mobile readiness and actual AUTO touch; no Bet, Start or Collect action.
export const observeOfficialPopXMobileAutoplay = async ({ page, context }) => {
  const started = Date.now();
  const launch = 'https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?GameCategory=&GameName=PopX&Token=DEMO&PortalName=DEMO&ReturnUrl=https%3A%2F%2Fwww.smartsoftgaming.com%2F';
  const commands = [], actions = [];
  let mobile, p, cd;
  const cleanError = error => String(error?.message || error).split('\n')[0].replace(/Token=[^&\s"]+/gi, 'Token=REDACTED');
  try {
    mobile = await context.browser().newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
      isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
    });
    p = await mobile.newPage();
    cd = await mobile.newCDPSession(p);
    cd.on('Network.webSocketFrameSent', event => {
      try {
        const data = JSON.parse(event.response.payloadData);
        if (/^(PostBet|cashout)$/i.test(data.M || '')) commands.push({ method: data.M, at: new Date().toISOString() });
      } catch {}
    });
    await cd.send('Network.enable');
    await p.goto(launch, { waitUntil: 'domcontentloaded', timeout: 25000 });
    let f;
    const frameDeadline = Date.now() + 15000;
    while (!f && Date.now() < frameDeadline) {
      f = p.frames().find(frame => /\/XGames\/Mobile\/XGames\/PopX\/Board\.aspx/i.test(frame.url()));
      if (!f) await p.waitForTimeout(100);
    }
    if (!f) throw new Error('OBSERVED_NATIVE_MOBILE_FRAME_NOT_FOUND');
    const topURL = new URL(p.url()), frameURL = new URL(f.url());
    if (topURL.hostname !== 'eu-server.ssgportal.com' || topURL.searchParams.get('GameName') !== 'PopX' ||
        topURL.searchParams.get('Token') !== 'DEMO' || topURL.searchParams.get('PortalName') !== 'DEMO' ||
        !frameURL.hostname.endsWith('.ssgportal.com')) throw new Error('PUBLIC_DEMO_REQUIRED');

    const snapshot = () => f.evaluate(() => {
      const button = document.querySelector('#auto-bet-button-0');
      const rect = button?.getBoundingClientRect();
      const hit = rect ? document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) : null;
      return {
        bodyClass: document.body.className,
        viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
          visual: { width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale } },
        balance: document.querySelector('#userBalance')?.innerText?.replace(/\s+/g, ' ').trim(),
        tickets: [0, 1].map(index => ({ index, stake: document.querySelector('#bet-value-' + index)?.value,
          className: document.querySelector('#bet-' + index)?.className,
          autoplay: document.querySelector('#auto-bet-' + index)?.checked === true,
          autoCashout: document.querySelector('#auto-cash-out-' + index)?.checked === true })),
        button: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          pointerEvents: getComputedStyle(button).pointerEvents, disabled: button.disabled } : null,
        hit: { tag: hit?.tagName, id: hit?.id, matches: !!button && !!hit && (hit === button || button.contains(hit)) }
      };
    });

    let ready = true;
    try {
      await f.waitForFunction(() => {
        const button = document.querySelector('#auto-bet-button-0');
        if (!button || button.disabled || getComputedStyle(button).pointerEvents !== 'auto') return false;
        const rect = button.getBoundingClientRect(), hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return rect.width > 0 && rect.height > 0 && (hit === button || button.contains(hit)) &&
          !!document.querySelector('#bet-value-0')?.value &&
          !!document.querySelector('#userBalance')?.innerText?.trim();
      }, null, { timeout: 40000 });
    } catch { ready = false; }

    const before = await snapshot();
    const readyImage = (await p.screenshot({ type: 'jpeg', quality: 84 })).toString('base64');
    if (!ready) return {
      status: 'NATIVE_READINESS_NOT_OBSERVED_WITHIN_BOUND',
      publicDemo: true, checkedAt: new Date().toISOString(), elapsedMs: Date.now() - started,
      nativeFrame: { origin: frameURL.origin, path: frameURL.pathname },
      before, actions, commands, startClicks: 0, betClicks: 0, collectClicks: 0,
      contextWillClose: true,
      screens: [{ name: 'official-mobile-readiness-bound-390x844', jpegBase64: readyImage }],
      limitation: 'A bounded readiness timeout is not proof that the native application never becomes ready.'
    };

    const box = await f.locator('#auto-bet-button-0').boundingBox();
    const parentHit = await p.evaluate(rect => {
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return { tag: hit?.tagName, id: hit?.id, scale: visualViewport.scale };
    }, box);
    const fresh = await snapshot();
    if (!fresh.hit.matches || fresh.button.pointerEvents !== 'auto' || fresh.button.disabled ||
        parentHit.tag !== 'IFRAME' || parentHit.scale !== 1 || fresh.viewport.visual.scale !== 1 ||
        commands.length) throw new Error('FRESH_NATIVE_TOUCH_PREFLIGHT_FAILED');

    const touch = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    actions.push({ type: 'actual-touch-AUTO-open', at: new Date().toISOString(), point: touch });
    await cd.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ ...touch, radiusX: 2, radiusY: 2, force: 1 }]
    });
    await cd.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(300);

    const modal = await f.evaluate(() => {
      const root = document.querySelector('#popup-autoplay');
      const rect = element => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
      const visible = element => {
        let b = element.getBoundingClientRect(), left = b.left, right = b.right, top = b.top, bottom = b.bottom;
        for (let current = element; current; current = current.parentElement) {
          const style = getComputedStyle(current);
          if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
          const r = current.getBoundingClientRect();
          if (/hidden|clip|scroll|auto/.test(style.overflowX)) { left = Math.max(left, r.left); right = Math.min(right, r.right); }
          if (/hidden|clip|scroll|auto/.test(style.overflowY)) { top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); }
          if (current === root) break;
        }
        return right > left && bottom > top;
      };
      const nodes = root ? [root, ...root.querySelectorAll('*')].filter(visible).map(element => {
        const style = getComputedStyle(element);
        return {
          tag: element.tagName, id: element.id, className: typeof element.className === 'string' ? element.className : '',
          rect: rect(element), text: ['BUTTON', 'LABEL', 'SPAN', 'H2', 'H3'].includes(element.tagName)
            ? element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 180) : undefined,
          ariaLabel: element.getAttribute('aria-label'), ariaPressed: element.getAttribute('aria-pressed'),
          ariaSelected: element.getAttribute('aria-selected'),
          dataRounds: element.getAttribute('data-rounds') ?? element.getAttribute('data-count'),
          value: element.tagName === 'INPUT' ? element.value : undefined, type: element.getAttribute('type'),
          style: { background: style.background, color: style.color, fontFamily: style.fontFamily,
            fontSize: style.fontSize, fontWeight: style.fontWeight, lineHeight: style.lineHeight,
            border: style.border, borderRadius: style.borderRadius, padding: style.padding, gap: style.gap,
            boxShadow: style.boxShadow, opacity: style.opacity, overflow: style.overflow }
        };
      }) : [];
      return { open: root?.classList.contains('is-open') === true, nodes };
    });
    const autoImage = (await p.screenshot({ type: 'jpeg', quality: 84 })).toString('base64');
    const after = await snapshot();
    return {
      status: modal.open ? 'MOBILE_NATIVE_AUTO_OPENED_BY_ACTUAL_TOUCH' : 'MOBILE_NATIVE_AUTO_DID_NOT_OPEN',
      checkedAt: new Date().toISOString(), elapsedMs: Date.now() - started,
      publicDemo: true, freshContext: true, contextWillClose: true,
      nativeFrame: { origin: frameURL.origin, path: frameURL.pathname },
      before, after, box, parentHit, modal, actions, commands,
      startClicks: 0, betClicks: 0, collectClicks: 0, amountEdits: 0, roundChoiceClicks: 0,
      screens: [{ name: 'official-mobile-ready-390x844', jpegBase64: readyImage },
        { name: 'official-mobile-autoplay-390x844', jpegBase64: autoImage }]
    };
  } catch (error) {
    return { status: 'MOBILE_OBSERVATION_ERROR_NO_RETRY', error: cleanError(error),
      checkedAt: new Date().toISOString(), elapsedMs: Date.now() - started, actions, commands,
      startClicks: 0, betClicks: 0, collectClicks: 0, contextWillClose: true };
  } finally {
    if (cd) try { await cd.detach(); } catch {}
    if (mobile) await mobile.close();
  }
};
