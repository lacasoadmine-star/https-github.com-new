// Evaluates before the untouched private wallet module's top-level bootstrap.
import{readFileSync}from'node:fs';import{createHash}from'node:crypto';import{gunzipSync}from'node:zlib';import pg from'pg';
import{installWalletSchemaGuard}from'./wallet-repeat-schema.mjs';
import{installPaymentScope,installPaymentRuleErrors}from'./payment-scope-install.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex'),privateHash='52d1cf196dd60ce86208738155c153028e60ab81f18c96d91cb24c8688babaed';
const diskHash=hash(readFileSync(new URL('./wallet.mjs',import.meta.url)));
// Production retains its public bootstrap on disk; the existing verified
// --import loader supplies the private module in memory after its isolated QA.
if(diskHash!==privateHash){
 const parts=[1,2,3,4].map(n=>process.env['SUPERWIN_SPIN_SOURCE_'+n]);
 const loader=process.execArgv.find(arg=>arg.startsWith('--import=data:text/javascript;base64,'));
 if(diskHash!=='71c78fcdd26532dc688bd0ee661d20b874e8d3f842d2bcce09491ad10e512db7'||parts.some(p=>!p)||!loader||hash(Buffer.from(loader.split('base64,')[1],'base64'))!=='9390ebb8f57d61c249dce7c5cefb4c4f9d262bb138990435e508b5c3c7afc72c'||hash(gunzipSync(Buffer.from(parts.join(''),'base64')))!==privateHash)throw Error('WALLET_REPEAT_SOURCE_DRIFT');
}
installWalletSchemaGuard(pg.Client.prototype);
const paymentSetup=new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:2000,idleTimeoutMillis:1000});
try{await installPaymentScope(paymentSetup);}finally{await paymentSetup.end();}
installPaymentRuleErrors(pg.Client.prototype);
