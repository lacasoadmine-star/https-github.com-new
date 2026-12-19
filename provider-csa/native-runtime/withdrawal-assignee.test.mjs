import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { WITHDRAWAL_AGENT_PATCHES } from '../server/native-withdrawal-agent-plan.mjs';
import { requireWithdrawalAssignee } from './withdrawal-assignee.mjs';

const [lookup, settle] = WITHDRAWAL_AGENT_PATCHES.slice(3,5).map(pair => pair[1]);
const fixture = lookup + '\n' + settle;
const [sql, guard] = requireWithdrawalAssignee(fixture).split('\n');
const query = new Function('i','r','e','return ["'+sql+'];');
const verify = new (async function(){}).constructor('In','i','a','o','s','r','B', guard);
const player = {id:'p',public_id:'123',parent_id:'master'};
const request = {player_id:'123',code:'14253'};
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE withdrawals(id,amount,status,created_at,paid_by,user_id,method,cash_code,agent_id)');
const insert = db.prepare("INSERT INTO withdrawals VALUES(1,100,'pending',1,NULL,'p','agent','14253',?)");
const staff = ['sub','agent','super','master','owner'];
for (const assigned of [...staff,null,'']) {
  test('stored assignee '+JSON.stringify(assigned), async () => {
    db.exec('DELETE FROM withdrawals');
    insert.run(assigned);
    for (const id of staff) {
      const [statement,params] = query(player,request,{id});
      assert.equal(params.length,3);
      const find = db.prepare(statement);
      const matches = values => !!find.get(Object.fromEntries(values.map((v,k)=>['$'+(k+1),v])));
      assert.equal(matches(params),assigned===id);
      assert.equal(matches(['other',request.code,id]),false);
      assert.equal(matches(['p','00000',id]),false);
      const check = r => verify(async()=>{},null,{id},player,{agent_id:assigned},r,()=>{throw Error('denied')});
      if (assigned===id) await check(request);
      else await assert.rejects(check(request),/denied/);
      await assert.rejects(check({...request,player_id:'other'}),/denied/);
    }
  });
}
test('reject missing or duplicate anchors',()=>{
  for (const invalid of [lookup,settle,fixture+fixture]) assert.throws(()=>requireWithdrawalAssignee(invalid),/DRIFT/);
});
