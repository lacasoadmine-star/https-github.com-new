// Embedded in the existing catalogue and player shell by live-winners.mjs.
export function createWinnersPanel({ openDetails, publicGame }) {
  const element = node('section', 'csa-winners');
  element.setAttribute('aria-label', 'Top Winners');
  const heading = node('div', 'csa-winner-heading');
  const title = node('h2', 'csa-winner-label');
  const seeAll = button('Top Winners', () => {
    const event = new CustomEvent('sw-open-winners', { detail: element.dataset.period, cancelable: true });
    if (document.dispatchEvent(event)) location.assign('/?view=winners&period=' + element.dataset.period);
  });
  seeAll.className = 'sw-see-winners';
  seeAll.setAttribute('aria-haspopup', 'dialog');
  seeAll.append(node('span', '', 'View all ›'));
  title.append(seeAll);
  heading.append(title);
  const tabs = node('div', 'csa-winner-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Winner period');
  const rail = node('div', 'csa-winner-rail');
  rail.setAttribute('role', 'list');
  const status = node('p', 'csa-winner-status');
  status.setAttribute('role', 'status');
  const retry = node('button', '', 'Refresh');
  retry.type = 'button';
  retry.className = 'csa-winner-refresh';
  const footer = node('div', 'csa-winner-footer');
  footer.append(status, retry);
  element.append(tabs, heading, rail, footer);

  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'short', timeStyle: 'medium' });
  const mover = motion(rail, heading, () => view.refresh());
  let warm = true;
  function render(list, key) {
    const cards = document.createDocumentFragment();
    for (const row of list) {
      const game = publicGame(row.game);
      if (!game) continue;
      const article = node('article', 'csa-winner-entry');
      article.setAttribute('role', 'listitem');
      const card = button('', () => openDetails(game, card));
      card.className = 'csa-winner-card';
      card.dataset.game = game.id;
      const image = node('img');
      image.alt = game.title;
      image.loading = 'lazy';
      image.decoding = 'async';
      image.width = 130;
      image.height = 90;
      image.src = game.landscape || game.cover;
      const copy = node('span', 'csa-winner-copy');
      const price = formatEtb(row.amount_minor);
      const time = node('time', 'csa-winner-time', clock.format(new Date(row.played_at)));
      time.dateTime = row.played_at;
      const id = node('span', 'csa-winner-player', row.player);
      copy.append(id, node('strong', 'csa-winner-amount', price), time);
      card.append(image, copy);
      card.setAttribute('aria-label', 'Open ' + game.title + ' · ' + id.textContent + ' · ' + price);
      article.append(card);
      if (typeof navigator.share === 'function') {
        const share = button('', () => {
          navigator.share({ title: 'Superwin', text: game.title + ' · ' + price + ' · ' + time.textContent + ' GMT+3',
            url: 'https://superwinn.net/?view=winners&period=' + key }).catch(() => {});
        });
        share.setAttribute('aria-label', 'Share payout for ' + game.title);
        share.className = 'csa-share';
        share.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M14 4v5C7 9 4 13 3 20c3-4 6-5 11-5v5l8-8z"/></svg>';
        article.append(share);
      }
      cards.append(article);
    }
    rail.replaceChildren(cards);
    mover.schedule();
    // Warm the other tab once, only after visible results have painted.
    if (list.length && warm && !navigator.connection?.saveData) {
      warm = false;
      requestAnimationFrame(() => {
        if (mover.visible() && element.dataset.period === key) {
          void readWinners(key === 'month' ? 'day' : 'month').catch(() => {});
        }
      });
    }
  }

  const keys = ['month', 'week', 'day'];
  for (const key of keys) {
    const item = button(periods[key].toUpperCase(), () => view.choose(key));
    item.dataset.period = key;
    item.setAttribute('role', 'tab');
    tabs.append(item);
  }
  tabs.addEventListener('keydown', event => {
    const i = keys.indexOf(element.dataset.period);
    const index = { ArrowLeft: (i + keys.length - 1) % keys.length, ArrowRight: (i + 1) % keys.length, Home: 0, End: keys.length - 1 }[event.key];
    if (!Number.isInteger(index)) return;
    event.preventDefault();
    view.choose(keys[index]);
    tabs.children[index].focus();
  });
  const view = watchResults({
    initial: 'month', status, retry, render,
    visible: mover.visible,
    held: () => mover.held() || rail.matches(':active,:focus-within'),
    busy: value => element.setAttribute('aria-busy', String(value)),
    select(key) {
      element.dataset.period = key;
      rail.scrollLeft = 0;
      for (const tab of tabs.children) {
        const selected = tab.dataset.period === key;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
      }
    }
  });
  rail.addEventListener('focusout', () => queueMicrotask(view.flush));
  rail.addEventListener('scrollend', view.flush);
  rail.addEventListener('pointerleave', view.flush);
  return { element, refresh: view.refresh, dispose() { view.dispose(); mover.dispose(); } };
}

