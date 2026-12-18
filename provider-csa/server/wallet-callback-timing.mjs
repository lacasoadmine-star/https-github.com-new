// Internal timings for signed callbacks. No identifiers, request bodies, or balances.
const limitsMs = [10, 25, 50, 100, 250, 500, 1000, 2000, 4000, 8000, Infinity];
const callbackKinds = ['balance', 'debit', 'credit', 'rollback'];

export function createWalletCallbackTiming({log = event => console.info(JSON.stringify(event)),
  kinds = callbackKinds, event = 'csa_signed_callback_timing'} = {}) {
  const samples = Object.fromEntries(kinds.map(kind => [kind, {
    buckets: Array(limitsMs.length).fill(0), count: 0, maxMs: 0, positiveOK: 0, positiveUnconfirmed: 0
  }]));
  function flush() {
    for (const kind of kinds) {
      const sample = samples[kind];
      if (!sample.count) continue;
      function percentile(ratio) {
        const rank = Math.ceil(sample.count * ratio);
        let seen = 0;
        for (let i = 0; i < sample.buckets.length; i++) {
          seen += sample.buckets[i];
          if (seen >= rank) return Math.min(limitsMs[i], sample.maxMs);
        }
      }
      log({event, kind, count: sample.count,
        ...(kind==='credit'?{positiveOK:sample.positiveOK,positiveUnconfirmed:sample.positiveUnconfirmed}:{}),
        overOneSecond: sample.buckets.slice(limitsMs.indexOf(1000)+1).reduce((a,b)=>a+b,0),
        p50UpperMs: percentile(0.5), p95UpperMs: percentile(0.95), maxMs: sample.maxMs});
      sample.buckets.fill(0);
      sample.count = 0;
      sample.maxMs = 0;
      sample.positiveOK = sample.positiveUnconfirmed = 0;
    }
  }
  function observe(kind, duration, positiveCreditReply) {
    const sample = samples[kind];
    if(positiveCreditReply===true)sample.positiveOK++;
    if(positiveCreditReply===false)sample.positiveUnconfirmed++;
    const ms = Math.ceil(duration);
    sample.buckets[limitsMs.findIndex(limit => ms <= limit)]++;
    sample.count++;
    sample.maxMs = Math.max(sample.maxMs, ms);
  }
  return {observe, flush};
}
