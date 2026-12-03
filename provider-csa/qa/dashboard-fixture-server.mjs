// Existing dashboard module, its original card/sheet renderer and CSS, with
// public catalogue DTOs and local marked image fixtures. Never calls providers.
import https from 'node:https';import {gzipSync} from 'node:zlib';import {readFile} from 'node:fs/promises';
import {patchDashboardSource} from '../dashboard-patch.mjs';
const port=Number(process.env.CSA_DASHBOARD_QA_PORT||4181),origin='https://127.0.0.1:'+port,root=new URL('./',import.meta.url);
const existing=await readFile(new URL('./fixtures/existing-lobby.mjs',root),'utf8'),patched=patchDashboardSource(existing);
const baselineRoot=new URL('./fixtures/dashboard-speed-baseline/',root);
const baselinePatch=await import(baselineRoot+'dashboard-patch.mjs').catch(()=>null);const baseline=baselinePatch?baselinePatch.patchDashboardSource(existing):null;
const retained=await readFile(new URL('./fixtures/existing-catalog-data.mjs',root),'utf8'),css=await readFile(new URL('./fixtures/existing-lobby.css',root),'utf8');
const snapshot=JSON.parse(await readFile(new URL('../catalog-snapshot.json',root),'utf8'));
const games=snapshot.games.map(game=>({id:'csa_'+game.game_id,title:game.name.trim(),edition:game.studio_name,accountPath:'/games/csa_'+game.game_id,category:game.category,studio:game.studio,new:game.new,featured:game.featured,landscape:origin+'/fixture-cover/'+game.game_id,cover:origin+'/fixture-cover/'+game.game_id,portrait:origin+'/fixture-portrait/'+game.game_id,group:'all',status:'available',symbols:[],hue:145}));
const placeholder='<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="#193d32"/><text x="30" y="250" fill="white" font-family="Arial" font-size="25">ISOLATED COVER FIXTURE</text></svg>';
const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Existing All Games fixture</title><link rel="stylesheet" href="/fixture.css"></head><body><header id="existing-account">Existing Player · ETB</header><main class="player-main"><section id="portal-r9-gallery"><div id="legacy-gallery-promo">Old games promotion</div></section></main><nav class="bottom-nav"><button>Home</button><button>Sports</button><button>Deposit</button><button class="active">GAMES</button><button>Popular</button></nav><script type="module" src="/zplay-player-20261119-play-now-r1/lobby.mjs"></script></body></html>';
const categories=[...new Set(games.map(g=>g.category))].map(id=>({id,count:games.filter(g=>g.category===id).length}));
const studios=snapshot.studios;const featured=categories.map(c=>games.find(g=>g.category===c.id)).filter(Boolean);const hero=['JetX','Multihot5','Burning Ice 40'].map(name=>games.find(g=>g.title===name)).filter(Boolean);
const state={catalogueRequests:0,launchNavigations:[],queries:[],payloadBytes:[]};
const server=https.createServer({key:await readFile(new URL('./fixture-key.pem',root)),cert:await readFile(new URL('./fixture-cert.pem',root))},async(req,res)=>{
 const url=new URL(req.url,origin),path=url.pathname,isBaseline=(req.headers.cookie||'').includes('qa_mode=baseline');let body,status=200,type='text/plain';
 if(path==='/'){body=html;type='text/html';}
 else if(path==='/zplay-player-20261119-play-now-r1/lobby.mjs'){body=isBaseline&&baseline?baseline:patched;type='application/javascript';}
 else if(path==='/zplay-player-20261119-play-now-r1/catalog-data.mjs'){body=retained;type='application/javascript';}
 else if(path==='/zplay-player-20261119-play-now-r1/lobby.css'){body=css;type='text/css';}
 else if(path==='/csa-assets-r3/dashboard-r3.mjs'){body=await readFile(isBaseline&&baseline?new URL('dashboard-r3.mjs',baselineRoot):new URL('../client/dashboard-r3.mjs',root),'utf8');type='application/javascript';}
 else if(path==='/csa-assets-r3/dashboard-r3.css'){body=await readFile(isBaseline&&baseline?new URL('dashboard-r3.css',baselineRoot):new URL('../client/dashboard-r3.css',root),'utf8');type='text/css';}
 else if(path==='/csa-assets-r3/preferences.mjs'){body=await readFile(new URL('../client/preferences.mjs',root),'utf8');type='application/javascript';}
 else if(path==='/api/csa/dashboard-catalog'&&isBaseline){state.catalogueRequests++;body=JSON.stringify({games});type='application/json';}
 else if(path==='/api/csa/winners'){
  const period=url.searchParams.get('period')||'month';body=JSON.stringify({currency:'ETB',period,winners:[{player:'10****003',amount_minor:period==='day'?50025:123456789,played_at:'2026-12-02T22:15:00.000Z',game:games.find(g=>g.title==='JetX')||games[0]}]});type='application/json';
 }
 else if(path==='/api/csa/lobby'){
  state.catalogueRequests++;state.queries.push(Object.fromEntries(url.searchParams));const offset=Number(url.searchParams.get('offset')||0),q=(url.searchParams.get('q')||'').toLowerCase(),studio=url.searchParams.get('studio'),category=url.searchParams.get('category'),filter=url.searchParams.get('filter'),ids=new Set((url.searchParams.get('ids')||'').split(','));
  const selected=games.filter(g=>(!q||(g.title+' '+g.edition).toLowerCase().includes(q))&&(!studio||g.studio===studio)&&(!category||g.category===category)&&(filter!=='new'||g.new===true)&&(filter!=='favorites'||ids.has(g.id)));
  if(q==='multi hot')await new Promise(resolve=>setTimeout(resolve,700));
  body=JSON.stringify({games:selected.slice(offset,offset+48),total:selected.length,overallTotal:games.length,offset,limit:48,studios,categories,featured,hero,updated_at:snapshot.updated_at});state.payloadBytes.push(Buffer.byteLength(body));type='application/json';
 }
 else if(path==='/fixture.css'){body='body{margin:0;background:#0b1726;color:#f3f8fb;font:16px Arial}#existing-account{padding:20px;border-bottom:1px solid #263b49}.player-main{max-width:1220px;margin:auto;padding:0}.bottom-nav{position:fixed;bottom:0;background:#03101b;display:flex;justify-content:space-around;width:100%;padding:12px 0}.bottom-nav button{background:none;color:#fff;border:0;padding:12px}';type='text/css';}
 else if(path==='/__qa/state'){body=JSON.stringify(state);type='application/json';}
 else if(path.startsWith('/games/')){state.launchNavigations.push(path);body='<!doctype html><html><body>Isolated game route; no provider, wager or balance.</body></html>';type='text/html';}
 else if(path.startsWith('/fixture-portrait/')){body=placeholder.replace(/width="500" height="500"/g,'width="500" height="700"');type='image/svg+xml';}
 else if(path.startsWith('/fixture-cover/')||/\.(?:webp|png|jpg|svg|gif)$/.test(path)){body=placeholder;type='image/svg+xml';}
 else {body='Not found';status=404;}
 const uncompressed=Buffer.from(body),compressed=type==='application/json'&&/\bgzip\b/.test(req.headers['accept-encoding']||''),payload=compressed?gzipSync(uncompressed):uncompressed;
 res.writeHead(status,{'content-length':payload.length,'x-qa-decoded-bytes':uncompressed.length,...(compressed?{'content-encoding':'gzip','vary':'accept-encoding'}:{}),'content-type':type,'cache-control':'no-store','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'"});res.end(payload);
});server.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({origin,providerGames:games.length,externalCalls:0})));
