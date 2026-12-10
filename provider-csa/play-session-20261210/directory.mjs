import {readCatalogue, officialGamePath, findOfficialGame, lobbyPage} from './catalogue.mjs';

const archiveKey='csa/catalog-before-19273ad-20261209';
const archives=new WeakMap();
const directories=new WeakMap();
const pageSize=48;
const path='/csa-assets-r3/catalogue-directory.html';
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const csvCell=value=>'"'+String(value).replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';

function archivedGames(binding){
  const cached=archives.get(binding);
  if(cached)return cached;
  return binding.get(archiveKey,{type:'json'}).then(snapshot=>{
      if(snapshot?.games?.length!==11913)throw Error('Incomplete historical catalogue');
      const games=snapshot.games.map(g=>({id:g.game_id,title:g.name.trim(),studio:g.studio_name||g.studio,studioCode:g.studio,category:g.category,mobile:g.mobile,images:g.images}));
      const ids=new Set(games.map(g=>g.id));
      if(ids.size!==games.length||games.some(g=>!/^[a-z0-9_-]{1,64}$/.test(g.id)||!g.title))throw Error('Invalid historical catalogue');
      const archive={games};
      archives.set(binding,archive);
      return archive;
    });
}

export function directoryRows(snapshot,archive){
  const enabled=new Map(snapshot.games.map(g=>[g.game_id,g]));
  // Titles can be shared by several live tables and game variants.
  const key=(studio,category,title)=>JSON.stringify([studio,category,title]);
  const listings=new Map();
  for(const game of snapshot.games){
    const k=key(game.studio,game.category,game.name.trim());
    listings.set(k,listings.has(k)?null:game);
  }
  function currentListing(row){
    const game=listings.get(key(row.studioCode,row.category,row.title));
    if(!game||typeof row.mobile!=='boolean'||row.mobile!==game.mobile)return null;
    const sameArtwork=['square','portrait','landscape'].every(size=>{
      const image=row.images?.[size];
      return typeof image==='string'&&image.startsWith('https://')&&image===game.images?.[size];
    });
    return sameArtwork?game:null;
  }
  function makeRow(id,title,studio,game){
    const currentId=game?.game_id;
    const listing=currentId&&currentId!==id?currentId:null;
    return {id,title,studio,listing,play:currentId?officialGamePath(currentId):'',
      search:[id,listing,title,studio].join(' ').normalize('NFKC').toLowerCase()};
  }
  const rows=archive.map(row=>{
    const game=enabled.get(row.id);
    return makeRow(row.id,game?.name.trim()||row.title,game?.studio_name||game?.studio||row.studio,game||currentListing(row));
  });
  return rows;
}

export async function fullDirectory(snapshot,binding){
  const archive=await archivedGames(binding);
  let result=directories.get(archive);
  if(result?.snapshot!==snapshot){
    const rows=directoryRows(snapshot,archive.games);
    result={snapshot,byId:new Map(rows.map(row=>[row.id,row]))};
    directories.set(archive,result);
  }
  return result;
}

export function catalogueEntry(dto){
  return {...dto,playPath:dto.accountPath,status:'available',currentGameId:null,demo:false};
}

export function playableLobby(snapshot,url){
  const page=lobbyPage(snapshot,url);
  return {...page,games:page.games.map(catalogueEntry),hero:page.hero.map(catalogueEntry),featured:page.featured.map(catalogueEntry)};
}

// Archived metadata can only resolve a bookmark to a verified current listing.
export async function playableGame(snapshot,binding,id){
  const current=findOfficialGame(snapshot,id);
  if(current)return current;
  const alias=(await fullDirectory(snapshot,binding)).byId.get(id)?.listing;
  return alias?findOfficialGame(snapshot,alias):null;
}

