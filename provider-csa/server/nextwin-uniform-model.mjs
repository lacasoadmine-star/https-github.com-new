import {randomInt} from 'node:crypto';

// This version belongs to a new, disclosed operator model. It is never an
// override of a provider's game, paytable, callback or accepted round.
export const MODEL_VERSION='nextwin-uniform-4-85-v1';
export const TIERS=Object.freeze([
 Object.freeze({weight:9600,multiplier:0}),
 Object.freeze({weight:260,multiplier:5}),
 Object.freeze({weight:100,multiplier:20}),
 Object.freeze({weight:32,multiplier:60}),
 Object.freeze({weight:8,multiplier:410}),
]);
export const MODEL_RULES=Object.freeze({version:MODEL_VERSION,total_weight:10000,
 hit_rate:'0.04',loss_rate:'0.96',theoretical_rtp:'0.85',min_bet_minor:'100',
 max_bet_minor:'4000000',currency:'ETB',scope:'operator-owned-model-only',
 provider_games_modified:false,tiers:TIERS,
 explanation:'Independent rounds use identical published weights for every player. These are long-run expectations, not guaranteed results in any number of rounds.'});
export function tierForRoll(roll){
 if(!Number.isSafeInteger(roll)||roll<0||roll>=10000)throw Error('INVALID_RANDOM_ROLL');
 let limit=0;for(const tier of TIERS){limit+=tier.weight;if(roll<limit)return tier;}
 throw Error('INVALID_MODEL_WEIGHTS');
}
export function evaluateUniformRound(betMinor,{randomBelow=randomInt}={}){
 if(typeof betMinor!=='string'||!/^\d{1,7}$/.test(betMinor))throw Error('INVALID_BET_MINOR');
 const bet=BigInt(betMinor);
 if(bet<100n||bet>4000000n)throw Error('BET_OUT_OF_RANGE');
 const roll=randomBelow(10000),tier=tierForRoll(roll),win=bet*BigInt(tier.multiplier);
 return Object.freeze({model_version:MODEL_VERSION,roll,status:win>0n?'win':'loss',
  multiplier:String(tier.multiplier),bet_minor:bet.toString(),win_minor:win.toString(),currency:'ETB'});
}
