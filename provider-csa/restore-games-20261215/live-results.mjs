// Shared by the existing dashboard and Promotions. A result is one public,
// settled round. Never combine players by their (non-unique) masked ID.
const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Addis_Ababa', timeStyle: 'medium' });
const number = new Intl.NumberFormat('en-US');
const pending = new Map();
const cache = new Map();
export const periods = { day: 'Daily', week: '7 days', month: 'Monthly', all: 'All time', live: 'Live' };

export function formatEtb(minor) {
  const amount = BigInt(minor);
  const cents = amount % 100n;
  return number.format(amount / 100n) + (cents ? '.' + String(cents).padStart(2, '0') : '') + ' ETB';
}

export function periodBucket(period) {
  if (period === 'all' || period === 'all-games') return 'all';
  return localDate.format(new Date()).slice(0, period === 'month' ? 7 : 10);
}

function valid(row) {
  const game = row?.game;
  return typeof row?.player === 'string' && /^\d{2}\*{4}\d{3}$/.test(row.player)
    && Number.isSafeInteger(row.amount_minor) && row.amount_minor > 0
    && typeof row.played_at === 'string' && Number.isFinite(Date.parse(row.played_at))
    && game?.status === 'available' && typeof game.title === 'string' && game.title.trim() && game.title.length <= 180
    && /^csa_[a-z0-9_-]{1,64}$/.test(game.id)
    && game.playPath === '/games/' + game.id && game.accountPath === game.playPath;
}

function current(key) {
  const entry = cache.get(key);
  if (entry?.bucket === periodBucket(key)) return entry;
  cache.delete(key);
}

export function readWinners(period, order = 'biggest') {
  const games = order === 'games';
  if (!['day', 'week', 'month', 'all'].includes(period) || !(order === 'biggest' ||
    (order === 'recent' && period === 'day') || (games && ['week','all'].includes(period)))) {
    return Promise.reject(Error('Invalid winner period'));
  }
  const key = order === 'recent' ? 'live' : games ? period + '-games' : period;
  const bucket = periodBucket(key);
  const id = key + ':' + bucket;
  const previous = current(key);
  if (previous && Date.now() < previous.expires) return Promise.resolve(previous.data);
  if (pending.has(id)) return pending.get(id);
  const query = new URLSearchParams({ period });
  if (order !== 'biggest') query.set('order', order);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);
  const job = (async () => {
    const response = await fetch('/api/csa/winners?' + query, {
      credentials: 'omit', cache: 'no-store', signal: controller.signal
    });
    if (!response.ok) throw Error('Winners unavailable');
    const data = await response.json();
    if (periodBucket(key) !== bucket || data.currency !== 'ETB' || data.period !== period
      || (data.order || 'biggest') !== order || !Array.isArray(data.winners) || data.winners.length > 10) {
      throw Error('Invalid results');
    }
    const winners = data.winners.filter(valid);
    if (data.winners.length && !winners.length) throw Error('Invalid payouts');
    if (games) {
      if (winners.length > 7 || new Set(winners.map(w => w.game.id)).size !== winners.length ||
          winners.some(w => !Number.isSafeInteger(w.paid_rounds) || w.paid_rounds < 1 ||
            !(Date.parse(w.last_paid_at) >= Date.parse(w.played_at)))) throw Error('Invalid game ranks');
      winners.sort((a,b) => b.paid_rounds - a.paid_rounds);
    } else winners.sort(order === 'recent'
      ? (a, b) => Date.parse(b.played_at) - Date.parse(a.played_at)
      : (a, b) => b.amount_minor - a.amount_minor || Date.parse(b.played_at) - Date.parse(a.played_at));
    const result = { winners, updated_at: data.updated_at, delayed: response.headers?.get('x-sw-feed') === 'delayed' };
    const ttl = result.delayed ? 5000 : key === 'live' ? 15000 : 45000;
    cache.set(key, { bucket, data: result, expires: Date.now() + ttl });
    return result;
  })().finally(() => {
    clearTimeout(timeout);
    pending.delete(id);
  });
  pending.set(id, job);
  return job;
}

// One timer per visible view, with shared data and request coalescing across
// views. A late response may update its cache, never another selection.
export function watchResults({ initial, visible, held, select, render, status, busy, retry }) {
  let key, timer, ticket = 0, waiting = false, disposed = false, failures = 0;
  let signature, deferred;
  function later(delay) {
    clearTimeout(timer);
    if (!disposed && !document.hidden && visible()) timer = setTimeout(refresh, delay);
  }
  function display(data, force = false) {
    if (!force && signature && held()) { deferred = data; return; }
    deferred = null;
    if (signature && signature.data === data) return;
    const next = JSON.stringify(data.winners);
    if (signature?.text !== next) {
      render(data.winners, key);
    }
    signature = { data, text: next };
    const stamp = Date.parse(data.updated_at);
    status.textContent = data.delayed ? 'Updates delayed. Showing earlier results.'
      : !data.winners.length ? 'No settled payouts for this period yet.'
      : Number.isFinite(stamp) ? 'Updated ' + clock.format(stamp) + ' GMT+3' : 'Ethiopia time · GMT+3';
    retry.hidden = !data.delayed;
  }
  function flush() {
    if (deferred && !disposed && current(key)?.data === deferred) display(deferred);
  }
  async function refresh() {
    if (disposed || document.hidden || !visible() || waiting) return;
    const entry = current(key);
    if (entry) {
      display(entry.data);
      if (entry.expires > Date.now()) return later(entry.expires - Date.now() + 50);
    } else if (signature && !held()) {
      signature = undefined;
      render([], key);
      status.textContent = 'Loading results…';
    }
    const own = ++ticket;
    waiting = true;
    busy(true);
    try {
      const data = await (key === 'live' ? readWinners('day', 'recent') :
        key.endsWith('-games') ? readWinners(key.slice(0, -6), 'games') : readWinners(key));
      if (disposed || ticket !== own) return;
      failures = 0;
      if (!document.hidden && visible()) display(data);
      later(Math.max(500, (current(key)?.expires || Date.now()) - Date.now() + 50));
    } catch {
      if (disposed || ticket !== own) return;
      if (signature) signature.data = null;
      status.textContent = current(key) ? 'Updates delayed. Showing earlier results.' : 'Results temporarily unavailable.';
      retry.hidden = false;
      later(Math.min(45000, 3000 * 2 ** Math.min(4, failures++)));
    } finally {
      if (ticket === own) { waiting = false; busy(false); }
    }
  }
  function choose(value) {
    if (disposed || !(Object.hasOwn(periods, value) || value === 'week-games' || value === 'all-games') || key === value) return;
    clearTimeout(timer);
    ticket++;
    key = value;
    failures = 0;
    waiting = false;
    signature = deferred = null;
    retry.hidden = true;
    busy(false);
    select(key);
    status.textContent = 'Loading results…';
    const entry = current(key);
    if (entry) display(entry.data, true);
    else render([], key);
    void refresh();
  }
  function resume() {
    clearTimeout(timer);
    if (!document.hidden) void refresh();
  }
  choose(initial);
  retry.addEventListener('click', refresh);
  window.addEventListener('online', resume);
  document.addEventListener('visibilitychange', resume);
  return { choose, refresh, flush, dispose() {
    disposed = true;
    ticket++;
    clearTimeout(timer);
    retry.removeEventListener('click', refresh);
    window.removeEventListener('online', resume);
    document.removeEventListener('visibilitychange', resume);
  } };
}
