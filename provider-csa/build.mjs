import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url)),types={'brand.mjs':'application/javascript; charset=utf-8','preferences.mjs':'application/javascript; charset=utf-8','brand-shell.mjs':'application/javascript; charset=utf-8','brand.css':'text/css; charset=utf-8','brand-promo.svg':'image/svg+xml','game.html':'text/html; charset=utf-8','game.mjs':'application/javascript; charset=utf-8','game.css':'text/css; charset=utf-8','withdrawal.css':'text/css; charset=utf-8','dashboard-r3.css':'text/css; charset=utf-8','dashboard-r3.mjs':'application/javascript; charset=utf-8'};
types['play-resume.mjs']='application/javascript; charset=utf-8';
const assets={};for(const [name,type]of Object.entries(types))assets[name]={type,body:await readFile(path.join(root,'client',name),'utf8')};
for(const [name,file,type]of [['nextwin-player.mjs','player.mjs','application/javascript; charset=utf-8'],['nextwin-player.css','player.css','text/css; charset=utf-8']])assets[name]={type,body:await readFile(path.join(root,'nextwin-brand',file),'utf8')};
await writeFile(path.join(root,'assets.mjs'),'export const assets='+JSON.stringify(assets)+';\n');console.log('Built '+Object.keys(assets).length+' provider presentation assets; no credentials.');