function csv(rows){
  const data=rows.map(g=>[g.id,g.title,g.studio,'Available','https://superwinn.net'+g.play,g.play].map(csvCell).join(','));
  return ['Game ID,Game,Studio,Status,Game URL,Play path',...data,''].join('\r\n');
}
function playControl(path){
  return '<form class="play" action="'+escapeHtml(path)+'" method="post"><input type="hidden" name="mode" value="real"><button type="submit">Play · ETB</button></form>';
}
function directoryHtml(rows,url,updated){
  const q=(url.searchParams.get('q')||'').slice(0,100);
  const key=q.trim().normalize('NFKC').toLowerCase();
  const filtered=rows.filter(g=>(!key||g.search.includes(key)));
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const raw=Number(url.searchParams.get('page'));
  const page=Math.max(1,Math.min(pages,Number.isSafeInteger(raw)?raw:1));
  const href=n=>escapeHtml(path+'?'+new URLSearchParams({q,page:String(n)}));
  const records=filtered.slice((page-1)*pageSize,page*pageSize).map(g=>
    '<li><div><strong><a href="'+escapeHtml(g.play)+'">'+escapeHtml(g.title)+'</a></strong><small>'+escapeHtml(g.studio)+' · '+escapeHtml(g.id)+'</small></div>'+
    playControl(g.play)+'</li>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Game catalogue</title><link rel="stylesheet" href="/csa-assets-r3/catalogue-directory.css?v=etb-20261210"><script type="module" src="/csa-assets-r3/catalogue-directory.mjs?v=etb-20261210"></script></head><body><main><a href="/?view=games">← Games</a><h1>Game catalogue</h1><p>'+rows.length.toLocaleString('en-US')+' ETB games</p><p><small>Provider list updated '+escapeHtml(updated)+'</small></p><form><label>Game, studio or ID<input name="q" value="'+escapeHtml(q)+'" maxlength="100" type="search"></label><button>Search</button></form><a href="'+path+'?format=csv">Download ETB games (CSV)</a><ul>'+records+'</ul>'+
    (filtered.length?'':'<p>No matching games.</p>')+'<nav>'+(page>1?'<a href="'+href(page-1)+'">Previous</a>':'')+'<span>Page '+page+' of '+pages+'</span>'+(page<pages?'<a href="'+href(page+1)+'">Next</a>':'')+'</nav></main></body></html>';
}

export function gameEntryDocument(game,{head=false}={}){
  const title=game?.name.trim()||'Game unavailable';
  const action=game?playControl(officialGamePath(game.game_id)):'<p>This title is currently unavailable in ETB.</p>';
  const body='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(title)+'</title><link rel="stylesheet" href="/csa-assets-r3/catalogue-directory.css?v=etb-20261210"><script type="module" src="/csa-assets-r3/catalogue-directory.mjs?v=etb-20261210"></script></head><body><main><a href="/?view=games">← Games</a><h1>'+escapeHtml(title)+'</h1>'+
    (game?'<p>'+escapeHtml(game.studio_name||game.studio)+'</p>':'')+action+'</main></body></html>';
  return new Response(head?null:body,{status:game?200:404,headers:{
    'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin',
    'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'self'",
  }});
}

export async function directoryResponse(request,env){
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{allow:'GET, HEAD'}});
  try{
    const url=new URL(request.url),download=url.searchParams.get('format')==='csv';
    const id=url.searchParams.get('id');
    if(id!==null&&!/^[a-z0-9_-]{1,64}$/.test(id))return new Response('Unknown game.',{status:404});
    const snapshot=await readCatalogue(env);
    const headers={'content-type':download?'text/csv; charset=utf-8':'text/html; charset=utf-8','cache-control':'public, max-age=30','x-content-type-options':'nosniff','referrer-policy':'same-origin','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'self'"};
    if(id!==null){
      return gameEntryDocument(await playableGame(snapshot,env.SSG_OFFICIAL_REFERENCES,id),{head:request.method==='HEAD'});
    }
    const rows=snapshot.games.map(g=>{
      const title=g.name.trim(),studio=g.studio_name||g.studio;
      return {id:g.game_id,title,studio,play:officialGamePath(g.game_id),search:[g.game_id,title,studio].join(' ').normalize('NFKC').toLowerCase()};
    });
    if(download)headers['content-disposition']='attachment; filename="nextwin-game-catalogue.csv"';
    return new Response(request.method==='HEAD'?null:download?csv(rows):directoryHtml(rows,url,snapshot.updated_at),{headers});
  }catch{return new Response('Game catalogue temporarily unavailable.',{status:503,headers:{'cache-control':'no-store'}});}
}
