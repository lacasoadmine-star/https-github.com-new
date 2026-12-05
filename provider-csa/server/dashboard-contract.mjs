// Administrative reporting contract. This defines a benchmark, never game odds.
export const DASHBOARD_OVERVIEW_PATH='/api/dashboard/overview';
const probability=400,multiplier=24,denominator=10000;
export const LOCAL_BENCHMARK=Object.freeze({sourceType:'LOCAL_ATOMIC',mode:'BENCHMARK_ONLY',settlementActive:false,
 isTargetOnly:true,
 winProbabilityBps:probability,lossProbabilityBps:denominator-probability,grossMultiplier:multiplier,
 theoreticalRtpBps:probability*multiplier,theoreticalHouseEdgeBps:denominator-probability*multiplier,
 example:Object.freeze({rounds:100,stakeMinor:'100',expectedWins:4,expectedGrossPayoutMinor:'9600',expectedHouseGgrMinor:'400'}),
 exactWinCountGuaranteed:false});
