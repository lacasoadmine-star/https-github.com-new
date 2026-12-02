// Test-only wrapper. Production exports the original class, never these inspectors.
import {RequestSecurity as ActualRequestSecurity} from '../durable-entry.mjs';
import {handleRequestGate,internalReadRequest} from '../gate.mjs';
export class RequestSecurity extends ActualRequestSecurity {
 constructor(ctx,env){super(ctx,env);this.guard.now=()=>Number(env.FIXTURE_NOW);}
 inspect(){return this.guard?this.ctx.storage.sql.exec('SELECT key,value FROM request_guard_state ORDER BY key').toArray():[];}
 async cleanupFixture(){const scheduled=await this.ctx.storage.getAlarm();await this.alarm();return{scheduled,rows:this.inspect()};}
 expire(age=600001){const row=this.guard.get('reputation');if(!row)throw Error('fixture has no reputation');row.checkedAt=this.guard.now()-age;row.expiresAt=this.guard.now()-1;this.guard.put('reputation',row);return true;}
}
export default{async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname==='/__inspect')return Response.json(await env.REQUEST_GUARD.getByName(url.searchParams.get('name')).inspect());
 if(url.pathname==='/__expire')return Response.json(await env.REQUEST_GUARD.getByName(url.searchParams.get('name')).expire(Number(url.searchParams.get('age')||600001)));
 if(url.pathname==='/__cleanup')return Response.json(await env.REQUEST_GUARD.getByName(url.searchParams.get('name')).cleanupFixture());
 if(url.pathname==='/__signed-read')return handleRequestGate(await internalReadRequest(new Request('https://gate/api/me',{headers:{cookie:'fixture-cookie'}}),env),env);
 return handleRequestGate(request,env);
}};
