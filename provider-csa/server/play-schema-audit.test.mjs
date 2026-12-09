import test from 'node:test';
import assert from 'node:assert/strict';
import {auditPlaySchema} from './play-schema-audit.mjs';
test('startup schema inspection is read-only and never exports arbitrary fields or SQL errors',async()=>{
 const queries=[],logs=[];let released=false,closed=false;
 const pool={connect:async()=>({query:async sql=>{queries.push(sql);return {rows:[{table_schema:'sw_rebuild',table_name:'sessions',column_name:'expires',data_type:'bigint',private:'PRIVATE-DATA'}]};},release(){released=true;}}),async end(){closed=true;}};
 await auditPlaySchema(()=>pool,r=>logs.push(r));
 assert.equal(queries[0],'BEGIN READ ONLY');assert.equal(queries.at(-1),'ROLLBACK');assert(released&&closed);
 assert.doesNotMatch(JSON.stringify(logs),/PRIVATE-DATA/);assert.equal(logs[0].columns[0].column_name,'expires');
 await auditPlaySchema(()=>({connect:async()=>{throw Error('PRIVATE-DATA');},end:async()=>{}}),r=>logs.push(r));
 assert.deepEqual(logs.at(-1),{event:'superwin_play_schema_audit',unavailable:true});
});
