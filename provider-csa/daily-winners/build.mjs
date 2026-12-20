// The two deployed Workers carry separate, versioned copies of the Player
// assets. Transform the active module trees only. No secrets or bindings here.
import {WALLET_WAIT_MS} from '../server/wallet-window.mjs';
import {createWinnersPanel} from './panel.mjs';

const previous='settled-20261220-r5';
export const version='winners-20261220-r1';
function replace(text,needle,value,count=1){
  if(typeof text!=='string'||text.split(needle).length!==count+1)throw Error('Review source drift at '+needle.slice(0,45));
  return text.replaceAll(needle,()=>value);
}
export function buildStudio(modules){
  const next={...modules};
  const packed=modules['assets.mjs'];
  const prefix='export const assets=';
  if(!packed.startsWith(prefix)||!packed.endsWith(';\n'))throw Error('Review studio asset format');
  const assets=JSON.parse(packed.slice(prefix.length,-2));
  const panel=assets['dashboard-live.mjs'];
  const marker='export function createWinnersPanel({openDetails,publicGame})';
  if(panel.body.split(marker).length!==2||!panel.body.trimEnd().endsWith("document.removeEventListener('visibilitychange',refresh);}};\n}")){
    throw Error('Review active Winners panel');
  }
  panel.body=panel.body.slice(0,panel.body.indexOf(marker))+'export '+createWinnersPanel.toString()+'\n';
  for(const file of ['catalogue-controls.mjs','catalogue-play.mjs','dashboard-r3.mjs','dashboard-catalogue.mjs']){
    assets[file].body=replace(assets[file].body,previous,version);
  }
  next['assets.mjs']=prefix+JSON.stringify(assets)+';\n';
  next['dashboard-patch.mjs']=replace(modules['dashboard-patch.mjs'],previous,version);
  const revised=replace(modules['worker.mjs'],previous,version,2);
  const main=replace(revised,"return await (request.method==='POST'&&['/api/wallet/callback/credit','/api/official/callback/credit'].includes(path)\n      ?keepDelivery(ctx,result):result);",
    'return await keepDelivery(ctx,result);');
  next['wallet-delivery.mjs']=replace(replace(modules['wallet-delivery.mjs'],
    "if(body.type==='balance')return deliver();","if(body.type==='balance')return keepDelivery(ctx,deliver());"),
    "const retain=job=>kind==='credit'&&body.amount>0?keepDelivery(ctx,job):job;",
    "const retain=job=>keepDelivery(ctx,job);");
  // Older wallet replicas may still serve smaller daily wins during a rollout.
  next['worker.mjs']=replace(main,'const winners=data.winners.flatMap(w=>',
    "const winners=data.winners.filter(w=>period!=='day'||w.amount_minor>=100000).flatMap(w=>");
  let backend=modules['wallet-backend.mjs'];
  // Balance, debit, credit, rollback, cancel and settlement status share
  // the same transport budget. Leave unrelated health and launch calls alone.
  backend=replace(backend,"path==='/api/csa/wallet'||path.endsWith('/callback/credit')?15000:7500",
    "path==='/api/csa/wallet'||path==='/api/csa/settlement-status'||officialWalletPath(path)?"+WALLET_WAIT_MS+":7500");
  // Keep authenticated shared snapshots. A daily read waits for a due
  // refresh and reuses its promise. All other periods retain their budgets.
  backend=replace(backend,"age<(order==='recent'?30000:60000)",
    "age<(period==='day'?1000:order==='recent'?30000:60000)");
  backend=replace(backend,"(order==='recent'?30:60)","(period==='day'?1:order==='recent'?30:60)");
  backend=replace(backend,"entry.next=recorded+(order==='recent'?30000:60000);",
    "entry.next=period==='day'?now()+1000:recorded+(order==='recent'?30000:60000);");
  backend=replace(backend,'if(!valid()||!ctx?.waitUntil)await entry.job;',
    "if(period==='day'||!valid()||!ctx?.waitUntil)await entry.job;");
  next['wallet-backend.mjs']=backend;
  return next;
}

// Reuse the mounted panel and its native details callback in the existing
// dialog. Restore it on dismissal, including Escape and sheet replacement.
export function showWinners(dialog,sheet){
  sheet('Winners','<style>dialog.sw-panel:has(.sw-daily-host){width:min(100vw,480px);max-width:100vw;padding:0;border:0}dialog.sw-panel:has(.sw-daily-host)>section{padding:0}dialog.sw-panel:has(.sw-daily-host) header{padding-inline:12px}.sw-daily-host{width:100%}.sw-daily-host .csa-winners{margin:0!important}@media(min-width:900px){dialog.sw-panel:has(.sw-daily-host){width:332px}}</style><div class="sw-daily-host" role="region" aria-label="Winners">Loading…</div>');
  const host=dialog.querySelector('.sw-daily-host');
  let panel,marker;
  function update(){
    if(!dialog.open||!host.isConnected){
      observer.disconnect();
      dialog.removeEventListener('close',update);
      clearTimeout(timeout);
      if(marker?.isConnected)marker.replaceWith(panel);
      return;
    }
    if(panel&&marker?.isConnected)return;
    const found=document.querySelector('#zplay-live-catalog .csa-winners');
    if(!found?.shadowRoot)return;
    panel=found;
    marker=document.createComment('Winners');
    panel.replaceWith(marker);
    host.replaceChildren(panel);
    panel.shadowRoot.querySelector('[data-period=day]').click();
  }
  const observer=new MutationObserver(update);
  const timeout=setTimeout(()=>{if(!panel)host.textContent='Winners temporarily unavailable.';},10000);
  observer.observe(document.body,{childList:true,subtree:true});
  dialog.addEventListener('close',update);
  update();
}

export function buildEdge(modules){
  // The Promotions view and its existing actions stay in the same shell.
  let source=replace(modules['worker.mjs'],"const lobby=u.pathname==='/api/csa/lobby';",
    "const lobby=u.pathname==='/api/csa/lobby';\n if(!lobby&&u.searchParams.get('period')==='day')return env.PLAYER.fetch(request);");
  const before="if(key==='promotions'||key==='winners'){promotions(key==='winners'?'recent':'month');if(key==='winners')one('.sw-payouts',dialog).scrollIntoView({block:'start'});return;}";
  const after="if(key==='promotions'){promotions('month');return;}if(key==='winners'){("+showWinners.toString()+")(dialog,sheet);return;}";
  source=replace(source,before,JSON.stringify(after).slice(1,-1));
  return {...modules,'worker.mjs':source};
}
