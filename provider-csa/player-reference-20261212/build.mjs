import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {dirname,join} from 'node:path';
const output=process.argv[2];if(!output)throw Error('Pass an empty output directory');
const here=new URL('./',import.meta.url),hash=s=>createHash('sha256').update(s).digest('hex');
const baseline=JSON.parse(gunzipSync(Buffer.from(await readFile(new URL('baseline.modules.json.gz.b64',here),'utf8'),'base64')));
const manifest=JSON.parse(await readFile(new URL('baseline-manifest.json',here),'utf8'));
if(Object.keys(baseline).length!==45)throw Error('PROVIDER_MODULE_COUNT');
for(const[name,source]of Object.entries(baseline)){
 if(hash(source)!==manifest.modules[name])throw Error('PROVIDER_BASELINE_DRIFT '+name);
}
const once=(s,a,b)=>{if(s.split(a).length!==2)throw Error('SOURCE_ANCHOR_CHANGED '+a.slice(0,80));return s.replace(a,b);};
const revision='reference-20261212-r2';
let assets=JSON.parse(baseline['assets.mjs'].slice('export const assets='.length).trim().replace(/;$/,''));
const oldPreferences='/csa-assets-r3/preferences.mjs?v=unified-back-20261206-r8';
const newPreferences='/csa-assets-r3/preferences.mjs?v='+revision;
for(const asset of Object.values(assets))asset.body=asset.body.replaceAll(oldPreferences,newPreferences);
assets['preferences.mjs'].body+='\n'+await readFile(new URL('play-form.mjs',here),'utf8');
assets['brand.mjs'].body=once(assets['brand.mjs'].body,"const title=view==='games'?'Superwin | Player Games':view==='casino'?'Superwin | Casino':'Superwin | Player Games';","const title='Superwin';");
// One canonical preferences module owns all launch locks; refresh the referring modules.
const versioned=new Set(['brand.mjs','brand-shell.mjs','catalogue-controls.mjs','catalogue-play.mjs','dashboard-catalogue.mjs','play-resume.mjs','play-recover.mjs','play-session.css','dashboard-r3.css']);
const versionUrls=s=>s.replace(/(\/csa-assets-r3\/([a-z0-9-]+\.(?:mjs|css)))\?[^\s'"<>;]+/g,(whole,path,name)=>versioned.has(name)?path+'?v='+revision:whole);
for(const asset of Object.values(assets))asset.body=versionUrls(asset.body);
assets['dashboard-catalogue.mjs'].body=once(assets['dashboard-catalogue.mjs'].body,'readLikedGames,preparePlayLink,beginPlay','readLikedGames,preparePlayLink,beginPlay,createPlayForm');
assets['dashboard-catalogue.mjs'].body=once(assets['dashboard-catalogue.mjs'].body,"const play=el('a','csa-hero-play','Play · ETB');play.href=g.playPath;play.setAttribute('aria-label','Play · ETB · '+g.title);preparePlayLink(play);","const play=createPlayForm(g.playPath,'Play · ETB','csa-hero-play');play.querySelector('button').setAttribute('aria-label','Play · ETB · '+g.title);");
assets['dashboard-r3.css'].body+='\n'+await readFile(new URL('layout.css',here),'utf8');
// Give the official studio the full visible game area. Existing session/back logic stays.
assets['play-session.css'].body+='\nbody{display:block}main{position:fixed;inset:0;width:100%;height:100%;height:100dvh}header{display:none}header:has(#retry-play:not([hidden])){display:flex;position:fixed;inset:0 0 auto;min-height:44px;z-index:2}';
baseline['assets.mjs']='export const assets='+JSON.stringify(assets)+';\n';
let dashboard=baseline['dashboard-patch.mjs'].replaceAll(oldPreferences,newPreferences);
dashboard=once(dashboard,'createLikeButton,preparePlayLink','createLikeButton,preparePlayLink,createPlayForm');
dashboard=once(dashboard,"\"linkFor(game,game.playPath||game.accountPath,'Play · ETB','restored-sheet-play')\"","\"createPlayForm(game.playPath||game.accountPath,'Play · ETB','restored-sheet-play')\"");
dashboard=once(dashboard,"\"linkFor(game,game.playPath||game.accountPath,'Play · ETB','restored-game-account')\"","\"createPlayForm(game.playPath||game.accountPath,'Play · ETB','restored-game-account')\"");
baseline['dashboard-patch.mjs']=versionUrls(dashboard);
baseline['worker.mjs']=versionUrls(baseline['worker.mjs'].replace("e.setInnerContent('Superwinnbet')","e.setInnerContent('Superwin')"));
baseline['play-shell.mjs']=versionUrls(baseline['play-shell.mjs']);
baseline['launch-retry.mjs']=baseline['launch-retry.mjs'].replace(' · Superwinnbet',' · Superwin');
let navigation=baseline['video-navigation-20261211/client.mjs'];
navigation=once(navigation,'  function onClick(event) {',`  function onSubmit(event) {
    if(disposed||event.defaultPrevented)return;
    const form=event.target;
    if(!form?.matches?.('form.sw-launch-form')||form.method.toLowerCase()!=='post')return;
    let target;try{target=new URL(form.action,win.location.href);}catch{return;}
    const modes=new win.FormData(form).getAll('mode');
    if(target.origin!==win.location.origin||target.search||target.hash||!/^\\/games\\/csa_[a-z0-9_-]{1,64}$/.test(target.pathname)||modes.length!==1||modes[0]!=='real')return;
    remember();try{win.sessionStorage.setItem(returnKey,JSON.stringify({at:Date.now(),state:current()}));}catch{}
  }
  function onClick(event) {`);
navigation=once(navigation,"doc.addEventListener('click',onClick,true);","doc.addEventListener('submit',onSubmit,true);doc.addEventListener('click',onClick,true);");
navigation=once(navigation,"doc.removeEventListener('click',onClick,true);","doc.removeEventListener('submit',onSubmit,true);doc.removeEventListener('click',onClick,true);");
navigation=once(navigation,"}else if(event.persisted&&safeState(current()))restore(current());","}else if(safeState(current())&&(event.persisted||current().lobby))restore(current(),!event.persisted);");
baseline['video-navigation-20261211/client.mjs']=navigation;
baseline['video-navigation-20261211/wrapper.mjs']=once(baseline['video-navigation-20261211/wrapper.mjs'],'video-navigation.mjs?v=20261211-r1','video-navigation.mjs?v='+revision);
const changed=[];
for(const[name,source]of Object.entries(baseline)){
 const file=join(output,name);await mkdir(dirname(file),{recursive:true});await writeFile(file,source,{flag:'wx'});
 if(hash(source)!==manifest.modules[name])changed.push(name);
}
const receipt={main_module:'guest-play-entry-20261212/entry.mjs',revision,moduleCount:45,changed,retained:45-changed.length,modules:Object.fromEntries(Object.entries(baseline).map(([n,s])=>[n,hash(s)]))};
await writeFile(join(output,'manifest.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt));
