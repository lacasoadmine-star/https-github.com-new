// Multi Hot40 public paytable arithmetic, independent of presentation and RNG.
// Reference: native72-20261119/changes/batch01/server/multihot40-reference.mjs
// at2accb6c29b02be1ec42d34d01d5894fd7e47fc61. Complete paths must come from
// this title's own verified reference; this module does not invent them.
export const M40_SYMBOLS=Object.freeze(['seven','bell','grapes','watermelon','cherry','orange','plum','lemon']);
export const M40_COEFFICIENTS=Object.freeze([[20,200,500],[15,100,200],[10,50,100],[10,50,100],[5,10,50],[5,10,50],[5,10,50],[5,10,50]].map(Object.freeze));
const frozen=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(frozen);Object.freeze(value);}return value;};
const valid=value=>{if(!value)throw Error('M40_PUBLIC_REFERENCE_INVALID');};
export function decodeM40ReferenceGrid(raw){
 valid(Array.isArray(raw)&&raw.length===20&&raw.every(n=>Number.isInteger(n)&&n>=0&&n<8));
 return frozen(Array.from({length:4},(_,row)=>raw.slice(row*5,row*5+5).map(n=>M40_SYMBOLS[n])));
}
export function createM40ReferenceQuote(paylinePaths){
 valid(Array.isArray(paylinePaths)&&paylinePaths.length===40&&new Set(paylinePaths.map(p=>JSON.stringify(p))).size===40&&
  paylinePaths.every(p=>Array.isArray(p)&&p.length===5&&p.every(r=>Number.isInteger(r)&&r>=0&&r<4)));
 const paths=frozen(structuredClone(paylinePaths));
 return function quote({grid,betMinor,wheel}={}){
  valid(Array.isArray(grid)&&grid.length===4&&grid.every(row=>Array.isArray(row)&&row.length===5&&row.every(s=>M40_SYMBOLS.includes(s))));
  valid(typeof betMinor==='bigint'&&betMinor>0n&&Number.isInteger(wheel)&&wheel>=1&&wheel<=5);
  const lines=[];let total=0n;
  paths.forEach((rows,index)=>{
   const first=grid[rows[0]][0],symbol=M40_SYMBOLS.indexOf(first);let count=1;
   while(count<5&&grid[rows[count]][count]===first)count++;
   if(count<3)return;
   const coefficient=M40_COEFFICIENTS[symbol][count-3],numerator=betMinor*BigInt(coefficient)*BigInt(wheel);
   total+=numerator;lines.push({lineId:index+1,path:[...rows],symbol:first,count,coefficient,
    payoutNumeratorMinor:String(numerator),payoutDenominator:'40'});
  });
  // Public DMO denominations divide exactly. A fractional operator denomination
  // needs its own verified settlement policy; do not silently round or clip it.
  return frozen({reels:5,rows:4,paylines:40,lines,wheel,betMinor:String(betMinor),
   payoutNumeratorMinor:String(total),payoutDenominator:'40',
   exactWinMinor:total%40n===0n?String(total/40n):null,requiresRoundingPolicy:total%40n!==0n,
   publicArithmeticOnly:true,providerProbabilitiesVerified:false,liveGameCompleted:false});
 };
}

/** Checks an ordinary public DEMO reply. Provider line.Win already includes
 * BetPerLine; treating it as a coefficient would multiply the stake twice. */
export function verifyM40PublicDemoReceipt(receipt,paths){
 valid(receipt?.LinePlay===40&&receipt.FoundationBet===1&&receipt.ChipCoef===0.01&&
  Number.isSafeInteger(receipt.BetPerLine)&&receipt.BetPerLine>0&&
  Number.isSafeInteger(receipt.TotalWin)&&receipt.TotalWin>=0&&Array.isArray(receipt.WinLinesStrips));
 const stake=40n*BigInt(receipt.BetPerLine),grid=decodeM40ReferenceGrid(receipt.Baraban);
 const result=createM40ReferenceQuote(paths)({grid,betMinor:stake,wheel:receipt.Multiplier});
 valid(result.exactWinMinor!==null&&BigInt(result.exactWinMinor)===BigInt(receipt.TotalWin));
 valid(receipt.WinLinesStrips.length===result.lines.length);
 const seen=new Set();
 for(const raw of receipt.WinLinesStrips){
  valid(Number.isInteger(raw.LineNumber)&&raw.LineNumber>=0&&raw.LineNumber<40&&!seen.has(raw.LineNumber));seen.add(raw.LineNumber);
  const line=result.lines.find(l=>l.lineId===raw.LineNumber+1);
  valid(line&&M40_SYMBOLS[raw.Strip]===line.symbol&&raw.StripCount===line.count&&
   Number.isSafeInteger(raw.Win)&&BigInt(raw.Win)===BigInt(line.coefficient)*BigInt(receipt.BetPerLine)&&
   JSON.stringify(raw.Indexes)===JSON.stringify(line.path.slice(0,line.count).map((row,col)=>row*5+col)));
 }
 return frozen({betMinor:String(stake),winMinor:result.exactWinMinor,wheel:receipt.Multiplier,
  winningLines:result.lines.length,completeLineArithmeticVerified:true,providerProbabilitiesVerified:false});
}
