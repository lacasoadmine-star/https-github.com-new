import pg from 'pg';
import {createStandaloneWallet} from './standalone.mjs';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:6,connectionTimeoutMillis:2000,idleTimeoutMillis:10000});
pool.on('error',()=>console.error(JSON.stringify({event:'csa_database_connection_error'})));
export const closeWalletPool=()=>pool.end();
export default await createStandaloneWallet({pool,env:process.env,onError:error=>console.error(JSON.stringify(error))});
