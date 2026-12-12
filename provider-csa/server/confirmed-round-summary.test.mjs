import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeConfirmedRounds} from './confirmed-round-summary.mjs';

const playerId = 'fixture-player';
const asOf = Date.parse('2026-12-10T08:30:00Z');
const date = ms => new Date(ms).toISOString().slice(0,19).replace('T',' ');
function row(index, fields = {}) {
  return {game_id:'fixture-game', round_id:String(index), currency:'ETB', bet:5000,
    win:0, rolled_back:false, confirmed:true, ended_at:date(asOf-index*60000), ...fields};
}
function pages(rounds) {
  return Array.from({length:Math.max(1,Math.ceil(rounds.length/500))},(_,i)=>({
    player_id:playerId, offset:i*500, total:rounds.length, rounds:rounds.slice(i*500,i*500+500)
  }));
}

test('reports actual net wins and losses in 20, 40, 1000 and 1500 round windows', () => {
  const rounds = Array.from({length:1500},(_,i)=>row(i,{win:i<950&&i%10===0 ? 6000 : i===1 ? 1000 : 0}));
  const report = summarizeConfirmedRounds(pages(rounds),{playerId,asOf});
  assert.deepEqual(report.windows.map(w=>[w.size,w.wins,w.losses,w.payoutRounds]),[
    [20,2,18,3],[40,4,36,5],[1000,95,905,96],[1500,95,1405,96]
  ]);
  assert.equal(report.windows[2].winRate,0.095);
  assert.deepEqual(report.benchmark,{size:1500,winRate:0.04,lossRate:0.96,wins:60,losses:1440});
  assert.equal(report.windows[2].longestLossStreak,59);
  assert.equal(report.lastSevenDays.wins,95);
});

test('the 1500-round example reports 60 and 1440 only when those are the observed results', () => {
  const rounds = Array.from({length:1500},(_,i)=>row(i,{win:i%25===0 ? 6000 : 0}));
  const {windows:[,,,last]} = summarizeConfirmedRounds(pages(rounds),{playerId,asOf});
  assert.deepEqual([last.wins,last.losses,last.winRate],[60,1440,0.04]);
});

test('seven-day reporting excludes old rounds and does not count provisional or voided outcomes as losses', () => {
  const rounds = [row(0),row(1,{confirmed:false}),row(2,{rolled_back:true}),row(3,{win:5000}),
    row(4,{ended_at:date(asOf-8*86400000),win:6000})];
  const report = summarizeConfirmedRounds(pages(rounds),{playerId,asOf});
  assert.equal(report.lastSevenDays.complete,true);
  assert.deepEqual(report.lastSevenDays,{
    complete:true,rounds:4,confirmed:2,wins:0,losses:1,breakEven:1,payoutRounds:1,pending:1,voided:1,
    currentLossStreak:1,longestLossStreak:1,wageredMinor:'10000',winRate:0
  });
  const short = pages(rounds);short[0].total++;
  assert.equal(summarizeConfirmedRounds(short,{playerId,asOf}).lastSevenDays.complete,false);
});

test('playthrough counts only confirmed stakes from rounds started after the same player deposited', () => {
  const depositedAt=asOf-10*60000;
  const rows=[
    row(0,{win:9000,started_at:date(asOf-30000)}),
    row(1,{rolled_back:true,started_at:date(asOf-90000)}),
    row(2,{confirmed:false,started_at:date(asOf-150000)}),
    row(3,{started_at:date(depositedAt-10)}),
    row(4)
  ];
  const playthroughTerms={playerId,depositedAt,requiredMinor:9000};
  assert.deepEqual(summarizeConfirmedRounds(pages(rows),{playerId,asOf,playthroughTerms}).playthrough,{
    currency:'ETB',requiredMinor:'9000',countedMinor:'5000',remainingMinor:'4000',complete:false,unclassified:1
  });
  assert.throws(()=>summarizeConfirmedRounds(pages(rows),{playerId,asOf,playthroughTerms:{...playthroughTerms,playerId:'another'}}),/INVALID_PLAYTHROUGH_TERMS/);
});

test('rejects a foreign player, duplicated records or non-consecutive pages', () => {
  const valid = pages([row(0),row(1)]);
  assert.throws(()=>summarizeConfirmedRounds(valid,{playerId:'another-player',asOf}),/INCONSISTENT_ROUND_PAGES/);
  assert.throws(()=>summarizeConfirmedRounds(pages([row(0),row(0)]),{playerId,asOf}),/INCONSISTENT_ROUND_PAGES/);
  assert.throws(()=>summarizeConfirmedRounds([{...valid[0],offset:1}],{playerId,asOf}),/INCONSISTENT_ROUND_PAGES/);
});
