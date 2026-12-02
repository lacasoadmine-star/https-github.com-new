import app from './wallet.mjs';
import {createWalletHttpServer} from './node-http.mjs';
const server=createWalletHttpServer(app);
server.listen(Number(process.env.PORT||3000),'0.0.0.0');
process.on('SIGTERM',()=>{server.close();server.closeIdleConnections();});
