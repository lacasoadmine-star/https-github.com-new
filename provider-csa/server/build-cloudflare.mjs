import {build} from 'esbuild';
import {builtinModules} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {OFFICIAL_CALLBACK_ACTIONS,OFFICIAL_CLIENT_PATHS} from './route-contract.mjs';
const root=new URL('./',import.meta.url),file=new URL('release/csa-wallet-cloudflare-r1.mjs',root);
await build({entryPoints:[new URL('cloudflare-entry.mjs',root).pathname],outfile:file.pathname,bundle:true,platform:'node',format:'esm',target:'es2022',minify:true,legalComments:'none',loader:{'.sql':'text'},external:[...builtinModules,...builtinModules.map(s=>'node:'+s),'cloudflare:sockets','cloudflare:workers','pg-native'],banner:{js:'import{createRequire}from"node:module";const require=createRequire("/bundle/entry.mjs");'}});
const source=await readFile(file),pin={schema:'csa-cloudflare-wallet-r1',file:'csa-wallet-cloudflare-r1.mjs',bytes:source.length,sha256:createHash('sha256').update(source).digest('hex'),database:'existing canonical PostgreSQL only',missingSecret:'DATABASE_URL: use the original Postgres DATABASE_PUBLIC_URL',routes:['/health','/api/csa/wallet','/api/csa/session',...Object.keys(OFFICIAL_CALLBACK_ACTIONS),...OFFICIAL_CLIENT_PATHS]};
await writeFile(new URL('release/cloudflare-pin.json',root),JSON.stringify(pin,null,2)+'\n');console.log(JSON.stringify(pin));
