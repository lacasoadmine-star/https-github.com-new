import { PROTOCOL, GAME_ID, JOURNAL_SCHEMA, UUID, fail, copy, freeze, same, minor, slotNumber, modelIdentity, validateDraft, validateSnapshot, mergeSnapshot, validateCommand, commandDigest, validateAck } from './shared-round-contract.mjs';

const TERMINAL = new Set(['cashed_out', 'cancelled', 'lost']);
export const journalKey = (accountScope, slot) => `zplay.player.pending.popx.shared.v1:${accountScope}:${slot}`;

/** Two ticket panels on one server-owned PopX round; no RNG or wallet arithmetic. */
export function createPopXClient({ model, transport, storage = globalThis.localStorage, keyFactory = () => crypto.randomUUID(), now = () => performance.now(), onChange = () => {}, onBalance = () => {} } = {}) {
  const pin = modelIdentity(model);
  if (!transport?.state || !transport?.send || !storage?.getItem || !storage?.setItem || !storage?.removeItem || typeof keyFactory !== 'function' || typeof now !== 'function' || typeof onChange !== 'function' || typeof onBalance !== 'function') throw fail('POPX_CLIENT_DEPENDENCIES');
  let current = null, connected = false, disposed = false, generation = 0, receivedAt = 0, connectionError = null;
  let jobs = [null, null];
  const panels = [1, 2].map(slot => ({ slot, busy: false, error: null, status: 'idle', draft: null }));
  const issued = new Set();
  const ensure = version => { if (disposed || version !== generation) throw fail('POPX_STALE_SESSION'); };
  const panelAt = slot => panels[slotNumber(slot) - 1];
  function stored(key) { try { return storage.getItem(key); } catch { throw fail('POPX_STORAGE_UNAVAILABLE'); } }
  function assertOwned(job) { if (stored(job.key) !== job.raw) throw fail('POPX_JOURNAL_CHANGED'); }
  function clock() { return current.server_now + Math.max(0, now() - receivedAt); }
  function ticketAt(slot) { return current?.tickets.find(ticket => ticket.slot === slot) ?? null; }
  function controls(panel) {
    const ticket = ticketAt(panel.slot), available = connected && !disposed && !panel.busy && !jobs[panel.slot - 1];
    let validDraft = false;
    try { if (current && panel.draft) { validateDraft(panel.draft, current.limits); validDraft = minor(panel.draft.stake) <= minor(current.wallet.balance); } } catch { /* Disabled until the draft fits the server's current policy. */ }
    return {
      bet: !!(available && current?.release_ready && current.bet_window && clock() < current.bet_window.closes_at && (!ticket || TERMINAL.has(ticket.status) && ticket.round_id !== current.bet_window.round_id) && validDraft),
      cancel: !!(available && ticket?.allowed_actions.includes('cancel')),
      cashout: !!(available && ticket?.allowed_actions.includes('cashout')),
      recover: !!(connected && !disposed && !panel.busy && jobs[panel.slot - 1]),
    };
  }
  function view() {
    return freeze({ connected: connected && !disposed, error: connectionError, game_id: GAME_ID, protocol: PROTOCOL,
      snapshot: current ? copy(current) : null,
      panels: panels.map(panel => ({ slot: panel.slot, draft: copy(panel.draft), ticket: copy(ticketAt(panel.slot)),
        status: panel.busy ? 'sending' : jobs[panel.slot - 1] ? 'recovering' : panel.status,
        error: panel.error, controls: controls(panel), pending: jobs[panel.slot - 1] ? copy(jobs[panel.slot - 1].value.command) : null })),
    });
  }
  // Observer failures cannot turn a valid receipt into an uncertain transaction.
  function notify() { try { onChange(view()); } catch { /* Presentation owns observer diagnostics. */ } }
  function apply(raw, version, initial = false) {
    ensure(version);
    const next = validateSnapshot(raw, pin), before = initial ? null : current;
    const merged = mergeSnapshot(before, next);
    if (merged !== before) {
      current = merged; receivedAt = now();
      if (!before || before.account_scope !== merged.account_scope || !same(before.wallet, merged.wallet)) {
        try { onBalance(freeze({ account_scope: merged.account_scope, currency: 'ETB', ...copy(merged.wallet) })); } catch { /* Server state remains authoritative. */ }
      }
    }
    return current;
  }
  function report(error, panel, version) {
    if (version !== generation || disposed) return;
    const code = error?.code ?? 'POPX_REQUEST_FAILED';
    if (panel) { panel.error = code; panel.status = jobs[panel.slot - 1] ? 'recovering' : 'rejected'; }
    if (code === 'POPX_SESSION_CHANGED' || error?.status === 401) { connected = false; connectionError = 'POPX_SIGN_IN_REQUIRED'; generation++; panels.forEach(item => { item.busy = false; }); }
    else if (code === 'GAME_RELEASE_NOT_READY') { connected = false; connectionError = code; }
  }
  async function load(slot, version) {
    const key = journalKey(current.account_scope, slot), raw = stored(key);
    if (raw === null) return null;
    if (typeof raw !== 'string' || raw.length > 16384) throw fail('POPX_JOURNAL_SIZE');
    let value; try { value = JSON.parse(raw); } catch { throw fail('POPX_JOURNAL_JSON'); }
    if (value?.schema !== JOURNAL_SCHEMA || !same(Object.keys(value).sort(), ['command', 'request_digest', 'schema'])) throw fail('POPX_JOURNAL_SCHEMA');
    const command = validateCommand(value.command, pin, current.account_scope);
    if (command.slot !== slot || value.request_digest !== await commandDigest(command)) throw fail('POPX_JOURNAL_IDENTITY');
    ensure(version); issued.add(command.request_id);
    return { key, raw, value: freeze(copy(value)) };
  }
  async function fresh(version) {
    const raw = await transport.state({ sessionId: current.sessionId });
    ensure(version); apply(raw, version); notify(); return current;
  }
  async function connect() {
    if (disposed) throw fail('POPX_DISPOSED');
    const version = ++generation;
    connected = false; connectionError = null;
    panels.forEach(panel => { panel.busy = false; panel.error = null; panel.status = 'idle'; }); notify();
    try {
      const raw = await transport.state({ sessionId: null }); ensure(version);
      apply(raw, version, true);
      const restored = [await load(1, version), await load(2, version)]; ensure(version);
      if (restored[0] && restored[1] && restored[0].value.command.request_id === restored[1].value.command.request_id) throw fail('POPX_JOURNAL_REQUEST_CONFLICT');
      jobs = restored;
      for (const panel of panels) {
        try { validateDraft(panel.draft, current.limits); } catch { panel.draft = validateDraft({ stake: current.limits.min_stake, auto_cashout_bps: null }, current.limits); }
      }
      connected = true; notify(); return view();
    } catch (error) { if (version === generation) { connectionError = error?.code ?? 'POPX_CONNECTION_FAILED'; connected = false; } notify(); throw error; }
  }
  async function refresh() {
    if (!connected || disposed) throw fail('POPX_NOT_CONNECTED');
    const version = generation;
    try { await fresh(version); return view(); } catch (error) { report(error, null, version); notify(); throw error; }
  }
  function setDraft(slot, change) {
    const panel = panelAt(slot);
    if (!connected || !current || disposed) throw fail('POPX_NOT_CONNECTED');
    if (!change || Object.keys(change).some(key => !['stake', 'auto_cashout_bps'].includes(key))) throw fail('POPX_DRAFT_FIELDS');
    panel.draft = validateDraft({ ...panel.draft, ...change }, current.limits); notify(); return view();
  }
  function clear(job, slot) {
    assertOwned(job);
    try { storage.removeItem(job.key); if (storage.getItem(job.key) !== null) throw Error(); } catch { throw fail('POPX_STORAGE_UNAVAILABLE'); }
    jobs[slot - 1] = null;
  }
  async function dispatch(job, version, replayOnly) {
    ensure(version); assertOwned(job);
    const raw = await transport.send(job.value.command, { sessionId: current.sessionId, replayOnly });
    ensure(version); assertOwned(job);
    const ack = validateAck(raw, job.value, pin, current.sessionId);
    // Validate all monotonic facts before removing the immutable pending record.
    apply(ack.snapshot, version);
    const panel = panelAt(job.value.command.slot);
    if (ack.disposition === 'pending') { panel.status = 'recovering'; panel.error = 'POPX_SERVER_PENDING'; }
    else { clear(job, panel.slot); panel.status = ack.disposition === 'rejected' ? 'rejected' : 'idle'; panel.error = ack.error?.code ?? null; }
    notify(); return freeze({ disposition: ack.disposition, replayed: ack.replayed, ticket: copy(ack.ticket), wallet_receipt: copy(ack.wallet_receipt), error: copy(ack.error), view: view() });
  }
  async function submit(slot, action, { dispatchGuard = () => true } = {}) {
    const panel = panelAt(slot);
    if (!connected || disposed) throw fail('POPX_NOT_CONNECTED');
    if (panel.busy) throw fail('POPX_PANEL_BUSY');
    if (jobs[slot - 1] || stored(journalKey(current.account_scope, slot)) !== null) throw fail('POPX_RECOVERY_REQUIRED');
    const version = generation; panel.busy = true; panel.error = null; notify();
    let sent = false;
    try {
      if (typeof dispatchGuard !== 'function' || !dispatchGuard()) throw fail('POPX_AUTOPLAY_STOPPED');
      await fresh(version); ensure(version);
      if (!dispatchGuard()) throw fail('POPX_AUTOPLAY_STOPPED');
      if (stored(journalKey(current.account_scope, slot)) !== null) throw fail('POPX_RECOVERY_REQUIRED');
      // Controls are recomputed with the fresh snapshot; busy only guards taps.
      panel.busy = false; const available = controls(panel); panel.busy = true;
      if (!available[action === 'place' ? 'bet' : action]) throw fail(action === 'place' && !current.release_ready ? 'GAME_RELEASE_NOT_READY' : 'POPX_ACTION_UNAVAILABLE');
      const requestId = keyFactory();
      if (!UUID.test(requestId ?? '') || issued.has(requestId)) throw fail('POPX_REQUEST_ID_INVALID');
      issued.add(requestId);
      const common = { protocol: PROTOCOL, game_id: GAME_ID, ...pin, account_scope: current.account_scope, request_id: requestId, slot, action };
      const ticket = ticketAt(slot), window = current.bet_window;
      const command = validateCommand(action === 'place' ? { ...common, round_id: window.round_id, round_sequence: window.sequence, expected_round_version: window.version, ...panel.draft } :
        { ...common, round_id: ticket.round_id, round_sequence: ticket.round_sequence, ticket_id: ticket.ticket_id, expected_ticket_version: ticket.version }, pin, current.account_scope);
      const value = freeze({ schema: JOURNAL_SCHEMA, command, request_digest: await commandDigest(command) }); ensure(version);
      if (!dispatchGuard()) throw fail('POPX_AUTOPLAY_STOPPED');
      const key = journalKey(current.account_scope, slot);
      if (stored(key) !== null) throw fail('POPX_RECOVERY_REQUIRED');
      const job = { key, raw: JSON.stringify(value), value }; jobs[slot - 1] = job;
      try { storage.setItem(key, job.raw); if (stored(key) !== job.raw) throw Error(); } catch { throw fail('POPX_STORAGE_UNAVAILABLE'); }
      sent = true;
      return await dispatch(job, version, false);
    } catch (error) {
      if (!sent) {
        Object.assign(error, { noWagerDispatched: true });
        // A failed write/readback has dispatched nothing. Remove only our own
        // unsent journal; retain it if storage is inaccessible or another view
        // replaced it. Ambiguous POST failures never enter this branch.
        const unsent = jobs[slot - 1];
        if (unsent && version === generation) {
          try { const value = stored(unsent.key); if (value === unsent.raw) clear(unsent, slot); else if (value === null) jobs[slot - 1] = null; } catch { /* Replay-only recovery remains available. */ }
        }
      }
      report(error, panel, version); throw error;
    } finally { if (version === generation) panel.busy = false; notify(); }
  }
  async function recover(slot) {
    const panel = panelAt(slot);
    if (!connected || disposed) throw fail('POPX_NOT_CONNECTED');
    if (panel.busy) throw fail('POPX_PANEL_BUSY');
    const version = generation; panel.busy = true; panel.error = null; notify();
    try {
      await fresh(version); ensure(version);
      const restored = await load(slot, version);
      if (!restored) throw fail('POPX_NO_PENDING_REQUEST');
      if (jobs[slot - 1] && restored.raw !== jobs[slot - 1].raw) throw fail('POPX_JOURNAL_CHANGED');
      jobs[slot - 1] = restored;
      // Never evaluate a new stake/window or mint a new UUID during recovery.
      return await dispatch(restored, version, true);
    } catch (error) { report(error, panel, version); throw error; }
    finally { if (version === generation) panel.busy = false; notify(); }
  }
  function disconnect() { connected = false; generation++; panels.forEach(panel => { panel.busy = false; }); notify(); }
  function dispose() { disconnect(); disposed = true; notify(); }
  return Object.freeze({ connect, refresh, setDraft, place: (slot, options) => submit(slot, 'place', options), cancel: slot => submit(slot, 'cancel'), cashout: slot => submit(slot, 'cashout'), recover, snapshot: view, disconnect, dispose });
}
