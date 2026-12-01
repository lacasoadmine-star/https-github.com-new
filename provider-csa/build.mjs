import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url)),types={'index.html':'text/html; charset=utf-8','app.mjs':'application/javascript; charset=utf-8','style.css':'text/css; charset=utf-8','lobby.mjs':'application/javascript; charset=utf-8','lobby.css':'text/css; charset=utf-8'};
const assets={};for(const [name,type]of Object.entries(types))assets[name]={type,body:await readFile(path.join(root,'client',name),'utf8')};
await writeFile(path.join(root,'assets.mjs'),'export const assets='+JSON.stringify(assets)+';\n');console.log('Built5 provider presentation assets; no credentials.');
