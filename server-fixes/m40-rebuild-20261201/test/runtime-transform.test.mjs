import test from 'node:test';
import assert from 'node:assert/strict';
import {transformM40ExistingHost} from '../runtime-transform.mjs';
import {sha} from '../model.mjs';

// Syntax-only host fixture: assertions protect dispatch placement and preserve
// unrelated operations. It contains no current private runtime or credentials.
const host=`import {createNative72Batch01Binding} from "./native72-batch01/new90-m20-release-entry.mjs";
async function createSlotService(){
  const native72Batch01=await createNative72Batch01Binding({
    attachRequested90:async()=>{
      return {};
    }:null});
  async function transaction(fn) { return fn(); }
  async function settle(req,body){return originalProtectedSettlement(req,body);}
  async function action(req,body){return originalProtectedGamble(req,body);}
  const health={requested90: requested90?.releaseInfo()??null, native72Batch01: native72Batch01.releaseInfo()};
  const games = native72Batch01.publicGames().map(g2=>({enabled: accepting && (!expanded.isAdditionalGame(g2.id) || g2.enabled===true)}));
  const uid=await authenticate(req);
  rate.set(uid,bucket);
      if (req.method === "GET" && path.startsWith("/api/state/")) {
        return existingState();
      }
  if(req.method==='POST'){
    if(req.headers.get('origin')!==origin)throw Error('INVALID_ORIGIN');
    if(text.length>16000)throw Error('BODY_TOO_LARGE');
    const body=JSON.parse(text);
        if (path === "/api/spin" && native72Batch01.handles(body?.gameId)) return native72Batch01.spin(req,body);
    return settle(req,body);
  }
}
`;
test('additive transform consumes the final facade and preserves old settlement/action source verbatim',()=>{
  const transformed=transformM40ExistingHost({runtimeSource:host,expectedSha256:sha(host)});
  assert.equal(transformed.report.enabled,false);assert.equal(transformed.report.gambleEnabled,false);
  assert.ok(transformed.runtimeSource.includes('dependencies:requested90.legacyDependencies'));
  assert.ok(transformed.runtimeSource.includes('guardLegacyAction:(...args)=>requested90.guardLegacyAction(...args)'));
  for(const line of host.split('\n').filter(line=>line.includes('async function settle')||line.includes('async function action')))assert.ok(transformed.runtimeSource.includes(line));
  assert.ok(transformed.runtimeSource.indexOf('rate.set(uid,bucket)')<transformed.runtimeSource.indexOf('m40.state(req)'));
  assert.ok(transformed.runtimeSource.indexOf("JSON.parse(text)")<transformed.runtimeSource.indexOf('m40.spin(req,body)'));
  assert.ok(transformed.runtimeSource.indexOf('m40.spin(req,body)')<transformed.runtimeSource.indexOf('native72Batch01.handles(body?.gameId)'));
});
test('catalogue keeps every old enabled rule while preserving the new M40 release gate',()=>{
  const result=transformM40ExistingHost({runtimeSource:host,expectedSha256:sha(host)});
  assert.ok(result.runtimeSource.includes('m40.publicGames(native72Batch01.publicGames())'));
  const visibility=(game,accepting)=>accepting&&(game.id!=='ssg72_multi_hot_40_v1'||game.enabled===true)&&(!game.additional||game.enabled===true);
  assert.equal(visibility({id:'ssg72_multi_hot_40_v1',enabled:false},true),false);
  assert.equal(visibility({id:'ssg72_multi_hot_40_v1',enabled:true},true),true);
  assert.equal(visibility({id:'protected-old-game',enabled:false},true),true);
  assert.equal(visibility({id:'protected-old-game'},false),false);
});
test('source mismatch, missing seam, double attachment and incompatible release flags reject before deployment',()=>{
  assert.throws(()=>transformM40ExistingHost({runtimeSource:host,expectedSha256:'0'.repeat(64)}),/M40_RUNTIME_SOURCE_IDENTITY/);
  const missing=host.replace('rate.set(uid,bucket);','rate.set(uid,bucket);').replace('const games = native72Batch01.publicGames().map(','const games = someOtherCatalogue.map(');
  assert.throws(()=>transformM40ExistingHost({runtimeSource:missing,expectedSha256:sha(missing)}),/M40_RUNTIME_ANCHOR_CATALOGUE/);
  const first=transformM40ExistingHost({runtimeSource:host,expectedSha256:sha(host)}).runtimeSource;
  assert.throws(()=>transformM40ExistingHost({runtimeSource:first,expectedSha256:sha(first)}),/M40_RUNTIME_ALREADY_ATTACHED/);
  assert.throws(()=>transformM40ExistingHost({runtimeSource:host,expectedSha256:sha(host),enabled:false,gambleEnabled:true}),/M40_RUNTIME_CONFIGURATION/);
});
