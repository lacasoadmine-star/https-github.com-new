import pg from 'pg';
import {createStandaloneWallet} from './standalone.mjs';
import {createLocalRoutes} from './local-routes.mjs';
import {createAgentOperations} from './agent-operations.mjs';
import agentSchema from './agent-schema.sql';
import supportSchema from './support-schema.sql';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:6,connectionTimeoutMillis:2000,idleTimeoutMillis:10000});
const overviewPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:1000,idleTimeoutMillis:1000});
const localPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:1000,idleTimeoutMillis:1000});
localPool.on('error',()=>console.error(JSON.stringify({event:'local_database_connection_error'})));
overviewPool.on('error',()=>console.error(JSON.stringify({event:'dashboard_database_connection_error'})));
pool.on('error',()=>console.error(JSON.stringify({event:'csa_database_connection_error'})));
export const closeWalletPool=()=>Promise.all([pool.end(),overviewPool.end(),localPool.end()]);
const report=error=>console.error(JSON.stringify(error));
const app=await createStandaloneWallet({pool,overviewPool,env:process.env,onError:report});
const local=await createLocalRoutes({pool:localPool,readPool:overviewPool,env:process.env,onError:report});
let agentReady=false,migrationClient;try{migrationClient=await localPool.connect();await migrationClient.query(agentSchema);await migrationClient.query(supportSchema);agentReady=true;}catch(e){await migrationClient?.query('ROLLBACK').catch(()=>{});report({event:'agent_schema_initialization_failed',code:e.code||'UNKNOWN'});}finally{migrationClient?.release();}
const agentOps=createAgentOperations({pool:localPool,onError:report});
export default {async fetch(request){if(new URL(request.url).pathname==='/health'){const r=await app.fetch(request),data=await r.json();return Response.json({...data,localEngineReady:local.ready,agentOperationsReady:agentReady},{status:r.ok&&local.ready?200:503,headers:{'cache-control':'no-store'}});}return await agentOps(request)??await local(request)??app.fetch(request);}};
