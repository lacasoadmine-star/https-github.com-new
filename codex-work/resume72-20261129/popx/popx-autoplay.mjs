import { copy, fail, freeze, minor, slotNumber } from './shared-round-contract.mjs';

/** Per-panel autoplay. Only explicit start() arms it; every bet still uses the
 * normal journaled client and fresh server window. This is not auto cashout. */
export function createPopXAutoplay({ client, onChange = () => {}, isActive = () => true } = {}) {
  if (!client?.place || !client?.snapshot || typeof isActive !== 'function') throw fail('POPX_AUTOPLAY_DEPENDENCIES');
  const panels = [1, 2].map(slot => ({ slot, settings: { rounds: null, balance_decrease: null, balance_increase: null, single_win: null }, running: false,
    remaining: 0, reason: null, inFlight: false, epoch: 0, account: null, startBalance: 0n, seenRequests: new Set(), seenTickets: new Set(), attemptedRounds: new Set() }));
  let disposed = false;
  const get = slot => panels[slotNumber(slot) - 1];
  function snapshot(slot) { const panel = get(slot); return freeze({ slot, settings: copy(panel.settings), running: panel.running, remaining: panel.remaining, reason: panel.reason, pending: panel.inFlight }); }
  function notify(panel) { try { onChange(snapshot(panel.slot)); } catch { /* Presentation cannot authorize another bet. */ } }
  function settings(value) {
    if (!value || ![10, 25, 50, null].includes(value.rounds) || Object.keys(value).some(key => !['rounds', 'balance_decrease', 'balance_increase', 'single_win'].includes(key))) throw fail('POPX_AUTOPLAY_SETTINGS');
    const result = { rounds: value.rounds };
    for (const key of ['balance_decrease', 'balance_increase', 'single_win']) {
      const amount = value[key] ?? null; if (amount !== null && minor(amount) <= 0n) throw fail('POPX_AUTOPLAY_LIMIT'); result[key] = amount;
    }
    return freeze(result);
  }
  function configure(slot, value) {
    const panel = get(slot); if (panel.running || panel.inFlight) throw fail('POPX_AUTOPLAY_RUNNING');
    panel.settings = settings(value); notify(panel); return snapshot(slot);
  }
  function stop(slot, reason = 'STOPPED') { const panel = get(slot); panel.running = false; panel.epoch++; panel.reason = reason; notify(panel); return snapshot(slot); }
  function consider(view) {
    for (const panel of panels) {
      if (!panel.running || disposed) continue;
      if (!isActive() || !view.connected || view.snapshot?.account_scope !== panel.account) { stop(panel.slot, 'PAUSED'); continue; }
      const current = view.panels[panel.slot - 1], balance = minor(view.snapshot.wallet.balance), rule = panel.settings;
      if (rule.balance_decrease !== null && panel.startBalance - balance >= minor(rule.balance_decrease)) { stop(panel.slot, 'BALANCE_DECREASE'); continue; }
      if (rule.balance_increase !== null && balance - panel.startBalance >= minor(rule.balance_increase)) { stop(panel.slot, 'BALANCE_INCREASE'); continue; }
      const ticket = current.ticket;
      if (ticket && ticket.payout !== null && !panel.seenTickets.has(ticket.ticket_id)) {
        panel.seenTickets.add(ticket.ticket_id);
        if (rule.single_win !== null && minor(ticket.payout) >= minor(rule.single_win) && ticket.status === 'cashed_out') { stop(panel.slot, 'SINGLE_WIN'); continue; }
      }
      if (current.pending && !panel.inFlight) { stop(panel.slot, 'CHECK_REQUEST'); continue; }
      const window = view.snapshot.bet_window;
      if (panel.inFlight || !current.controls.bet || !window || panel.attemptedRounds.has(window.round_id)) continue;
      panel.inFlight = true; panel.attemptedRounds.add(window.round_id); const epoch = panel.epoch;
      // Stop/blur during the fresh state read or digest also blocks the POST.
      void client.place(panel.slot, { dispatchGuard: () => !disposed && panel.running && panel.epoch === epoch && isActive() }).then(result => {
        if (result.disposition === 'accepted' && !panel.seenRequests.has(result.ticket.accepted_request_id)) {
          panel.seenRequests.add(result.ticket.accepted_request_id);
          if (panel.remaining !== null) panel.remaining = Math.max(0, panel.remaining - 1);
          if (panel.remaining === 0) stop(panel.slot, 'COMPLETED');
        } else if (result.disposition !== 'accepted') stop(panel.slot, result.disposition === 'pending' ? 'CHECK_REQUEST' : 'REJECTED');
      }).catch(error => { if (panel.epoch === epoch) stop(panel.slot, error?.code === 'POPX_AUTOPLAY_STOPPED' ? 'STOPPED' : 'CHECK_REQUEST'); })
        .finally(() => { panel.inFlight = false; notify(panel); if (panel.running) consider(client.snapshot()); });
    }
  }
  function start(slot) {
    const panel = get(slot), view = client.snapshot();
    if (disposed || !isActive() || !view.connected || !view.snapshot.release_ready || panel.running || panel.inFlight || view.panels[slot - 1].pending) throw fail('POPX_AUTOPLAY_UNAVAILABLE');
    panel.epoch++; panel.running = true; panel.reason = null; panel.remaining = panel.settings.rounds; panel.account = view.snapshot.account_scope; panel.startBalance = minor(view.snapshot.wallet.balance);
    panel.seenRequests.clear(); panel.seenTickets.clear(); panel.attemptedRounds.clear();
    const old = view.panels[slot - 1].ticket;
    if (old) { panel.seenTickets.add(old.ticket_id); panel.attemptedRounds.add(old.round_id); }
    notify(panel); consider(view); return snapshot(slot);
  }
  return Object.freeze({ configure, start, stop, snapshot, observe: consider,
    pause: () => panels.forEach(panel => { if (panel.running) stop(panel.slot, 'PAUSED'); }),
    dispose: () => { disposed = true; panels.forEach(panel => stop(panel.slot, 'DISPOSED')); },
  });
}
