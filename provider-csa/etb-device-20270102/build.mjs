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
 }
 return next;
}