export function board(dialog, initial, first) {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const box = el('div', 'sw-board');
  const options = el('div', 'sw-periods');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', 'Leaderboard period');
  const modes = el('div', 'sw-modes');
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', 'Rank by');
  modes.hidden = true;
  let selected;
  for (const [mode, title] of [['winners', 'Top Winners'], ['games', 'Top 7 Games']]) {
    const tab = el('button', '', title);
    tab.type = 'button';
    tab.dataset.mode = mode;
    tab.addEventListener('click', () => view.choose(selected + (mode === 'games' ? '-games' : '')));
    modes.append(tab);
  }
  const card = el('div', 'sw-scorebox');
  const heading = el('h4', '', first ? 'Leaderboard' : 'Top Winners');
  const columns = el('div', 'sw-columns');
  const rows = el('div', 'sw-scroll');
  rows.tabIndex = 0;
  rows.setAttribute('role', 'region');
  rows.setAttribute('aria-label', 'Superwin leaderboard');
  const status = el('p', 'sw-clock', 'Loading results…');
  status.setAttribute('role', 'status');
  const tools = el('div', 'sw-winner-tools');
  const retry = el('button', '', 'Refresh');
  retry.type = 'button';
  retry.hidden = true;
  tools.append(retry);
  card.append(heading, columns, rows);
  const explain = el('p', 'sw-explain');
  box.append(options, modes, card, status, tools, explain);
  dialog.querySelector(first ? 'section > header' : '.sw-offer').after(box);
  const clock = new Intl.DateTimeFormat('en-GB', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Africa/Addis_Ababa' });
  let closed = false, view, touching = false, scrolling = false, release;
  const alive = () => !closed && dialog.open && box.isConnected;
  const onClose = () => { if (!dialog.open) clear(); };
  function clear() {
    closed = true;
    clearTimeout(release);
    view?.dispose();
    dialog.removeEventListener('close', onClose);
  }
  dialog.addEventListener('close', onClose);
  rows.addEventListener('pointerdown', () => { touching = true; });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
    rows.addEventListener(name, () => { touching = false; });
  }
  rows.addEventListener('scroll', () => {
    scrolling = true;
    clearTimeout(release);
    release = setTimeout(() => { scrolling = false; view?.flush(); }, 280);
  }, { passive: true });
  rows.addEventListener('toggle', event => {
    if (!alive() || !event.target.isConnected) return;
    if (event.target.open) {
      for (const peer of rows.querySelectorAll('details[open]')) if (peer !== event.target) peer.open = false;
    } else view?.flush();
  }, true);
  rows.addEventListener('focusout', () => queueMicrotask(() => view?.flush()));
  async function start() {
    retry.hidden = true;
    retry.onclick = null;
    try {
      const [feed, { createPlayForm }] = await Promise.all([
        import('WINNER_FEED_PATH'), import('/csa-assets-r3/preferences.mjs?v=games-touch-20261219-r2')
      ]);
      if (!alive()) return;
      for (const [key, label] of Object.entries(feed.periods)) {
        const item = el('button', '', label);
        item.type = 'button';
        item.dataset.range = key;
        item.addEventListener('click', () => view.choose(key + (card.dataset.games === 'true' && ['week', 'all'].includes(key) ? '-games' : '')));
        options.append(item);
      }
      view = feed.watchResults({
        initial, status, retry, visible: alive,
        busy: value => rows.setAttribute('aria-busy', String(value)),
        held: () => touching || scrolling || !!rows.querySelector('[open]') || rows.matches(':active') ||
          !!rows.querySelector(':focus-visible:not(.sw-scroll)'),
        select(key) {
          rows.scrollTop = 0;
          const games = key.endsWith('-games');
          selected = games ? key.slice(0, -6) : key;
          card.dataset.games = String(games);
          modes.hidden = !['week', 'all'].includes(selected);
          for (const item of modes.children) item.setAttribute('aria-pressed', String(item.dataset.mode === (games ? 'games' : 'winners')));
          const labels = games ? ['#', 'Game', 'Rounds', 'Top payout'] : ['#', 'Player ID', 'Game', 'Paid'];
          columns.replaceChildren(...labels.map(text => el('span', '', text)));
          heading.textContent = key === 'live' ? 'Latest payouts today' :
            (games ? 'Most paid rounds' : first ? 'Leaderboard' : 'Top Winners') + ' · ' + feed.periods[selected];
          explain.textContent = games
            ? 'Ranked by rounds with a payout, including returned stakes. Counts depend on play volume and do not predict future results.'
            : 'Each payout includes the returned stake. Tap a row for the game and time.';
          for (const item of options.children) item.setAttribute('aria-pressed', String(item.dataset.range === selected));
        },
        render(list, key) {
          const games = key.endsWith('-games');
          const fragment = document.createDocumentFragment();
          for (const [i, w] of list.entries()) {
            const row = el('details', 'sw-score'), summary = el('summary', '');
            row.name = 'winner-game';
            const name = w.game.title;
            const price = feed.formatEtb(w.amount_minor);
            const when = clock.format(new Date(w.played_at)) + ' GMT+3';
            summary.append(el('span', i < 3 && key !== 'live' ? 'sw-medal' : '', i + 1),
              el('span', '', games ? name : w.player), el('span', '', games ? w.paid_rounds.toLocaleString('en-US') : name), el('span', '', price));
            const more = el('div', 'sw-more'), label = el('div', '', name);
            if (games) {
              label.append(el('br',''), document.createTextNode('Top payout · ' + w.player + ' · ' + when),
                el('br',''), document.createTextNode('Latest payout · ' + clock.format(new Date(w.last_paid_at)) + ' GMT+3'));
            } else label.append(el('br', ''), document.createTextNode(when));
            more.append(label);
            row.append(summary, more);
            // Only an expanded row owns a form. Dismissing the row invalidates
            // its source so a late launch cannot take over another selection.
            row.addEventListener('toggle', () => {
              if (!row.open) { more.querySelector('form')?.remove(); return; }
              if (!alive() || !row.isConnected || more.querySelector('form')) return;
              const form = createPlayForm(w.game.playPath, 'Play Now', 'sw-board-play');
              form.querySelector('button').setAttribute('aria-label', 'Play Now · ' + name);
              more.append(form);
              row.scrollIntoView({ block: 'nearest' });
            });
            fragment.append(row);
          }
          rows.replaceChildren(fragment);
        }
      });
    } catch {
      if (!alive()) return;
      retry.hidden = false;
      retry.onclick = start;
      status.textContent = 'Results temporarily unavailable.';
    }
  }
  void start();
  return clear;
}

