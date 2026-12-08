import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path=new URL('../releases/etb-20261208/assets.mjs',import.meta.url);
const source=readFileSync(path,'utf8'),data=JSON.parse(source.slice(source.indexOf('=')+1).trim().replace(/;$/,''));
const baseline=JSON.parse(readFileSync(new URL('./assets-baseline.json',import.meta.url),'utf8'));
const digest=s=>createHash('sha256').update(s).digest('hex');
for(const [name,record] of Object.entries(baseline)){
 if(name==='play-session.mjs')continue;
 if(data[name]?.type!==record.type||digest(data[name]?.body||'')!==record.sha256)throw Error('Unrelated asset changed: '+name);
}
for(const [name,file] of [['play-session.mjs','play-session.mjs'],['play-heartbeat.mjs','heartbeat.mjs']]){
 data[name]={type:'application/javascript; charset=utf-8',body:readFileSync(new URL(file,import.meta.url),'utf8')};
}
writeFileSync(path,'export const assets='+JSON.stringify(data)+';\n');
console.info(JSON.stringify({assets:Object.keys(data).length,preserved:Object.keys(baseline).length-1,changed:['play-session.mjs'],added:['play-heartbeat.mjs']}));
