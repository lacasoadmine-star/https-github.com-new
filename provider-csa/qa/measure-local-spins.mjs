// Run with the loopback fixtures in atomic-dashboard-browser.mjs --measure-spins.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

function centralWinInterval(rounds, probability) {
  let mass = (1 - probability) ** rounds;
  let cumulative = mass;
  let low;
  for (let wins = 0; wins <= rounds; wins++) {
    if (low === undefined && cumulative >= 0.025) low = wins;
    if (cumulative >= 0.975) return [low, wins];
    mass *= (rounds - wins) / (wins + 1) * probability / (1 - probability);
    cumulative += mass;
  }
  throw new Error('Binomial interval calculation failed');
}

export async function measureLocalSpins(pool, port, token) {
  const windows = new Set([10, 20, 30, 40, 50, 100, 200, 300, 1000]);
  const wallet = async () => BigInt((await pool.query(
    "SELECT balance FROM sw_rebuild.wallets WHERE id='browser-player'"
  )).rows[0].balance);
  const startBalance = await wallet();
  let balance = startBalance;
  let wins = 0;
  const observations = [];
  const elapsed = [];
  const rounds = new Set();
  for (let count = 1; count <= 1000; count++) {
    const start = performance.now();
    const response = await fetch('http://127.0.0.1:' + port + '/api/local/spin', {
      method: 'POST',
      headers: {'content-type':'application/json', origin:'https://play.superwinn.net', cookie:'sw_session='+token},
      body: JSON.stringify({currency:'ETB', betAmount:'100', idempotencyKey:randomUUID()})
    });
    const result = await response.json();
    elapsed.push(performance.now()-start);
    assert.equal(response.status, 200);
    assert.equal(result.status, 'COMPLETED');
    assert.equal(result.currency, 'ETB');
    assert.equal(result.sourceType, 'LOCAL_ATOMIC');
    assert.match(result.outcome, /^(WIN|LOSS)$/);
    assert(!rounds.has(result.roundId));
    rounds.add(result.roundId);
    const won = result.outcome === 'WIN';
    assert.equal(result.winAmount, won ? '2400' : '0');
    if (won) wins++;
    balance += BigInt(result.winAmount) - 100n;
    assert.equal(BigInt(result.balance), balance);
    assert.equal(await wallet(), balance);
    if (windows.has(count)) observations.push({
      rounds: count, actualWins: wins, actualLosses: count-wins, expectedWins: count*0.04,
      central95PercentWinInterval: centralWinInterval(count, 0.04)
    });
  }
  elapsed.sort((a,b)=>a-b);
  const percentile = q => Number(elapsed[Math.ceil(q*elapsed.length)-1].toFixed(2));
  return {
    scope:'Loopback HTTP with isolated PostgreSQL', rounds:rounds.size, stakeEtb:1, wins, losses:rounds.size-wins,
    grossPayoutEtb:24*wins, netPlayerChangeEtb:Number(balance-startBalance)/100,
    observedRtpPercent:24*wins/10, theoreticalRtpPercent:96,
    medianMs:percentile(0.5), p95Ms:percentile(0.95), reconciledEveryRound:true, observations
  };
}