// Stop motion at the finger, keep swipes distinct from tap/click, and pause
// both the timer and background reads while a native sheet covers the cards.
export function motion(rail, heading, refresh) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController(), signal = events.signal;
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'sw-motion';
  heading.append(control);
  let timer, onScreen = false, paused = false, hover = false, start = null, dragged = false;
  const visible = () => !signal.aborted && onScreen && !document.hidden && rail.isConnected &&
    !rail.closest('[hidden]') && !document.querySelector('dialog[open]');
  function schedule() {
    clearTimeout(timer);
    control.hidden = reduce.matches || rail.children.length < 2;
    control.setAttribute('aria-pressed', String(paused));
    control.setAttribute('aria-label', paused ? 'Resume payout cards' : 'Pause payout cards');
    if (!visible() || paused || start || hover || control.hidden || rail.matches(':focus-within')) return;
    timer = setTimeout(() => {
      if (!visible() || rail.children.length < 2) return;
      if (document.querySelector('.drawer,.modal-backdrop')) return schedule();
      const end = rail.scrollWidth - rail.clientWidth;
      if (end < 2) return;
      const step = rail.children[1].offsetLeft - rail.children[0].offsetLeft;
      const reset = rail.scrollLeft >= end - 2;
      rail.scrollTo({ left: reset ? 0 : Math.min(end, rail.scrollLeft + step), behavior: reset ? 'instant' : 'smooth' });
      schedule();
    }, 3500);
  }
  function resume() {
    if (visible()) refresh();
    schedule();
  }
  const observer = new IntersectionObserver(entries => {
    onScreen = entries[entries.length - 1].isIntersecting;
    resume();
  }, {rootMargin: '100px 0px'});
  observer.observe(rail);
  control.addEventListener('click', () => {
    paused = !paused;
    if (paused) rail.scrollTo({ left: rail.scrollLeft, behavior: 'instant' });
    schedule();
  }, {signal});
  rail.addEventListener('pointerdown', e => {
    dragged = false;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    rail.scrollTo({ left: rail.scrollLeft, behavior: 'instant' });
    schedule();
  }, {signal});
  rail.addEventListener('pointermove', e => {
    if (start?.id === e.pointerId && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) dragged = true;
  }, {signal, passive: true});
  rail.addEventListener('click', e => {
    if (dragged && e.detail) { e.preventDefault(); e.stopPropagation(); }
  }, {capture: true, signal});
  for (const event of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(event, e => {
    if (!start || (e.type !== 'blur' && e.pointerId !== start.id)) return;
    if (event === 'pointercancel') dragged = true;
    start = null;
    schedule();
  }, {signal});
  rail.addEventListener('pointerenter', e => { hover = e.pointerType === 'mouse'; schedule(); }, {signal});
  rail.addEventListener('pointerleave', () => { hover = false; schedule(); }, {signal});
  for (const event of ['focusin', 'wheel', 'scrollend']) rail.addEventListener(event, schedule, {signal, passive: true});
  rail.addEventListener('focusout', () => queueMicrotask(schedule), {signal});
  reduce.addEventListener('change', schedule, {signal});
  document.addEventListener('visibilitychange', schedule, {signal});
  document.addEventListener('close', resume, {capture: true, signal});

  return {visible, schedule, held: () => !!start || hover, dispose() {
    events.abort();
    observer.disconnect();
    clearTimeout(timer);
  }};
}
