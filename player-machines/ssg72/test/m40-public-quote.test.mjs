import assert from 'node:assert/strict';
import test from 'node:test';
import {createM40ReferenceQuote,decodeM40ReferenceGrid,M40_SYMBOLS} from '../multi-hot-40/public-quote.mjs';
// Distinct synthetic paths exercise arithmetic. They are not official40paths.
const paths=Array.from({length:40},(_,n)=>Array.from({length:5},(_,c)=>Math.floor(n/4**c)%4));
test('M40 decodes its20 row-major symbol cells without borrowing another title map',()=>{
 const raw=Array.from({length:20},(_,n)=>n%8),grid=decodeM40ReferenceGrid(raw);
 assert.equal(grid.length,4);assert.equal(grid[1][0],M40_SYMBOLS[5]);
 assert.throws(()=>decodeM40ReferenceGrid([...raw.slice(0,19),8]));
});
test('all40 seven lines with5x yield2500 times stake without payout clipping',()=>{
 const quote=createM40ReferenceQuote(paths),r=quote({grid:Array.from({length:4},()=>Array(5).fill('seven')),betMinor:40n,wheel:5});
 assert.equal(r.lines.length,40);assert.equal(r.exactWinMinor,'100000');assert.equal(r.requiresRoundingPolicy,false);
 assert.equal(r.providerProbabilitiesVerified,false);assert.equal(r.liveGameCompleted,false);
});
test('fractional public-line amount requires an explicit operator rounding policy',()=>{
 const grid=Array.from({length:4},()=>['seven','grapes','watermelon','orange','plum']);
 grid[0][0]=grid[0][1]=grid[0][2]='bell';
 const r=createM40ReferenceQuote(paths)({grid,betMinor:1n,wheel:1});
 assert.equal(r.lines.length,1);assert.equal(r.payoutNumeratorMinor,'15');assert.equal(r.payoutDenominator,'40');
 assert.equal(r.exactWinMinor,null);assert.equal(r.requiresRoundingPolicy,true);
});
test('M40 requires its complete distinct paths and valid wheel, cells and denomination',()=>{
 assert.throws(()=>createM40ReferenceQuote(paths.slice(0,39)));
 assert.throws(()=>createM40ReferenceQuote(Array.from({length:40},()=>paths[0])));
 const quote=createM40ReferenceQuote(paths),grid=Array.from({length:4},()=>Array(5).fill('lemon'));
 assert.throws(()=>quote({grid,betMinor:0n,wheel:1}));assert.throws(()=>quote({grid,betMinor:40n,wheel:6}));
 grid[0][0]='fox';assert.throws(()=>quote({grid,betMinor:40n,wheel:1}));
});
