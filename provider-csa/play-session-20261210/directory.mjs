import {readCatalogue, officialGamePath, findOfficialGame} from './catalogue.mjs';

const archiveKey='csa/catalog-before-19273ad-20261209';
const archives=new WeakMap();
const directories=new WeakMap();
const pageSize=48;
const path='/csa-assets-r3/catalogue-directory.html';
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const csvCell=value=>'"'+String(value).replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';

function archivedGames(binding){
  let pending=archives.get(binding);
  if(!pending){
    pending=binding.get(archiveKey,{type:'json'}).then(snapshot=>{
      if(snapshot?.games?.length!==11913)throw Error('Incomplete historical catalogue');
      const games=snapshot.games.map(g=>({id:g.game_id,title:g.name.trim(),studio:g.studio_name||g.studio}));
      const byId=new Map(games.map(g=>[g.id,g]));
      if(byId.size!==games.length||games.some(g=>!/^[a-z0-9_-]{1,64}$/.test(g.id)||!g.title))throw Error('Invalid historical catalogue');
      return {games,byId};
    }).catch(error=>{archives.delete(binding);throw error;});
    archives.set(binding,pending);
  }
  return pending;
}

export function directoryRows(snapshot,archive){
  const enabled=new Map(snapshot.games.map(g=>[g.game_id,g]));
  function makeRow(id, title, studio, game) {
    return {id,title,studio,demo:game?.demo===true,play:game?officialGamePath(id):'',search:(id+' '+title+' '+studio).normalize('NFKC').toLowerCase()};
  }
  const rows=archive.map(row=>{
    const game=enabled.get(row.id);
    enabled.delete(row.id);
    return makeRow(row.id, game?.name.trim()||row.title, game?.studio_name||game?.studio||row.studio, game);
  });
  for (const game of enabled.values()) {
    rows.push(makeRow(game.game_id, game.name.trim(), game.studio_name||game.studio, game));
  }
  return rows;
}

export function gameEntryRedirect(origin,id){
  return new Response(null,{status:303,headers:{location:origin+path+'?id='+encodeURIComponent(id),'cache-control':'private, no-store','referrer-policy':'same-origin'}});
}

function csv(rows){
  const data=rows.map(g=>[g.id,g.title,g.studio,g.play?'Available':'Unavailable','https://superwinn.net'+officialGamePath(g.id),g.play].map(csvCell).join(','));
  return ['Game ID,Game,Studio,Status,Game URL,Play path',...data,''].join('\r\n');
}
function demoControl(row){
  return row.play && row.demo ? '<form class="csa-demo-form" method="post" action="'+escapeHtml(row.play)+'"><button type="submit" name="mode" value="demo">Play demo</button></form>' : '';
}
function directoryHtml(rows,url,updated){
  const q=(url.searchParams.get('q')||'').slice(0,100);
  const key=q.trim().normalize('NFKC').toLowerCase();
  const requested=url.searchParams.get('status');
  const status=['available','unavailable'].includes(requested)?requested:'all';
  const filtered=rows.filter(g=>(status==='all'||Boolean(g.play)===(status==='available'))&&(!key||g.search.includes(key)));
  const available=rows.reduce((n,g)=>n+Number(Boolean(g.play)),0);
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const raw=Number(url.searchParams.get('page'));
  const page=Math.max(1,Math.min(pages,Number.isSafeInteger(raw)?raw:1));
  const href=n=>escapeHtml(path+'?'+new URLSearchParams({q,status,page:String(n)}));
  const records=filtered.slice((page-1)*pageSize,page*pageSize).map(g=>
    '<li><div><strong><a href="'+escapeHtml(officialGamePath(g.id))+'">'+escapeHtml(g.title)+'</a></strong><small>'+escapeHtml(g.studio)+' · '+escapeHtml(g.id)+'</small></div>'+
    (g.play?'<a data-play href="'+escapeHtml(g.play)+'">Play</a>':'<span>Unavailable</span>')+demoControl(g)+'</li>').join('');
  const opts=[['all','All'],['available','Available'],['unavailable','Unavailable']].map(([v,label])=>
    '<option value="'+v+'"'+(status===v?' selected':'')+'>'+label+'</option>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Game catalogue</title><link rel="stylesheet" href="/csa-assets-r3/catalogue-demo.css?v=20261210-r2"><script type="module" src="/csa-assets-r3/catalogue-directory.mjs?v=20261210"></script></head><body><main><a href="/?view=games">← Games</a><h1>Game catalogue</h1><p>'+rows.length.toLocaleString('en-US')+' games · '+available.toLocaleString('en-US')+' available · '+(rows.length-available).toLocaleString('en-US')+' unavailable</p><p><small>Provider list updated '+escapeHtml(updated)+'</small></p><form><label>Game, studio or ID<input name="q" value="'+escapeHtml(q)+'" maxlength="100" type="search"></label><label>Status<select name="status">'+opts+'</select></label><button>Search</button></form><a href="'+path+'?format=csv">Download all games (CSV)</a><ul>'+records+'</ul>'+
    (filtered.length?'':'<p>No matching games.</p>')+'<nav>'+(page>1?'<a href="'+href(page-1)+'">Previous</a>':'')+'<span>Page '+page+' of '+pages+'</span>'+(page<pages?'<a href="'+href(page+1)+'">Next</a>':'')+'</nav></main></body></html>';
}

function detailHtml(row){
  const action=row.play?'<a data-play href="'+escapeHtml(row.play)+'">Play</a>':'<p>Currently unavailable from the game provider.</p>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(row.title)+'</title><link rel="stylesheet" href="/csa-assets-r3/catalogue-demo.css?v=20261210-r2"><script type="module" src="/csa-assets-r3/catalogue-directory.mjs?v=20261210"></script></head><body><main><a href="/?view=games">← Games</a><h1>'+escapeHtml(row.title)+'</h1><p>'+escapeHtml(row.studio)+' · '+escapeHtml(row.id)+'</p>'+action+demoControl(row)+'</main></body></html>';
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
      const game=findOfficialGame(snapshot,id);
      const row=game?{id,title:game.name.trim(),studio:game.studio_name||game.studio,demo:game.demo===true,play:officialGamePath(id)}:
        (await archivedGames(env.SSG_OFFICIAL_REFERENCES)).byId.get(id);
      if(!row)return new Response('Unknown game.',{status:404,headers:{'cache-control':'no-store'}});
      headers['content-type']='text/html; charset=utf-8';
      return new Response(request.method==='HEAD'?null:detailHtml(row),{headers});
    }
    const archive=await archivedGames(env.SSG_OFFICIAL_REFERENCES);
    let directory=directories.get(archive);
    if(directory?.snapshot!==snapshot){directory={snapshot,rows:directoryRows(snapshot,archive.games)};directories.set(archive,directory);}
    const rows=directory.rows;
    if(download)headers['content-disposition']='attachment; filename="nextwin-game-catalogue.csv"';
    return new Response(request.method==='HEAD'?null:download?csv(rows):directoryHtml(rows,url,snapshot.updated_at),{headers});
  }catch{return new Response('Game catalogue temporarily unavailable.',{status:503,headers:{'cache-control':'no-store'}});}
}
