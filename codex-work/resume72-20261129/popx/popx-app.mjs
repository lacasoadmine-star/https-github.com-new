import { createPopXClient } from './shared-round-client.mjs';
import { createPopXTransport } from './shared-round-transport.mjs';
import { minor, fail } from './shared-round-contract.mjs';
import { loadPopXMedia } from './popx-media.mjs';
import { PopXRenderer } from './popx-renderer.mjs';
import { PopXAudio } from './popx-audio.mjs';
import { createPopXAutoplay } from './popx-autoplay.mjs';
import { drawNativeSprite } from './popx-media.mjs';
import { ticketButton, multiplierText, autoplayCost } from './popx-presentation.mjs';
import { MachineLifecycle } from '../../native72-20261119/changes/dedicated-resume/shared/lifecycle.mjs';

const units = amount => `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
const el = (root, selector) => root.querySelector(selector);
const text = (root, selector, value) => { const node = el(root, selector); if (node) node.textContent = value; };
const panelsHTML = [1, 2].map(slot => `<section class="popx-ticket" data-slot="${slot}" aria-label="Ticket ${slot}">
  <div class="popx-ticket-top"><label class="popx-auto"><input type="checkbox" data-auto-check><span class="popx-toggle"></span>Auto cashout</label><label class="popx-auto-value"><span class="sr-only">Auto cashout multiplier</span><input data-auto-value type="text" inputmode="decimal" value="1.10" aria-label="Ticket ${slot} auto cashout multiplier"><span>x</span></label><button type="button" class="popx-repeat" data-repeat aria-label="Ticket ${slot} autoplay settings">⟳</button></div>
  <div class="popx-ticket-body"><div class="popx-stakes"><div class="popx-stake-step"><button type="button" data-step="-1" aria-label="Decrease ticket ${slot} stake">−</button><input data-stake inputmode="decimal" aria-label="Ticket ${slot} stake" value="" autocomplete="off"><button type="button" data-step="1" aria-label="Increase ticket ${slot} stake">+</button></div><div class="popx-presets" aria-label="Ticket ${slot} stake presets"></div></div>
  <button type="button" class="popx-bet" data-ticket-action disabled><strong data-ticket-amount></strong><span data-ticket-label>Bet</span></button></div><p class="popx-ticket-status" data-ticket-status aria-live="polite"></p>
</section>`).join('');

const shell = `<div class="popx-shell"><section class="popx-game" aria-label="PopX">
  <header class="popx-header"><canvas class="popx-logo" data-logo aria-label="PopX"></canvas><div class="popx-header-actions"><output class="popx-balance" aria-label="Player balance"><span>ETB</span> <strong data-balance>—</strong></output><button class="popx-icon" data-menu aria-label="Open game menu" aria-expanded="false">☰</button><a class="popx-icon popx-exit" href="/" aria-label="Return to lobby">↪</a></div></header>
  <div class="popx-history" data-history aria-label="Recent rounds"></div>
  <div class="popx-stage"><canvas class="popx-canvas" aria-label="Shared PopX board: six columns, five rows"></canvas><div class="popx-round-overlay" data-round-overlay hidden><strong data-countdown></strong><span data-round-message></span></div><p class="popx-main-status" data-main-status role="status">Loading PopX…</p><div class="popx-round-meta"><span data-round-id></span><span data-bet-count></span></div></div>
  <div class="popx-tickets">${panelsHTML}</div>
  </section><aside class="popx-social" aria-label="Round information"><nav class="popx-social-tabs"><button type="button" data-tab="players" aria-selected="true">Players</button><button type="button" data-tab="rounds" aria-selected="false">Rounds</button><button type="button" data-tab="top" aria-selected="false">Top</button></nav><div class="popx-social-content" data-social></div></aside>
  <div class="popx-menu" data-game-menu hidden><label>Music<input type="checkbox" data-music></label><label>Sounds<input type="checkbox" data-sounds></label><button type="button" data-dialog="bets">My bets</button><button type="button" data-dialog="how">How to play</button><button type="button" data-dialog="limits">Game limits</button><button type="button" data-dialog="rules">Rules</button></div>
  <dialog class="popx-dialog"><header><h2 data-dialog-title></h2><button type="button" data-close-dialog aria-label="Close">×</button></header><div data-dialog-content></div></dialog>
