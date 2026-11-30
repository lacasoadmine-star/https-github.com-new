import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {M40_LINE_PATHS} from '../multi-hot-40/line-paths.mjs';
import {createM40ReferenceQuote} from '../multi-hot-40/public-quote.mjs';
const evidence=JSON.parse(await readFile(new URL('../multi-hot-40/reference.json',import.meta.url)));
test('M40 complete ordered paths are bound to the current official alpha-visible native art',()=>{
 assert.equal(evidence.title,'Multi Hot40');assert.equal(evidence.productionApproved,false);
 assert.deepEqual(M40_LINE_PATHS,evidence.lineArt.paths);assert.equal(M40_LINE_PATHS.length,40);
 assert.equal(new Set(M40_LINE_PATHS.map(String)).size,40);
 assert.equal(evidence.lineArt.probeCountPerColumn,3);assert.ok(evidence.lineArt.maximumDeviationPixels<20);
 assert.equal(evidence.lineArt.measurements.length,40);
 for(const measure of evidence.lineArt.measurements){assert.ok(evidence.resources.some(r=>r.sha256===measure.atlasSha256));assert.ok(evidence.resources.some(r=>r.sha256===measure.metadataSha256));}
});
test('M40 native path39 pays only its own four-row V, preserving one-based line ID',()=>{
 const grid=[['seven','bell','bell','bell','seven'],['bell','seven','bell','seven','bell'],['bell','bell','seven','bell','bell'],['bell','bell','bell','bell','bell']];
 const quote=createM40ReferenceQuote(M40_LINE_PATHS)({grid,betMinor:40n,wheel:3});
 const v=quote.lines.find(l=>l.lineId===39);assert.ok(v);assert.deepEqual(v.path,[0,1,2,1,0]);assert.equal(v.symbol,'seven');assert.equal(v.count,5);assert.equal(v.payoutNumeratorMinor,'60000');
 grid[2][2]='lemon';assert.equal(createM40ReferenceQuote(M40_LINE_PATHS)({grid,betMinor:40n,wheel:3}).lines.some(l=>l.lineId===39),false);
});

test('fresh official M40 replies agree with all native paths, denomination and wheel arithmetic',async()=>{
 const {verifyM40PublicDemoReceipt}=await import('../multi-hot-40/public-quote.mjs');
 const fixtures=JSON.parse(await readFile(new URL('../multi-hot-40/demo-receipts.json',import.meta.url)));
 const verified=fixtures.receipts.map(r=>verifyM40PublicDemoReceipt(r,M40_LINE_PATHS));
 assert.equal(verified.length,3);assert.ok(verified.some(r=>r.winningLines===4&&r.betMinor==='80'&&r.winMinor==='150'));
 const winning=structuredClone(fixtures.receipts.find(r=>r.TotalWin>0));
 winning.WinLinesStrips[0].Win*=winning.BetPerLine;assert.throws(()=>verifyM40PublicDemoReceipt(winning,M40_LINE_PATHS));
 const missing=structuredClone(fixtures.receipts.find(r=>r.TotalWin>0));missing.WinLinesStrips.pop();assert.throws(()=>verifyM40PublicDemoReceipt(missing,M40_LINE_PATHS));
});
