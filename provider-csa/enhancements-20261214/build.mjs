import{readFile,writeFile,mkdir}from'node:fs/promises';import{resolve,join,dirname}from'node:path';import{createHash}from'node:crypto';
const root=dirname(new URL(import.meta.url).pathname),output=resolve(process.argv[2]||'');if(!process.argv[2])throw Error('BUILD_OUTPUT_REQUIRED');
const names=['superwin-agent','superwin-studio-provider','superwin-seo-edge','superwin-telegram-support','nextwin-support-assistant'],sha=b=>createHash('sha256').update(b).digest('hex');
const base=process.env.SW_FINANCE_BASELINE_DIR;if(!base)throw Error('SW_FINANCE_BASELINE_DIR_REQUIRED');
const expected=JSON.parse(await readFile(join(root,'baseline-hashes.json'),'utf8')),snapshots={};
for(const name of names){const walk=async path=>{const out={};for(const e of await(await import('node:fs/promises')).readdir(join(base,name,path),{withFileTypes:true})){const rel=join(path,e.name);if(e.isDirectory())Object.assign(out,await walk(rel));else if(e.name.endsWith('.mjs'))out[rel]=(await readFile(join(base,name,rel))).toString();}return out;};snapshots[name]=await walk('');for(const[n,digest]of Object.entries(expected[name]))if(sha(snapshots[name][n]||'')!==digest)throw Error('BASELINE_DRIFT: '+name+'/'+n);}
const plans={
 'superwin-agent':{main:'enhancements-20261214/agent-entry.mjs',replace:['agent-workspace/ui.mjs','agent-workspace/mobile-parity-style.mjs','agent-workspace/wrapper.mjs','agent-workspace/owner-controls.mjs','agent-workspace/account-presentation-helpers.mjs','owner-management-20261211/ui.mjs','management-finance-20261214/boundary.mjs','management-finance-20261214/ui.mjs','enhancements-20261214/ui.mjs','enhancements-20261214/agent-entry.mjs','enhancements-20261214/boundary.mjs']},
 'superwin-studio-provider':{main:'enhancements-20261214/provider-entry.mjs',replace:['enhancements-20261214/provider-entry.mjs','enhancements-20261214/boundary.mjs'],alias:{'deposit-ui-patch.mjs':'enhancements-20261214/deposit-ui-patch.mjs',
 'player-activity-ui.mjs':'enhancements-20261214/player-activity-ui.mjs',
 'player-services/client.mjs':'public-identity-owner-20261212/player-services.mjs'}},
 'superwin-seo-edge':{main:'worker.mjs',replace:[],alias:{'worker.mjs':'enhancements-20261214/seo-worker.mjs'}},
 'superwin-telegram-support':{main:'enhancements-20261214/telegram-entry.mjs',replace:['enhancements-20261214/telegram-entry.mjs','enhancements-20261214/telegram-promotions.mjs']},
 'nextwin-support-assistant':{main:'enhancements-20261214/assistant-entry.mjs',replace:['enhancements-20261214/assistant-entry.mjs','enhancements-20261214/promotion-image.mjs']}
};
function replaceOnce(source,oldText,newText){
 if(source.split(oldText).length!==2)throw Error('ACTIVE_MODULE_ANCHOR_CHANGED: '+oldText.slice(0,90));
 return source.replace(oldText,newText);
}
const manifest={created:'2026-12-14',workers:{}};
for(const[name,plan]of Object.entries(plans)){
 const modules={...snapshots[name]},original=Object.fromEntries(Object.entries(modules).map(([n,b])=>[n,sha(b)]));
 for(const file of plan.replace)modules[file]=await readFile(join(root,'..',file),'utf8');
 for(const[target,file]of Object.entries(plan.alias||{}))modules[target]=await readFile(join(root,'..',file),'utf8');
 if(name==='superwin-studio-provider'){
  const prefix='export const assets=';
  if(!modules['assets.mjs'].startsWith(prefix))throw Error('ACTIVE_ASSET_MODULE_CHANGED');
  const assets=JSON.parse(modules['assets.mjs'].slice(prefix.length).trimEnd().replace(/;$/,''));
  const live=await readFile(join(root,'player-home-live.mjs'),'utf8');
  assets['dashboard-live.mjs'].body=live;
  for(const file of ['dashboard-r3.mjs','dashboard-catalogue.mjs','catalogue-play.mjs']){
   assets[file].body=assets[file].body.replace(/(dashboard-(?:live|catalogue)\.mjs)\?v=[a-z0-9-]+/gi,'$1?v=wallet-20261214-r4');
  }
  assets['dashboard-r3.css'].body+=`
#zplay-live-catalog .csa-promotions {
    display:flex;align-items:center;gap:9px;padding:9px 12px;border-radius:8px;
  }
  #zplay-live-catalog .csa-promotions h2{font-size:15px;line-height:20px;margin:0 0 4px}
  #zplay-live-catalog .csa-promotions a{color:#a4f1cf;font-size:13px}
  #zplay-live-catalog .csa-daily-promotion-image{width:64px;height:64px;border-radius:6px;object-fit:cover}
  #zplay-live-catalog .csa-daily-promotion-image[hidden]{display:none}
  #zplay-live-catalog .csa-winner-order{font:inherit;font-size:13px;background:#0d1f30;color:#eef6ff;border:1px solid #426174;border-radius:5px;padding:6px 8px}
  `;
  modules['assets.mjs']=prefix+JSON.stringify(assets)+'\n';
  modules['player-services/client.mjs']=replaceOnce(modules['player-services/client.mjs'],
    "SERVICES_REVISION='superwin-public-20261212-r1'", "SERVICES_REVISION='superwin-wallet-20261214-r5'");
  modules['player-services/client.mjs']=replaceOnce(modules['player-services/client.mjs'],
    '&&link.href!==BOT)link.href=BOT;',
    "&&link.href!==BOT&&link.href!=='https://t.me/SuperwinnNetOfficial')link.href=BOT;");
  modules['player-services/style.mjs']=replaceOnce(modules['player-services/style.mjs'],
    '#sw-daily-cashback,#sw-cashback-bonus,#sw-support-launcher{display:none!important}',
    '#sw-daily-cashback,#sw-cashback-bonus,#sw-support-launcher,.app.player>.cashback{display:none!important}');
  modules['player-services/style.mjs']=modules['player-services/style.mjs'].replace(/^\.app\.player>\.cashback\[data-sw-cashback\].*?(?=\.app\.player>\.release-version)/m,'');
  // Refresh new dashboard loads while existing game frame URLs retain their revision.
  const revisions=/((?:dashboard-r3\.(?:mjs|css)|catalogue-play\.mjs))\?v=[a-z0-9-]+/gi;
  modules['worker.mjs']=modules['worker.mjs']
   .replaceAll(revisions,'$1?v=wallet-20261214-r4')
   .replace("p+'?csa=player-history-20261211-r2'","p+'?csa=wallet-20261214-r5'");
  modules['dashboard-patch.mjs']=modules['dashboard-patch.mjs'].replaceAll(revisions,'$1?v=wallet-20261214-r4');
  let worker=modules['worker.mjs'];
  worker=replaceOnce(worker,"import {patchDepositUi} from './deposit-ui-patch.mjs';",
   "import {patchDepositUi} from './deposit-ui-patch.mjs';\nimport {patchPlayerActivity} from './player-activity-ui.mjs';");
  worker=replaceOnce(worker,'patchVideoAccountUi(patched)','patchVideoAccountUi(patchPlayerActivity(patched))');
  worker=replaceOnce(worker,"const period=url.searchParams.get('period')||'month';if(!['day','month'].includes(period)||[...url.searchParams.keys()].some(k=>k!=='period')||url.searchParams.getAll('period').length>1)",
   "const period=url.searchParams.get('period')||'month',order=url.searchParams.get('order')||'biggest';if(!['day','month'].includes(period)||!['biggest','recent'].includes(order)||[...url.searchParams.keys()].some(k=>!['period','order'].includes(k)||url.searchParams.getAll(k).length>1))");
  worker=replaceOnce(worker,'readCachedWinnerFeed(env,period)','readCachedWinnerFeed(env,period,{order})');
  worker=replaceOnce(worker,"currency:'ETB',period,winners,...(data.updated_at","currency:'ETB',period,...order==='recent'?{order}:{},winners,...(data.updated_at");
  modules['worker.mjs']=worker;
  let wallet=modules['wallet-backend.mjs'];
  wallet=replaceOnce(wallet,'readWinnerFeed(env,period,{fetcher=fetch,now=Date.now()}={})','readWinnerFeed(env,period,{fetcher=fetch,now=Date.now(),order="biggest"}={})');
  wallet=replaceOnce(wallet,"'/api/csa/winners?period='+period,url","'/api/csa/winners?period='+period+(order==='recent'?'&order=recent':''),url");
  wallet=replaceOnce(wallet,'{read=readWinnerFeed,now=Date.now}={}','{read=readWinnerFeed,now=Date.now,order="biggest"}={}');
  wallet=replaceOnce(wallet,'let entry=cache.get(period);',"const cacheKey=period+':'+order;let entry=cache.get(cacheKey);");
  wallet=replaceOnce(wallet,'await read(env,period)','await read(env,period,{order})');
  wallet=replaceOnce(wallet,"data.period!==period||!Array.isArray","data.period!==period||order==='recent'&&data.order!=='recent'||!Array.isArray");
  wallet=wallet.replaceAll(/cache\.(get|set|delete)\(period(?=[,)])/g,'cache.$1(cacheKey');
  modules['wallet-backend.mjs']=wallet;
 }
 // Correct only the unverified promotional claim; existing support model and round jobs remain byte-for-byte.
 if(name==='nextwin-support-assistant'){
  modules['worker.mjs']=replaceOnce(modules['worker.mjs'],
   '5% daily cashback applies to eligible verified net losses after reconciliation. See Cashback in the menu for terms. ','');
  modules['worker.mjs']=replaceOnce(modules['worker.mjs'],
   "if(!r.ok)throw Error('Support queue HTTP '+r.status);",
   "if(!r.ok)throw Error('Support queue '+body.operation+' HTTP '+r.status);");
 }
 const changed=Object.entries(modules).filter(([n,b])=>original[n]!==sha(b)).map(([n])=>n),retained=Object.keys(original).filter(n=>!changed.includes(n));
 for(const[n,b]of Object.entries(modules)){const p=join(output,name,n);await mkdir(dirname(p),{recursive:true});await writeFile(p,b);}
 const info={main_module:plan.main,moduleCount:Object.keys(modules).length,changed,retained:retained.length,original,modules:Object.fromEntries(Object.entries(modules).map(([n,b])=>[n,sha(b)]))};manifest.workers[name]=info;await writeFile(join(output,name,'manifest.json'),JSON.stringify(info,null,2)+'\n');
}
await writeFile(join(root,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify(Object.fromEntries(Object.entries(manifest.workers).map(([n,x])=>[n,{modules:x.moduleCount,retained:x.retained,changed:x.changed}]))));
