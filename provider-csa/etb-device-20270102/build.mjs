import {playerAmountRevision} from './player-return.mjs';
import {viewportRevision} from './games-viewport.mjs';
import {displayRevision,directRevision} from './play-display.mjs';
import {walletRevision,etbNotice} from './play-intent.mjs';
import {readFileSync} from 'node:fs';
import {revision,dragRevision} from './video-assets.mjs';
import {checkedMain} from './entrypoints.mjs';

export function build(source,guard,strict=false){
 const next={...source};
 checkedMain('superwin-studio-provider',source);
 function edit(k,from,to){
  if(next[k].split(from).length!==2)throw Error('Anchor changed in '+k+' '+from.slice(0,45));
  next[k]=next[k].replace(from,()=>to);
 }
 const worker='worker.mjs';
 if(next['etb-session.mjs'])throw Error('Upgrade the original v248 only');
 next['etb-session.mjs']=guard;
 next[worker]="import {launchDevice,checkLaunch} from './etb-session.mjs';\n"+next[worker];
 edit(worker,"device:g.mobile===true?'mobile':b.device==='mobile'?'mobile':'desktop'","device:launchDevice(g,request,b.device)");
 edit(worker,"launch_url:launchUrl(data)","launch_url:checkLaunch(data,payload,"+strict+")");
 edit(worker,"if(profile.game_id!==g.game_id)","if(profile.currency!==undefined&&profile.currency!=='ETB')throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);\n  if(profile.game_id!==g.game_id)");
 const art=source['catalogue.mjs'];
 const a=art.indexOf('export function gameArtwork('),b=art.indexOf('export function gameDto(');
 if(a<0||b<a)throw Error('Check catalogue');
 edit('catalogue.mjs',art.slice(a,b),"export function gameArtwork(g,value){\n // Keep the original title and launch ID even when artwork is missing or\n // its host isn't covered by the Player page's existing img-src policy.\n const allowed=url=>typeof url==='string'&&/^https:\\/\\/(?:cdn\\.imagesai\\.org|cdn\\.prod\\.website-files\\.com|superwinn\\.net)\\//i.test(url);\n if(allowed(value))return value;\n const img=g.images||{};\n return [img.landscape,img.square,img.portrait,g.studio_logo].find(allowed)||'/apple-touch-icon.png';\n}\n");
 // Keep the existing shell and leave studio controls inside their iframe.
 // Use the full visual viewport without stretching the studio or clipping buttons.
 const css='html,body{width:100%;height:100%;height:100dvh;margin:0;overflow:hidden;background:#000;color-scheme:dark}main{position:fixed;inset:0;box-sizing:border-box;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);display:grid;place-items:center;grid-template: minmax(0,1fr)/minmax(0,1fr);height:100%;height:100dvh}iframe{display:block;width:100%;height:100%;min-height:0;min-width:0;border:0;background:#000}header{display:none}header:has(#retry-play:not([hidden])){display:flex;position:fixed;inset:0 0 auto;min-height:44px;z-index:2;align-items:center;gap:12px;background:#061322;color:white;font:14px system-ui;padding:env(safe-area-inset-top,0px) 12px 0}header span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}#exit,#retry-play{display:inline-flex;align-items:center;min-height:44px;flex-shrink:0;color:white;touch-action:manipulation}#retry-play{background:#143652;margin-inline-start:auto}#retry-play[hidden],#connection[hidden]{display:none}#connection{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}@media(orientation:portrait) and (pointer:coarse){main{height:100dvh;width:100%}}@media(orientation:landscape) and (min-width:1024px) and (pointer:fine){main{max-width:calc(100dvh * 2.35);margin-inline:auto}}';
 edit('play-shell.mjs','play-session.css?v=reference-20261212-r2','play-session.css?v=etb-fit-20270102-r1');
 edit(worker,'const headers={\'content-type\':a.type,',`if(name==='play-session.css'&&url.searchParams.get('v')==='etb-fit-20270102-r1')return new Response(request.method==='HEAD'?null:${JSON.stringify(css)},{headers:{'content-type':'text/css; charset=utf-8','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});\n   const headers={'content-type':a.type,`);
 if(strict){
  // Old tabs keep their cached CSS. The current game page gets only the
  // available viewport and the existing post-session recovery actions.
  const studioCss=readFileSync(new URL('./studio-viewport.css',import.meta.url),'utf8');
  const studioRevision='studio-viewport-20270102-r1';
  edit('play-shell.mjs','play-session.css?v=etb-fit-20270102-r1','play-session.css?v='+studioRevision);
  const oldStyle="if(name==='play-session.css'&&url.searchParams.get('v')==='etb-fit-20270102-r1')";
  edit(worker,oldStyle,`if(name==='play-session.css'&&url.searchParams.get('v')==='${studioRevision}')return new Response(request.method==='HEAD'?null:${JSON.stringify(studioCss)},{headers:{'content-type':'text/css; charset=utf-8','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});\n   ${oldStyle}`);
  next['player-return.mjs']=readFileSync(new URL('./player-return.mjs',import.meta.url),'utf8');
  next['etb-settings.mjs']=readFileSync(new URL('./etb-settings.mjs',import.meta.url),'utf8');
  next[worker]="import {patchPlayerAmount,patchPlayerReturn} from './player-return.mjs';\n"+next[worker];
  edit(worker,'import {launchDevice,checkLaunch}', 'import {launchDevice,checkLaunch,resumedUrl}');
  edit(worker,'playShell({url:receipt.launch_url,','playShell({url:resumedUrl(receipt),');
  edit(worker,'return new Response(patchPortalEntry(body,{player:target===apps[0]}),{headers});',
   'const app=patchPortalEntry(body,{player:target===apps[0]});return new Response(target===apps[0]?patchPlayerAmount(patchPlayerReturn(app)):app,{headers});');
  edit(worker,"else if(apps.includes(p))e.setAttribute('src',p+'?csa=wallet-20261214-r5')",
   "else if(p===apps[0])e.setAttribute('src',p+'?csa="+playerAmountRevision+"');else if(apps.includes(p))e.setAttribute('src',p+'?csa=wallet-20261214-r5')");
  edit('play-context.mjs','const offered=profile.balance;',`if(profile.currency!==undefined&&profile.currency!=='ETB')throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);
 const offered=profile.balance;`);
  const coordinator='security/durable-entry.mjs';
  next[coordinator]="import {observeEtbSettings} from '../etb-settings.mjs';\n"+next[coordinator];
  edit(coordinator,'return this.providerReadiness();',`const result=await this.providerReadiness();
  if(result?.ready){
   this.observeEtb??=observeEtbSettings(this.env,this.ctx);
   this.observeEtb();
  }
  return result;`);

  // Previously cached resources are immutable. Version the entire import chain together.
  next['video-assets.mjs']=readFileSync(new URL('./video-assets.mjs',import.meta.url),'utf8');
  next[worker]="import {videoAssets,firstSheet,revision as videoRevision,dragRevision} from './video-assets.mjs';\n"+next[worker]+"\nconst mobileView=videoAssets(assets);\n";
  for(const name of ['catalogue-controls.mjs','dashboard-r3.css']){
   const before=name+'?v=tap-sheet-20261225-r2';
   if(next[worker].split(before).length!==(name.endsWith('css')?2:3))throw Error('Unexpected UI import');
   next[worker]=next[worker].replaceAll(before,name+'?v='+revision);
  }
  edit(worker,'?csa=tap-sheet-20261225-r2','?csa='+dragRevision);
  edit('dashboard-patch.mjs','catalogue-play.mjs?v=tap-sheet-20261225-r2','catalogue-play.mjs?v='+dragRevision);
  edit(worker,"return new Response(request.method==='HEAD'?null:a.body,{headers});",`const v=url.searchParams.get('v');
   const body=name==='catalogue-play.mjs'&&v===dragRevision?mobileView[name]:
    v===videoRevision&&Object.hasOwn(mobileView,name)?(name==='catalogue-play.mjs'?firstSheet(mobileView[name]):mobileView[name]):a.body;
   return new Response(request.method==='HEAD'?null:body,{headers});`);
  // A transient guard outage occurs before dispatch. Recheck the full policy once.
  // Do not repeat account, payment, game or provider requests.
  edit(worker,'const checked=await handleRequestGate(request,env);if(checked.status!==204)return checked;',`const checked=await gameAdmission(handleRequestGate,request,env,path);if(checked.status!==204)return checked;`);
  next[worker]+=`
export async function gameAdmission(check,request,env,path){
 const verdict=await check(request,env);
 if(verdict.status!==503||request.bodyUsed||request.signal?.aborted)return verdict;
 const surface=request.method==='POST'&&/^\\/games\\/csa_[a-z0-9_-]{1,64}$/.test(path)?'launch':
  request.method==='POST'&&path==='/api/csa/play-session'?'session':
  request.method==='GET'&&path==='/api/csa/lobby'?'catalogue':'';
 if(!surface)return verdict;
 await new Promise(done=>setTimeout(done,240));
 if(request.signal?.aborted)return verdict;
 const second=await check(request,env);
 console.info({event:'sw_play_admission_retry',surface,status:second.status});
 return second;
}
`;
  // One delayed GET for a transient failure or a stale coordinator verdict.
  // An inactive account, bad callback registration or insufficient funds is final.
  const checker='provider-launch-check.mjs';
  edit(checker,'if (attempt===0 && temporary) continue;',"if (attempt===0 && temporary){await new Promise(done=>setTimeout(done,125+Math.floor(Math.random()*125)));continue;}\n      if(temporary)return {...unavailable,transient:true};");
  edit(checker,"      return unavailable;\n    }catch(error){",`      if(verdict?.ready===false&&!verdict.transient)return unavailable;
      if(verdict?.ready!==true&&verdict?.transient!==true)return unavailable;
    }catch(error){`);
  edit(checker,"if(!/no such method|does not implement|does not exist|not a function/i.test(String(error?.message)))return unavailable;","if(!/no such method|does not implement|does not exist|not a function|network|timeout|overloaded|disconnected|reset/i.test(String(error?.message)))return unavailable;");
  // Display history only for exact game IDs in the original signed catalogue.
  // Never add retired games to the launch list or alter the receipt.
  next['directory.mjs']+=`
export async function winnerLabels(snapshot,binding,rows){
 const missing=new Set(rows.map(r=>r.game_id).filter(id=>!findOfficialGame(snapshot,id)));
 const labels=new Map();
 if(!missing.size)return labels;
 try{
  const archive=await archivedGames(binding);
  for(const g of archive.games){
   if(!missing.has(g.id))continue;
   labels.set(g.id,{game_id:g.id,name:g.title,studio:g.studioCode,studio_name:g.studio,category:g.category,images:g.images,mobile:g.mobile});
  }
 }catch{}
 console.info({event:'sw_winner_history',missing:missing.size,recovered:labels.size});
 return labels;
}
`;
  edit(worker,'import {gameEntryDocument,playableGame,playableLobby}', 'import {gameEntryDocument,playableGame,playableLobby,winnerLabels}');
  edit(worker,'const winners=data.winners.filter',`const history=period==='month'?await winnerLabels(c,env.SSG_OFFICIAL_REFERENCES,data.winners):new Map();
     const winners=data.winners.filter`);
  edit(worker,'const game=findOfficialGame(c,w.game_id);return game&&','const game=findOfficialGame(c,w.game_id)||history.get(w.game_id);return game&&');
  edit(worker,'game:{...gameDto(game),playPath:officialGamePath(game.game_id)}','game:{...gameDto(game),playPath:officialGamePath(game.game_id),...(history.has(w.game_id)?{historical:true}:{})}');
  next['play-intent.mjs']=readFileSync(new URL('./play-intent.mjs',import.meta.url),'utf8');
  next[worker]="import {playAssets,walletRevision} from './play-intent.mjs';\n"+next[worker]+"\nconst playView=playAssets(assets);\n";
  edit(worker,'play-resume.mjs?v=tap-sheet-20261225-r2','play-resume.mjs?v='+walletRevision);
  edit('dashboard-patch.mjs','preferences.mjs?v=tap-sheet-20261225-r2','preferences.mjs?v='+walletRevision);
  edit(worker,'?csa='+dragRevision,'?csa='+walletRevision);
  edit(worker,"const body=name==='catalogue-play.mjs'","const body=v===walletRevision&&Object.hasOwn(playView,name)?playView[name]:name==='catalogue-play.mjs'");
  // One studio frame has been observed showing USD after an ETB launch.
  // Give a warning before play without stopping a round or changing prices.
  next['dashboard-patch.mjs']="import {annotateEtb} from './play-intent.mjs';\n"+next['dashboard-patch.mjs'];
  edit('dashboard-patch.mjs',' return result;', ' return annotateEtb(result);');
  edit('directory.mjs',"const action=game?playControl(officialGamePath(game.game_id))", "const action=game?(game.game_id==='69877'?'<p>'+escapeHtml("+JSON.stringify(etbNotice)+")+'</p>':'')+playControl(officialGamePath(game.game_id))");
  next['play-display.mjs']=readFileSync(new URL('./play-display.mjs',import.meta.url),'utf8');
  next[worker]="import {displayAssets,displayRevision,directRevision} from './play-display.mjs';\n"+next[worker]+
   "\nconst displayView=displayAssets(mobileView,playView,assets);\n";
  edit(worker,'const body=v===walletRevision', 'const body=v===displayRevision&&Object.hasOwn(displayView,name)?displayView[name]:v===walletRevision');
  // Preserve old URLs. Move only the Games graph to the new revision.
  for(const file of ['dashboard-r3.css','catalogue-controls.mjs']){
   next[worker]=next[worker].replaceAll(file+'?v='+revision,file+'?v='+displayRevision);
  }
  edit(worker,"if(p===lobby)e.setAttribute('src',p+'?csa="+walletRevision+"')",
    "if(p===lobby)e.setAttribute('src',p+'?csa="+displayRevision+"')");
  edit(worker,'play-resume.mjs?v='+walletRevision,'play-resume.mjs?v='+displayRevision);
  edit('dashboard-patch.mjs','preferences.mjs?v='+walletRevision,'preferences.mjs?v='+displayRevision);
  edit('dashboard-patch.mjs','catalogue-play.mjs?v='+dragRevision,'catalogue-play.mjs?v='+displayRevision);
  for(const file of ['play-shell.mjs',worker]){
   const old='play-recover.mjs?v=direct-play-20261214-r1';
   if(!next[file].includes(old))throw Error('Review recovery');
   next[file]=next[file].replaceAll(old,'play-recover.mjs?v='+displayRevision);
  }
  next['games-viewport.mjs']=readFileSync(new URL('./games-viewport.mjs',import.meta.url),'utf8');
  next[worker]="import {viewportRevision,viewportCss,stickyCss} from './games-viewport.mjs';\n"+next[worker];
  edit(worker,'dashboard-r3.css?v='+displayRevision,'dashboard-r3.css?v='+viewportRevision);
  edit(worker,'const body=v===displayRevision',"const body=v===viewportRevision&&name==='dashboard-r3.css'?displayView[name]+viewportCss:v===displayRevision");
  // Match the lobby on direct game links, including the ETB accessible name.
  edit('directory.mjs','<button type="submit">Play · ETB</button>',
    '<button type="submit" aria-label="Play Now · ETB">Play Now</button>');
  // Use the normal Play button and leave the studio interface in its own frame.
  next[worker]+="\nconst directView=displayAssets(videoAssets(assets,true),playView,assets,true);\ndirectView['dashboard-r3.css']+=stickyCss;\n";
  edit(worker,'const body=v===viewportRevision',"const body=v===directRevision&&Object.hasOwn(directView,name)?directView[name]:v===viewportRevision");
  edit(worker,'dashboard-r3.css?v='+viewportRevision,'dashboard-r3.css?v='+directRevision);
  for(const file of [worker,'dashboard-patch.mjs','play-shell.mjs']){
   next[file]=next[file].replaceAll(displayRevision,directRevision);
  }
 }
 return next;
}
