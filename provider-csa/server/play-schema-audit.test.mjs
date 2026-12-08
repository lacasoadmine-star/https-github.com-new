import assert from 'node:assert/strict';
import test from 'node:test';
import {auditPlaySchema} from './play-schema-audit.mjs';
test('audit uses a read-only transaction and rolls back on errors without logging exception contents',async()=>{
 const queries=[],logs=[];let released=false,ended=false;
 const client={async query(sql){queries.push(sql);if(sql.startsWith('SELECT'))throw Error('private-fixture-database-error');return {rows:[]};},release(){released=true;}};
 await auditPlaySchema(()=>({connect:async()=>client,end:async()=>{ended=true;}}),r=>logs.push(r));
 assert.equal(queries[0],'BEGIN READ ONLY');assert.equal(queries.at(-1),'ROLLBACK');assert(released&&ended);assert.deepEqual(logs,[{event:'superwin_play_schema_audit',unavailable:true}]);assert.doesNotMatch(JSON.stringify(logs),/private-fixture/);
});
