// Evaluates before the untouched private wallet module's top-level bootstrap.
import{readFileSync}from'node:fs';import{createHash}from'node:crypto';import pg from'pg';
import{installWalletSchemaGuard}from'./wallet-repeat-schema.mjs';
const source=readFileSync(new URL('./wallet.mjs',import.meta.url));
if(createHash('sha256').update(source).digest('hex')!=='52d1cf196dd60ce86208738155c153028e60ab81f18c96d91cb24c8688babaed')throw Error('WALLET_REPEAT_SOURCE_DRIFT');
installWalletSchemaGuard(pg.Client.prototype);
