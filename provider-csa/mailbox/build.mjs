import{build}from'esbuild';
await build({entryPoints:[new URL('./worker.mjs',import.meta.url).pathname],outfile:new URL('./release/mailbox.mjs',import.meta.url).pathname,bundle:true,format:'esm',platform:'browser',target:'es2022',external:['cloudflare:workers'],minify:false});
