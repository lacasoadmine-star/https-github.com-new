import type {Server} from 'node:http';
export declare const WALLET_WAIT_MS:number;
export declare function walletServer<T extends Server>(server:T):T;
