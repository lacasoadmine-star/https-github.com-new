import {build}from'../server/node_modules/esbuild/lib/main.js';
import {readFile,writeFile}from'node:fs/promises';import{createHash}from'node:crypto';
const source=new URL('./primary-wallet-wrapper.mjs',import.meta.url),target=new URL('./primary-atomic-wrapper.mjs',import.meta.url);
await build({entryPoints:[source.pathname],outfile:target.pathname,bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,legalComments:'none'});
const bytes=await readFile(target);await writeFile(new URL('./primary-atomic-pin.json',import.meta.url),JSON.stringify({module:'csar1/player-wrapper.mjs',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),replaceModuleCount:1,retainAllOtherModules:true},null,2)+'\n');
