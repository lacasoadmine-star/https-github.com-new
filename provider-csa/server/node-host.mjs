import app from './wallet.mjs';
import {createWalletHttpServer} from './node-http.mjs';
import pg from 'pg';
import {createSchemaDiagnostic} from './schema-diagnostic.mjs';
const diagnostic=createSchemaDiagnostic({createPool:()=>new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:1500,idleTimeoutMillis:1000})});
const server=createWalletHttpServer({async fetch(request){return await diagnostic(request)||app.fetch(request);}});
server.listen(Number(process.env.PORT||3000),'0.0.0.0');
process.on('SIGTERM',()=>{server.close();server.closeIdleConnections();});
