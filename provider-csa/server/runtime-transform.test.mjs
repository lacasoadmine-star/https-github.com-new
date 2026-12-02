import test from 'node:test';import assert from 'node:assert/strict';
import {attachCsaRuntime,ORIGINAL_FETCH,CSA_FETCH} from './runtime-transform.mjs';
const before='/* all prior math and route code */\nBun.serve({ hostname: "0.0.0.0", port: Number(process.env.PORT || 3e3), fetch: '+ORIGINAL_FETCH+' });\n/* prior final logging */';
test('one exact final fetch insertion retains every other current-runtime byte',()=>{const r=attachCsaRuntime(before);assert.equal(r.source.replace('fetch: '+CSA_FETCH,'fetch: '+ORIGINAL_FETCH),before);assert.equal(r.report.oldSourceRestorable,true);assert(r.source.includes('service.pool'));});
test('missing/duplicate/previously installed fetch anchors fail before a candidate is built',()=>{for(const s of ['Bun.serve({fetch:other})',before+before,attachCsaRuntime(before).source])assert.throws(()=>attachCsaRuntime(s));});
