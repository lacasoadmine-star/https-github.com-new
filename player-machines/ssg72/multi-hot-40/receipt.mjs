import {validateRound} from '../../public/contract.mjs';
import {M40_LINE_PATHS} from './line-paths.mjs';
import {M40_SYMBOLS,M40_COEFFICIENTS,createM40ReferenceQuote} from './public-quote.mjs';
const quote=createM40ReferenceQuote(M40_LINE_PATHS),cents=v=>{if(typeof v!=='string'||!/^(0|[1-9]\d*)\.\d{2}$/.test(v))throw Error('M40_RECEIPT_AMOUNT');return BigInt(v.replace('.',''));};
export function verifyM40Model(model){
 if(model?.id!=='ssg72_multi_hot_40_v1'||model.reels!==5||model.rows!==4||model.paylines!==40||JSON.stringify(model.linePaths)!==JSON.stringify(M40_LINE_PATHS))throw Error('M40_MODEL_GEOMETRY');
 if(model.currency!=='ETB'||!model.rules||model.rules.lineDirection!=='left_to_right'||model.rules.minimumMatch!==3||model.rules.betAllocation!=='total_bet_divided_by_lines'||model.rules.scatter!==null||model.rules.wildSymbols?.length!==0||model.features?.freeSpins?.spins!==0)throw Error('M40_FOREIGN_FEATURE');
 if(!Array.isArray(model.symbols)||model.symbols.length!==8||new Set(model.symbols).size!==8||model.symbols.some(s=>!M40_SYMBOLS.includes(s))||JSON.stringify(model.wheel?.values)!==JSON.stringify([1,2,3,4,5])||!Number.isSafeInteger(model.maxWinMultiplier)||model.maxWinMultiplier<2500)throw Error('M40_INCOMPLETE_MODEL_PIN');
 for(let i=0;i<M40_SYMBOLS.length;i++)for(let n=3;n<=5;n++)if(model.paytable?.[M40_SYMBOLS[i]]?.[n]!==M40_COEFFICIENTS[i][n-3])throw Error('M40_PUBLIC_PAYTABLE_MISMATCH');
 if(Object.keys(model.paytable).length!==8||!Array.isArray(model.strips)||model.strips.length!==5||model.strips.some(s=>!Array.isArray(s)||!s.length||s.some(v=>!M40_SYMBOLS.includes(v))))throw Error('M40_FOREIGN_REEL_SYMBOL');
 if(!model.betLevels?.length||model.betLevels.some(bet=>cents(bet)<=0n||cents(bet)%40n!==0n))throw Error('M40_DENOMINATION_POLICY_UNVERIFIED');
 return model;
}
export function verifyM40Receipt(receipt,model,bet){
 verifyM40Model(model);validateRound(receipt,model,bet);
 const expected=quote({grid:receipt.grid,betMinor:cents(bet),wheel:receipt.wheelMultiplier});
 if(expected.exactWinMinor===null||receipt.maxWinCapped||cents(receipt.finalWin)!==BigInt(expected.exactWinMinor))throw Error('M40_PUBLIC_PAYOUT_MISMATCH');
 return receipt;
}
