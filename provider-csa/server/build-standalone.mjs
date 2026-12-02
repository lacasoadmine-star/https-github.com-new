import {build} from 'esbuild';import {readFile,writeFile,mkdir}from'node:fs/promises';import{createHash}from'node:crypto';
const root=new URL('./',import.meta.url),output=new URL('release/csa-wallet-standalone-r1.tsx',root);
await mkdir(new URL('release/',root),{recursive:true});
await build({entryPoints:[new URL('function-entry.mjs',root).pathname],outfile:output.pathname,bundle:true,platform:'node',format:'esm',target:'es2022',minify:true,legalComments:'none',loader:{'.sql':'text'},external:['pg']});
let source=await readFile(output,'utf8');if(source.split('from"pg"').length!==2)throw Error('CSA_PG_IMPORT_ANCHOR');source=source.replace('from"pg"','from"pg@8.23.1"');await writeFile(output,source);
const pin={schema:'csa-wallet-standalone-r1',file:'csa-wallet-standalone-r1.tsx',bytes:Buffer.byteLength(source),sha256:createHash('sha256').update(source).digest('hex'),onlyRoutes:['/health','/api/csa/wallet','/api/csa/session'],canonicalWallet:true,unrelatedRuntimeBytes:0};await writeFile(new URL('release/standalone-pin.json',root),JSON.stringify(pin,null,2)+'\n');console.log(JSON.stringify(pin));
