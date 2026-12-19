const localDayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' });
const numberFormat = new Intl.NumberFormat('en-US');
const requests = new Map();
const snapshots = new Map();

export function periodBucket(period) {
  if (period === 'all') return 'all';
  return localDayFormat.format(new Date()).slice(0, period === 'day' ? 10 : 7);
}

export function formatEtb(minor) {
  const amount = BigInt(minor);
  const whole = numberFormat.format(amount / 100n).replaceAll(',', '\u202f');
  const cents = amount % 100n;
  return `${whole}${cents ? `.${String(cents).padStart(2, '0')}` : ''} ETB`;
}

function isPayout(row) {
  return row && /^\d{2}\*{4}\d{3}$/.test(row.player)
    && Number.isSafeInteger(row.amount_minor) && row.amount_minor > 0
    && Number.isFinite(Date.parse(row.played_at));
}

export function readWinners(period, order = 'biggest') {
  const key = `${period}:${order}:${periodBucket(period)}`;
  const previous = snapshots.get(key);
  if (previous && Date.now() - previous.at < 15000) return Promise.resolve(previous.data);
  if (requests.has(key)) return requests.get(key);
  const query = new URLSearchParams({ period });
  if (order === 'recent') query.set('order', order);

  const pending = (async () => {
    const response = await fetch(`/api/csa/winners?${query}`, { credentials: 'omit', cache: 'no-store' });
    if (!response.ok) throw Error('WINNERS_UNAVAILABLE');
    const data = await response.json();
    if (data.currency !== 'ETB' || data.period !== period || (data.order || 'biggest') !== order
      || !Array.isArray(data.winners) || data.winners.length > 10) throw Error('WINNERS_INVALID');

    const winners = data.winners.filter(isPayout);
    if (data.winners.length && !winners.length) throw Error('WINNERS_INVALID');
    if (order === 'biggest') winners.sort((a, b) => b.amount_minor - a.amount_minor);
    const snapshot = { ...data, winners };
    for (const [id, entry] of snapshots) {
      if (Date.now() - entry.at >= 15000) snapshots.delete(id);
    }
    snapshots.set(key, { at: Date.now(), data: snapshot });
    return snapshot;
  })().finally(() => requests.delete(key));
  // This public request can outlive either view, so closing one view cannot
  // cancel the other view's request. Each view checks whether it still owns the result.
  requests.set(key, pending);
  return pending;
}
