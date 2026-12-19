import{build}from'esbuild';
await build({entryPoints:[new URL('./express-server.ts',import.meta.url).pathname],outfile:new URL('./release/express-server.mjs',import.meta.url).pathname,bundle:true,platform:'node',format:'esm',target:'node22',external:['express','pg'],sourcemap:false});
