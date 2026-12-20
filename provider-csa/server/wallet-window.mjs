// The HTTP work window applies to accepted wallet requests only. Incomplete
// uploads and public authentication still have their own, short deadlines.
export const WALLET_WAIT_MS=60*60*1000;
export function walletServer(server){
 server.requestTimeout=10000;
 server.headersTimeout=10000;
 server.keepAliveTimeout=5000;
 server.setTimeout(WALLET_WAIT_MS);
 return server;
}
