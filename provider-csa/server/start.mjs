// Standalone distribution entry point. Production's existing node-host.mjs also
// retains the existing operator/withdrawal support routes on the same service.
import application,{closeWalletPool} from './release/official-app.mjs';
import {createWalletExpressServer}from'./release/express-server.mjs';
const server=createWalletExpressServer(application);
server.listen(Number(process.env.PORT||3000),'0.0.0.0');
for(const signal of['SIGTERM','SIGINT'])process.once(signal,()=>{server.close(()=>void closeWalletPool());server.closeIdleConnections();});
