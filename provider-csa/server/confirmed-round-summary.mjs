import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

// Read-only statistics for one player's existing provider RoundHistory response.
const windows = [20, 40, 1000, 1500];
const weekMs = 7 * 24 * 60 * 60 * 1000;

function outcomes(rows) {
  const figures = {rounds:rows.length, confirmed:0, wins:0, losses:0, breakEven:0, payoutRounds:0, pending:0, voided:0,
    currentLossStreak:0, longestLossStreak:0};
  let streak = 0;
  let latest = true;
  for (const row of rows) {
    if (row.rolled_back) figures.voided++;
    else if (row.confirmed !== true) figures.pending++;
    else {
      figures.confirmed++;
      if (row.win > 0) figures.payoutRounds++;
      const outcome = row.win > row.bet ? 'wins' : row.win < row.bet ? 'losses' : 'breakEven';
      figures[outcome]++;
      if (outcome === 'losses') {
        streak++;
        figures.longestLossStreak = Math.max(figures.longestLossStreak, streak);
        if (latest) figures.currentLossStreak++;
        continue;
      }
    }
    streak = 0;
    latest = false;
  }
  return {...figures, winRate:figures.confirmed ? figures.wins / figures.confirmed : null};
}

// Accept a private, normalized RoundHistory export on standard input.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {playerId, asOf, pages} = JSON.parse(readFileSync(0,'utf8'));
  console.log(JSON.stringify(summarizeConfirmedRounds(pages,{playerId,asOf}),null,2));
}

// Supply one newest-first snapshot fetched for the same player and cutoff.
export function summarizeConfirmedRounds(pages, {playerId, asOf = Date.now()} = {}) {
  if (!Array.isArray(pages) || !pages.length || typeof playerId !== 'string' || !playerId || !Number.isFinite(asOf)) {
    throw Error('INVALID_ROUND_REPORT');
  }
  const total = pages[0].total;
  if (!Number.isSafeInteger(total) || total < 0) throw Error('INVALID_ROUND_REPORT');
  const rows = [], observed = new Set();
  for (const page of pages) {
    if (page.player_id !== playerId || page.offset !== rows.length || page.total !== total || !Array.isArray(page.rounds)) {
      throw Error('INCONSISTENT_ROUND_PAGES');
    }
    for (const row of page.rounds) {
      if (row?.currency !== 'ETB' || typeof row.game_id !== 'string' || !row.game_id ||
          typeof row.round_id !== 'string' || !row.round_id || typeof row.rolled_back !== 'boolean' ||
          !Number.isSafeInteger(row.bet) || row.bet < 0 || !Number.isSafeInteger(row.win) || row.win < 0) {
        throw Error('INVALID_ROUND_REPORT');
      }
      const key = JSON.stringify([row.game_id, row.round_id]);
      if (observed.has(key)) throw Error('INCONSISTENT_ROUND_PAGES');
      observed.add(key);
      const ended = typeof row.ended_at === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row.ended_at)
        ? Date.parse(row.ended_at.replace(' ', 'T') + 'Z') : NaN;
      if (ended > asOf) throw Error('INCONSISTENT_ROUND_PAGES');
      rows.push({...row, ended, confirmed:row.confirmed === true && Number.isFinite(ended)});
    }
  }
  if (rows.length > total) throw Error('INCONSISTENT_ROUND_PAGES');
  const cutoff = asOf - weekMs;
  return {
    windows:windows.map(size => ({size, complete:rows.length >= size || rows.length === total, ...outcomes(rows.slice(0,size))})),
    benchmark:{size:1500, winRate:0.04, lossRate:0.96, wins:60, losses:1440},
    lastSevenDays:{
      complete:rows.length === total && rows.every(row => Number.isFinite(row.ended)),
      ...outcomes(rows.filter(row => row.ended >= cutoff))
    }
  };
}