</div>`;

function normalizeStake(value) {
  if (!/^\d{1,13}(?:\.\d{0,2})?$/.test(String(value))) throw fail('POPX_STAKE_OUT_OF_RANGE');
  const [whole, fraction = ''] = String(value).split('.'); return `${BigInt(whole)}.${fraction.padEnd(2, '0')}`;
}
function autoBps(value) {
  const normalized = normalizeStake(value); return Number(minor(normalized)) * 100;
}
function message(error) {
  const code = error?.code ?? error;
  if (code === 'POPX_SIGN_IN_REQUIRED' || code === 'AUTH_REQUIRED') return 'Sign in to your ZPLAY account to play.';
  if (code === 'GAME_RELEASE_NOT_READY' || code === 'POPX_SHARED_ROUND_CAPABILITY_REQUIRED') return 'PopX is not available yet.';
  if (/STORAGE|JOURNAL/.test(code ?? '')) return 'Keep this page open. Your request needs to be checked before another bet.';
  if (/TIMEOUT|PENDING|REQUEST_FAILED/.test(code ?? '')) return 'Waiting for confirmation. Check the same request to continue.';
  if (/STAKE/.test(code ?? '')) return 'Choose a stake within the game limits.';
  if (/AUTO_CASHOUT/.test(code ?? '')) return 'Choose an auto cashout value within the game limits.';
  if (code === 'BET_WINDOW_CLOSED') return 'Betting for this round has closed.';
  if (code === 'POPX_AUTOPLAY_STOPPED') return 'Autoplay stopped.';
  if (/ART|SPRITE|SYMBOL|MEDIA|IMAGE|FONT/.test(code ?? '')) return 'Game artwork could not be loaded. Please retry.';
  return 'The action could not be confirmed. Check your connection and try again.';
}

/** Mount only with the installed host's explicit model/endpoints and native art.
 * Tests inject a .invalid transport; this function never creates a demo wallet. */
export async function mountPopX({ root, host, manifest, media: suppliedMedia, transport: suppliedTransport, storage = globalThis.localStorage, fetcher = globalThis.fetch } = {}) {
  if (!root || !host?.model || typeof host.assetBaseURL !== 'string') throw fail('POPX_INSTALLED_HOST_REQUIRED');
  root.classList.add('popx-root');
  root.innerHTML = shell; const outer = el(root, '.popx-shell'), canvas = el(root, '.popx-canvas'), stage = el(root, '.popx-stage');
  const removers = [], recentRounds = [], seenRounds = new Set(); let current = null, autoplay = null, disposed = false, frame = 0, polling = false, lastSnapshotAt = performance.now(), selectedTab = 'players';
  const on = (target, event, listener) => { target.addEventListener(event, listener); removers.push(() => target.removeEventListener(event, listener)); };
  const media = suppliedMedia ?? await loadPopXMedia(manifest, { baseURL: host.assetBaseURL, fetcher });
  const audio = new PopXAudio(media);
  const preferences = { music: true, sounds: true };
  try { const saved = JSON.parse(storage.getItem('zplay.popx.audio.v1') ?? 'null'); if (saved && typeof saved.music === 'boolean' && typeof saved.sounds === 'boolean') Object.assign(preferences, saved); } catch { /* Audio preferences do not gate the financial journal. */ }
  const background = media.manifest.layout.background;
  function backgroundImage() {
    const name = window.innerWidth < 700 ? background?.portrait ?? background?.desktop : background?.desktop;
    const url = name && media.imageURL(name); if (url) outer.style.backgroundImage = `url("${url}")`;
  }
  if (media.manifest.layout.logo) {
    const logo = el(root, '[data-logo]'), layout = media.manifest.layout.logo;
    logo.width = layout.w; logo.height = layout.h;
    for (const layer of layout.layers) drawNativeSprite(logo.getContext('2d'), media, layer.sprite, layer.x, layer.y, layer.w, layer.h);
  }
  for (const [key, asset] of Object.entries(media.manifest.layout.ui ?? {})) {
    const url = media.imageURL(asset); if (url) outer.style.setProperty(`--popx-${key}`, `url("${url}")`);
  }
  backgroundImage();
  const renderer = new PopXRenderer(canvas, { media, model: host.model, audio, onError: error => { text(root, '[data-main-status]', message(error)); } });
  const lifecycle = new MachineLifecycle(renderer, { hidden: document.hidden, focused: document.hasFocus(), onPause: () => autoplay?.pause() });
  function syncAudio() { audio.setEffectsEnabled(preferences.sounds); audio.setBackgroundEnabled(preferences.music); el(root, '[data-music]').checked = preferences.music; el(root, '[data-sounds]').checked = preferences.sounds; }
  syncAudio();
  function saveAudio() { syncAudio(); try { storage.setItem('zplay.popx.audio.v1', JSON.stringify(preferences)); } catch { /* Nonessential preference. */ } }
  function resize() { const rect = stage.getBoundingClientRect(); if (rect.width > 0 && rect.height > 0) renderer.resize(rect.width, rect.height); backgroundImage(); }
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(stage);
  const transport = suppliedTransport ?? createPopXTransport({ ...host.endpoints, origin: location.origin, fetcher });

  function updateSocial() {
    const target = el(root, '[data-social]'); target.replaceChildren();
    const title = document.createElement('p'); title.className = 'popx-social-summary';
    title.textContent = selectedTab === 'players' ? 'Your tickets' : selectedTab === 'rounds' ? 'Recent rounds' : 'Top results'; target.append(title);
    const list = selectedTab === 'rounds' ? recentRounds : selectedTab === 'players' ? current?.snapshot?.tickets ?? [] : [];
    for (const item of list) {
      const row = document.createElement('div'); row.className = 'popx-social-row';
      const label = document.createElement('span'), value = document.createElement('strong');
      if (selectedTab === 'rounds') { label.textContent = `Round ${item.sequence}`; value.textContent = multiplierText(item.multiplier_bps); }
      else { label.textContent = `Ticket ${item.slot} · ${item.stake} ETB`; value.textContent = item.payout === null ? item.status : `${item.payout} ETB`; }
      row.append(label, value); target.append(row);
    }
    if (!list.length) { const empty = document.createElement('p'); empty.className = 'popx-social-empty'; empty.textContent = selectedTab === 'players' ? 'No tickets in this round.' : 'No results received yet.'; target.append(empty); }
  }
  function observeRound(round) {
    if (!round || round.phase !== 'settled' || seenRounds.has(round.round_id)) return;
    seenRounds.add(round.round_id); recentRounds.unshift({ round_id: round.round_id, sequence: round.sequence, multiplier_bps: round.multiplier_bps }); recentRounds.length = Math.min(30, recentRounds.length);
    const bar = el(root, '[data-history]'); bar.replaceChildren();
    for (const item of recentRounds) { const value = document.createElement('span'); value.textContent = multiplierText(item.multiplier_bps); value.className = item.multiplier_bps === 0 ? 'popx-history-loss' : ''; bar.append(value); }
  }
  function update(view) {
    current = view;
    const snapshot = view.snapshot;
    text(root, '[data-main-status]', view.connected ? '' : message(view.error ?? 'POPX_SIGN_IN_REQUIRED'));
    if (snapshot) {
      text(root, '[data-balance]', snapshot.wallet.balance.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
      text(root, '[data-round-id]', snapshot.round ? `Round ${snapshot.round.sequence}` : '');
      renderer.setSnapshot(snapshot); lastSnapshotAt = performance.now(); observeRound(snapshot.round);
    }
    for (const panel of view.panels) {
      const node = el(root, `[data-slot="${panel.slot}"]`), button = ticketButton(panel);
      text(node, '[data-ticket-label]', button.label); text(node, '[data-ticket-amount]', button.amount ?? '');
      const action = el(node, '[data-ticket-action]'); action.disabled = button.disabled; action.dataset.ticketAction = button.action ?? ''; action.dataset.state = panel.ticket?.status ?? 'empty';
      const occupied = !!panel.pending || ['queued', 'active'].includes(panel.ticket?.status);
      for (const input of node.querySelectorAll('[data-stake],[data-step],[data-auto-check],[data-auto-value],.popx-presets button')) input.disabled = occupied || !view.connected;
      if (panel.draft) {
        if (document.activeElement !== el(node, '[data-stake]')) el(node, '[data-stake]').value = panel.draft.stake;
        el(node, '[data-auto-check]').checked = panel.draft.auto_cashout_bps !== null;
        if (document.activeElement !== el(node, '[data-auto-value]')) el(node, '[data-auto-value]').value = ((panel.draft.auto_cashout_bps ?? snapshot.limits.min_auto_cashout_bps) / 10000).toFixed(2);
        el(node, '.popx-auto-value').hidden = panel.draft.auto_cashout_bps === null;
      }
      text(node, '[data-ticket-status]', panel.error ? message(panel.error) : '');
      if (snapshot) {
        const min = minor(snapshot.limits.min_stake), max = minor(snapshot.limits.max_stake), values = [min, min * 2n > max ? max : min * 2n, min * 5n > max ? max : min * 5n, max];
        const presets = el(node, '.popx-presets');
        if (presets.dataset.policy !== values.join(',')) {
          presets.replaceChildren(); values.forEach((value, index) => { const choice = document.createElement('button'); choice.type = 'button'; choice.dataset.preset = units(value); choice.textContent = index === 3 ? 'Max' : units(value); choice.disabled = occupied || !view.connected; presets.append(choice); }); presets.dataset.policy = values.join(',');
        }
      }
    }
    updateSocial();
    autoplay?.observe(view);
  }
  const client = createPopXClient({ model: host.model, transport, storage, onChange: update,
    onBalance: value => { root.dispatchEvent(new CustomEvent('zplay:authoritative-balance', { bubbles: true, detail: value })); host.onBalance?.(value); } });
  autoplay = createPopXAutoplay({ client, isActive: () => lifecycle.running, onChange: value => {
    const button = el(root, `[data-slot="${value.slot}"] [data-repeat]`); button.dataset.running = String(value.running);
    button.setAttribute('aria-label', `Ticket ${value.slot} autoplay settings${value.running ? ', running' : ''}`);
  } });
  async function invoke(slot, action) {
    try { await audio.unlock(); audio.cue('tap'); const result = await client[action](slot); if (action === 'cashout' && result.disposition === 'accepted') audio.cue('cashout'); }
    catch (error) { text(el(root, `[data-slot="${slot}"]`), '[data-ticket-status]', message(error)); }
  }
  on(root, 'click', event => {
    const button = event.target.closest('button'); if (!button || button.disabled) return;
    void audio.unlock();
    const node = button.closest('[data-slot]'), slot = Number(node?.dataset.slot);
    try {
      if (button.dataset.ticketAction) { void invoke(slot, button.dataset.ticketAction); return; }
      if (button.hasAttribute('data-repeat')) { openAutoplay(slot); return; }
      if (button.hasAttribute('data-autoplay-stake-step')) {
        const form = el(root, '[data-autoplay-form]');
        try {
          const limits = current.snapshot.limits, old = minor(normalizeStake(form.querySelector('[data-autoplay-stake]').value));
          const next = old + BigInt(button.dataset.autoplayStakeStep) * minor(limits.step_stake), min = minor(limits.min_stake), max = minor(limits.max_stake);
          setAutoplayStake(form, units(next < min ? min : next > max ? max : next));
        } catch (error) { text(form, '[data-auto-error]', message(error)); }
        return;
      }
      if (button.hasAttribute('data-autoplay-start')) {
        const form = el(root, '[data-autoplay-form]'), autoSlot = Number(form.dataset.autoplayForm);
        try {
          const settings = { rounds: form.querySelector('[data-round-count]:checked').value === 'infinite' ? null : Number(form.querySelector('[data-round-count]:checked').value) };
          for (const key of ['balance_decrease', 'balance_increase', 'single_win']) settings[key] = form.querySelector(`[data-auto-limit="${key}"]`).checked ? normalizeStake(form.querySelector(`[data-auto-amount="${key}"]`).value) : null;
          setAutoplayStake(form, form.querySelector('[data-autoplay-stake]').value);
          autoplay.configure(autoSlot, settings); autoplay.start(autoSlot); el(root, 'dialog').close();
        } catch (error) { text(form, '[data-auto-error]', message(error)); }
        return;
      }
      if (button.hasAttribute('data-autoplay-stop')) { autoplay.stop(Number(el(root, '[data-autoplay-form]').dataset.autoplayForm)); el(root, 'dialog').close(); return; }
      if (button.dataset.preset) { client.setDraft(slot, { stake: button.dataset.preset }); audio.cue('tap'); return; }
      if (button.dataset.step) {
        const limits = current.snapshot.limits, old = minor(current.panels[slot - 1].draft.stake), next = old + BigInt(button.dataset.step) * minor(limits.step_stake), min = minor(limits.min_stake), max = minor(limits.max_stake);
        client.setDraft(slot, { stake: units(next < min ? min : next > max ? max : next) }); audio.cue('tap'); return;
      }
      if (button.hasAttribute('data-menu')) { const menu = el(root, '[data-game-menu]'); menu.hidden = !menu.hidden; button.setAttribute('aria-expanded', String(!menu.hidden)); }
      if (button.dataset.tab) { selectedTab = button.dataset.tab; for (const tab of root.querySelectorAll('[data-tab]')) tab.setAttribute('aria-selected', String(tab.dataset.tab === selectedTab)); updateSocial(); }
      if (button.dataset.dialog) openDialog(button.dataset.dialog);
      if (button.hasAttribute('data-close-dialog')) el(root, 'dialog').close();
    } catch (error) { if (node) text(node, '[data-ticket-status]', message(error)); }
  });
  function updateAutoplayCosts(form) {
    let stake;
    try { stake = normalizeStake(form.querySelector('[data-autoplay-stake]').value); } catch { /* Incomplete input is a local draft. */ }
    for (const node of form.querySelectorAll('[data-auto-cost]')) {
      const rounds = node.dataset.autoCost === 'infinite' ? null : Number(node.dataset.autoCost);
      node.textContent = rounds === null || !stake ? '--' : `ETB ${autoplayCost(stake, rounds)}`;
      node.title = node.textContent;
      node.setAttribute('aria-label', rounds === null ? 'Unlimited rounds' : `${rounds} bets: ${node.textContent}`);
    }
  }
  function setAutoplayStake(form, value) {
    const stake = normalizeStake(value);
    client.setDraft(Number(form.dataset.autoplayForm), { stake });
    form.querySelector('[data-autoplay-stake]').value = stake;
    updateAutoplayCosts(form); text(form, '[data-auto-error]', '');
  }
  function openAutoplay(slot) {
    const state = autoplay.snapshot(slot), dialog = el(root, 'dialog'), content = el(root, '[data-dialog-content]');
    const stake = current.panels[slot - 1].draft.stake;
    dialog.classList.add('popx-autoplay-dialog');
    text(root, '[data-dialog-title]', 'Autoplay Settings');
    content.innerHTML = `<div class="popx-autoplay-form" data-autoplay-form="${slot}"><div class="popx-autoplay-body"><section class="popx-autoplay-bet"><label class="popx-autoplay-stake-label">Bet amount<span class="popx-stake-step"><button type="button" data-autoplay-stake-step="-1" aria-label="Decrease autoplay stake"${state.running ? ' disabled' : ''}>−</button><input data-autoplay-stake inputmode="decimal" aria-label="Autoplay bet amount" value="${stake}"${state.running ? ' disabled' : ''}><button type="button" data-autoplay-stake-step="1" aria-label="Increase autoplay stake"${state.running ? ' disabled' : ''}>+</button></span></label><div class="popx-round-options">${[10, 25, 50, null].map(count => `<label><input type="radio" name="popx-count" data-round-count value="${count ?? 'infinite'}"${state.settings.rounds === count ? ' checked' : ''}${state.running ? ' disabled' : ''}><span><strong>${count ?? '∞'}</strong><small data-auto-cost="${count ?? 'infinite'}"></small></span></label>`).join('')}</div></section><details><summary>Advanced settings</summary>${[['balance_decrease', 'Stop if balance decreases by'], ['balance_increase', 'Stop if balance increases by'], ['single_win', 'Stop on a single win of']].map(([key, label]) => `<label class="popx-auto-limit"><input type="checkbox" data-auto-limit="${key}"${state.settings[key] !== null ? ' checked' : ''}${state.running ? ' disabled' : ''}><span>${label}</span><input inputmode="decimal" data-auto-amount="${key}" value="${state.settings[key] ?? ''}" placeholder="ETB"${state.running ? ' disabled' : ''}></label>`).join('')}</details><p data-auto-error role="status"></p></div><div class="popx-autoplay-actions"><button type="button" data-autoplay-stop>Stop</button><button type="button" data-autoplay-start${state.running ? ' disabled' : ''}>Start</button></div></div>`;
    updateAutoplayCosts(el(root, '[data-autoplay-form]'));
    dialog.showModal();
  }
  on(root, 'input', event => { if (event.target.hasAttribute('data-autoplay-stake')) updateAutoplayCosts(event.target.closest('[data-autoplay-form]')); });
  on(root, 'change', event => {
    const target = event.target, panel = target.closest('[data-slot]');
    try {
      if (target.hasAttribute('data-autoplay-stake')) {
        const form = target.closest('[data-autoplay-form]');
        try { setAutoplayStake(form, target.value); } catch (error) { text(form, '[data-auto-error]', message(error)); }
        return;
      }
      if (target.hasAttribute('data-music')) { preferences.music = target.checked; saveAudio(); }
      if (target.hasAttribute('data-sounds')) { preferences.sounds = target.checked; saveAudio(); }
      if (!panel) return;
      const slot = Number(panel.dataset.slot);
      if (target.hasAttribute('data-stake')) client.setDraft(slot, { stake: normalizeStake(target.value) });
      if (target.hasAttribute('data-auto-check') || target.hasAttribute('data-auto-value')) client.setDraft(slot, { auto_cashout_bps: el(panel, '[data-auto-check]').checked ? autoBps(el(panel, '[data-auto-value]').value) : null });
    } catch (error) { if (panel) text(panel, '[data-ticket-status]', message(error)); }
  });
  function openDialog(kind) {
    const dialog = el(root, 'dialog'), content = el(root, '[data-dialog-content]'); content.replaceChildren(); el(root, '[data-game-menu]').hidden = true;
    dialog.classList.remove('popx-autoplay-dialog');
    text(root, '[data-dialog-title]', { bets: 'My bets', how: 'How to play', limits: 'Game limits', rules: 'Rules' }[kind]);
    const lines = kind === 'bets' ? (current?.snapshot?.tickets ?? []).map(ticket => `Ticket ${ticket.slot}: ${ticket.stake} ETB · ${ticket.status}${ticket.payout !== null ? ` · ${ticket.payout} ETB` : ''}`) :
      kind === 'limits' && current?.snapshot ? [`Minimum bet: ${current.snapshot.limits.min_stake} ETB`, `Maximum bet: ${current.snapshot.limits.max_stake} ETB`, `Bet step: ${current.snapshot.limits.step_stake} ETB`, `Auto cashout: ${(current.snapshot.limits.min_auto_cashout_bps / 10000).toFixed(2)}x–${(current.snapshot.limits.max_auto_cashout_bps / 10000).toFixed(2)}x`] :
      kind === 'rules' ? host.rules ?? [] : ['Choose your stake in either ticket panel.', 'Press Bet while betting is open. Each accepted ticket belongs to that round.', 'Use Cash out when available, or set Auto cashout before placing your bet.', 'Check an unconfirmed request before placing another bet in that panel.'];
    for (const line of lines.length ? lines : ['No information received yet.']) { const paragraph = document.createElement('p'); paragraph.textContent = line; content.append(paragraph); }
    dialog.showModal();
  }
  on(window, 'blur', () => lifecycle.blur()); on(window, 'focus', () => { lifecycle.focus(document.hidden); if (current?.connected) void refresh(); });
  on(document, 'visibilitychange', () => { lifecycle.visibility(document.hidden); if (!document.hidden && current?.connected) void refresh(); });
  on(window, 'pagehide', () => lifecycle.pageHide()); on(window, 'pageshow', () => lifecycle.pageShow({ hidden: document.hidden, focused: document.hasFocus() }));
  async function refresh() {
    if (polling || disposed || !current?.connected) return; polling = true;
    try { await client.refresh(); } catch (error) { text(root, '[data-main-status]', message(error)); } finally { polling = false; }
  }
  const timer = setInterval(() => { if (lifecycle.running) void refresh(); }, Math.max(250, Math.min(5000, host.pollMs ?? 750)));
  function tick() {
    if (disposed) return;
    const round = current?.snapshot?.round, overlay = el(root, '[data-round-overlay]');
    overlay.hidden = !current?.connected || round?.phase !== 'betting';
    if (!overlay.hidden) {
      const now = current.snapshot.server_now + Math.max(0, performance.now() - lastSnapshotAt), seconds = Math.max(0, Math.ceil(((round.next_event_at ?? now) - now) / 1000));
      text(root, '[data-countdown]', seconds ? String(seconds) : ''); text(root, '[data-round-message]', 'Place your bets');
    }
    frame = requestAnimationFrame(tick);
  }
  resize(); tick();
  try { await client.connect(); } catch (error) { text(root, '[data-main-status]', message(error)); }
  return Object.freeze({ client, renderer, audio, autoplay, lifecycle, media, refresh,
    dispose: async () => { disposed = true; clearInterval(timer); cancelAnimationFrame(frame); resizeObserver.disconnect(); removers.forEach(remove => remove()); autoplay.dispose(); lifecycle.dispose(); renderer.dispose(); client.dispose(); await audio.dispose(); if (!suppliedMedia) media.dispose(); },
  });
}
