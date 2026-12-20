import test from'node:test';import assert from'node:assert/strict';
import{binaryPayoffReview,analyzeOfficialRoundExports,fraction}from'./math-review.mjs';
const round=(id,bet,win,extra={})=>({round_id:id,game_id:'58069',currency:'ETB',bet,win,net:win-bet,rolled_back:false,ended_at:'2026-12-05 00:00:00',...extra});
const page=rounds=>({player_id:'owned_fixture',rounds});
test('4% probability and 24x gross return means 96% RTP and 4% expected margin, never 4% RTP',()=>{
 const r=binaryPayoffReview();assert.deepEqual(r.theoreticalRtpPercent,fraction(96n));assert.deepEqual(r.theoreticalHouseEdgePercent,fraction(4n));
 assert.equal(r.grossPayoutPerWinMinor,'2400');assert.equal(r.netProfitPerWinMinor,'2300');assert.deepEqual(r.expectedGrossPayoutMinor,fraction(9600n));assert.deepEqual(r.expectedHouseGrossGamingRevenueMinor,fraction(400n));
 assert.equal(r.outcomeGeneration,false);assert.equal(r.guaranteesExactWinCount,false);assert.equal(r.providerConfigurationVerified,false);
});
test('24x net profit plus returned stake is 25x gross and changes the expected RTP to 100%',()=>{
 assert.deepEqual(binaryPayoffReview({grossMultiplier:25}).theoreticalRtpPercent,fraction(100n));
});
test('finite sample binomial probabilities match exact one- and two-round enumerations',()=>{
 const a=binaryPayoffReview({rounds:1}).finiteSample;assert(Math.abs(a.noWinsProbability-.96)<1e-14);assert(Math.abs(a.houseLossProbability-.04)<1e-14);
 const b=binaryPayoffReview({rounds:2}).finiteSample;assert(Math.abs(b.noWinsProbability-.9216)<1e-14);assert(Math.abs(b.houseLossProbability-.0784)<1e-14);
 const c=binaryPayoffReview({rounds:100}).finiteSample;assert(c.houseLossProbability>.3&&c.houseLossProbability<.5);
});
test('zero and certain probability boundary models have no numerical instability',()=>{
 assert.equal(binaryPayoffReview({winProbabilityBps:0}).finiteSample.noWinsProbability,1);
 assert.equal(binaryPayoffReview({winProbabilityBps:10000}).finiteSample.houseLossProbability,1);
 assert.equal(binaryPayoffReview({winProbabilityBps:10000,grossMultiplier:1}).finiteSample.breakEvenProbability,1);
});
test('financial expectations remain exact even above floating-point safe aggregate range',()=>{
 const r=binaryPayoffReview({betMinor:Number.MAX_SAFE_INTEGER,rounds:100000});
 assert.equal(r.totalStakeMinor,(BigInt(Number.MAX_SAFE_INTEGER)*100000n).toString());assert.deepEqual(r.expectedWins,fraction(4000n));
});
test('invalid model amounts, probabilities and unbounded workloads are refused',()=>{
 for(const arg of[{betMinor:0},{betMinor:.5},{grossMultiplier:0},{winProbabilityBps:10001},{rounds:100001},{rounds:-1},{playerId:'selectively-targeted-player'}])assert.throws(()=>binaryPayoffReview(arg));
});
test('paid hits, net wins, break-even and losses are distinct; bonuses have their own denominator',()=>{
 const r=analyzeOfficialRoundExports([page([round('loss',100,0),round('partial',100,50),round('tie',100,100),round('profit',100,300),round('bonus',0,50)])]);
 assert.deepEqual([r.observed.paidRounds,r.observed.profitWins,r.observed.breakEvens,r.observed.losses,r.observed.payoutHits],[4,1,1,2,3]);
 assert.deepEqual(r.observed.paidRoundRtpPercent,fraction(225n,2n));assert.deepEqual(r.observed.allPayoutsOverPaidStakePercent,fraction(125n));
 assert.equal(r.observed.grossGamingRevenueMinor,'-100');assert(!JSON.stringify(r).includes('owned_fixture'));
});
test('overlapping page duplicates do not create another win; conflicting snapshots fail closed',()=>{
 const a=round('same',100,2400);assert.equal(analyzeOfficialRoundExports([page([a]),page([a])]).observed.profitWins,1);
 assert.throws(()=>analyzeOfficialRoundExports([page([a]),page([{...a,win:2500,net:2400}])]),/CONFLICTING_ROUND/);
});
test('same round identifiers on different players stay separate without identifying players in output',()=>{
 const r=analyzeOfficialRoundExports([page([round('communal',100,300)]),{player_id:'other_fixture',rounds:[round('communal',100,0)]}]);
 assert.equal(r.observed.paidRounds,2);assert.equal(r.observed.losses,1);assert.equal(r.observed.profitWins,1);
});
test('open and reversed rounds do not masquerade as final wins or losses',()=>{
 const r=analyzeOfficialRoundExports([page([round('open',100,0,{ended_at:null}),round('reversed',100,300,{rolled_back:true})])]);
 assert.equal(r.observed.paidRounds,0);assert.equal(r.observed.paidRoundRtpPercent,null);assert.deepEqual(r.excluded,{duplicateRows:0,openRounds:1,rolledBackRounds:1});
});
test('different games and stake levels remain independently measurable',()=>{
 const r=analyzeOfficialRoundExports([page([round('a',100,0),round('b',200,500),round('c',100,300,{game_id:'other_game'})])]);assert.equal(r.byGameAndStake.length,3);
});
test('invalid or foreign currency records and inconsistent net amounts are refused',()=>{
 for(const item of[round('a',100,200,{currency:'USD'}),round('a',100,200,{net:0}),round('a',100,200,{ended_at:'yesterday'}),round('a',100,200,{rolled_back:'false'})])assert.throws(()=>analyzeOfficialRoundExports([page([item])]));
});

test('each game combines stakes once and excludes unfinished or disputed CSA history',()=>{
 const r=analyzeOfficialRoundExports([page([
  round('1',100,0),round('2',200,450),round('3',100,100,{game_id:'B'}),
  round('unconfirmed',500,0,{confirmed:false}),round('unsettled',500,0,{payout_settled:false}),
  round('disputed',500,300,{disputed:true}),round('open',500,0,{status:'PENDING'})
 ])]);
 const a=r.byGame.find(g=>g.gameId==='58069');
 assert.equal(r.byGame.length,2);assert.equal(a.paidRounds,2);
 assert.deepEqual(a.profitWinPercent,fraction(50n));
 assert.deepEqual(a.lossPercent,fraction(50n));
 assert.deepEqual(a.paidRoundRtpPercent,fraction(150n));
 assert.equal(r.excluded.openRounds,4);
});
