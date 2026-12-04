export const TEXT_RELEASE='nextwin-text-20261204-r1';
export function applyNextwinText(worker,source){
 if(typeof worker!=='string'||worker.split("e.setInnerContent('Nextwin');").length!==2)throw Error('WORKER_TEXT_ANCHOR_CHANGED');
 if(!source.startsWith('export const assets='))throw Error('ASSET_FORMAT_CHANGED');
 const assets=JSON.parse(source.slice(source.indexOf('=')+1,source.lastIndexOf(';')));
 const changed=[];
 function replace(name,before,after){
  const file=assets[name];if(!file||!file.body.includes(before))throw Error('TEXT_ANCHOR_CHANGED:'+name);
  file.body=file.body.replaceAll(before,after);if(!changed.includes(name))changed.push(name);
 }
 replace('brand.mjs',"replace(brandPattern,'Nextwin')","replace(brandPattern,'Nextwin.bet')");
 replace('brand.mjs','const title=replace(document.title);',"const view=new URL(location.href).searchParams.get('view');const title=view==='games'?'Nextwin games':view==='casino'?'Nextwin-casino':'Nextwin.bet';");
 replace('brand.mjs','nextwin-20261203-r1',TEXT_RELEASE);
 replace('brand-shell.mjs',"'Nextwin'","'Nextwin.bet'");
 replace('brand-shell.mjs',"'Nextwin player promotion'","'Nextwin.bet player promotion'");
 replace('brand.css',"content:'Nextwin'","content:'Nextwin.bet'");
 replace('brand.css','nextwin-20261203-r1',TEXT_RELEASE);
 replace('brand-promo.svg','>Nextwin</text>','>Nextwin.bet</text>');
 replace('brand-promo.svg','Nextwin · Instant access','Nextwin.bet · Instant access');
 replace('game.html','Nextwin · Game','Nextwin games');
 replace('game.html','id="title">Nextwin<','id="title">Nextwin games<');
 replace('game.html','direct-handoff-20261203-r1',TEXT_RELEASE);
 replace('game.mjs',"gameName+' · Nextwin'","gameName+' · Nextwin games'");
 replace('dashboard-r3.css',"content:'Nextwin'","content:'Nextwin.bet'");
 worker=worker.replace("e.setInnerContent('Nextwin');","e.setInnerContent('Nextwin.bet');")
  .replaceAll('nextwin-20261203-r2',TEXT_RELEASE)
  .replaceAll('nextwin-20261203-r1',TEXT_RELEASE)
  .replaceAll('entry-reference-20261204-r1',TEXT_RELEASE);
 return {worker,assets:'export const assets='+JSON.stringify(assets)+';\n',changed};
}
