// Exact-pinned M40 only.
export const ID='ssg72_multi_hot_40_v1',THUMB='/assets/ssg72-m40-official.webp',URL='https://cdn.prod.website-files.com/68263adafcf8918559aaa083/6a30204d1c04a2b78c52cc17_493x617%20(12)%20(1).webp',CATALOG='/zplay-player-20261119-play-now-r1/catalog-data.mjs';
const P={mathVersion:'m40-own-9674275995-v1',engineVersion:'ssg72-m40-strip24-20261201-v1',mathSha256:'c21127c7cbf735a425729f63b5bb649802401a06d83956e383124b1f704fd9a4'};
export function adapt(c,m){
 if(m?.id!==ID||m.enabled!==true||m.currency!=='ETB'||m.reels!==5||m.rows!==4||m.paylines!==40||Object.keys(P).some(k=>m[k]!==P[k]))return c;
 const path='/games/'+ID,card=g=>({...g,id:ID,nativeId:ID,name:'Multi Hot 40',type:'slots',category:'Slots',studio:'SmartSoft Gaming',provider:'SmartSoft Gaming',available:true,enabled:true,demo:false,thumbnail:THUMB,launch:path,new:true,badge:'NEW',reels:5,rows:4,lines:40,implementation:'Independent Superwin engine; native SmartSoft presentation',official_provider_game:false,...P});
 if(typeof c==='string')try{let count=0;const n=c.replace(/\{\s*"id": "ind74_official_multihot40",[\s\S]*?\n  \}/g,s=>{count++;const g=JSON.parse(s);if(g.sourceKey!=='multihot40'||g.accountPath!=='/games/multihot40_native')throw 0;return JSON.stringify({...card(g),sourceKey:ID,edition:'NEW',accountPath:path,pagePath:path,detailsPath:path,cover:THUMB});});return count===1?n:c;}catch{return c;}
 if(c?.portal!=='player'||!Array.isArray(c.games))return c;
 let found=false;const games=c.games.flatMap(g=>{if(g.id!=='multihot40_native'&&g.id!==ID)return[g];if(found)return[];found=true;return[card(g)];});
 if(!found)games.unshift(card({}));return{...c,games};
}
