// Test-only Worker: production entry has no inspect endpoint.
import {WithdrawalCodes as ActualWithdrawalCodes} from '../durable-entry.mjs';
import {createWithdrawalBridgeHandler} from '../durable-bridge.mjs';
export class WithdrawalCodes extends ActualWithdrawalCodes {
 inspect(){return this.ctx.storage.sql.exec('SELECT key,value FROM cash_state ORDER BY key').toArray();}
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname==='/__inspect'){const rows=await env.WITHDRAWAL_CODES.getByName(url.searchParams.get('name')).inspect();return Response.json(rows);}
 return await createWithdrawalBridgeHandler({namespace:env.WITHDRAWAL_CODES,allowedOrigins:['https://player.test','https://agent.test']})(request)||new Response('missing',{status:404});
}};
