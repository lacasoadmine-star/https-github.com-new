// Existing dashboard module, its original card/sheet renderer and CSS, with
// public catalogue DTOs and local marked image fixtures. Never calls providers.
import https from 'node:https';import {readFile} from 'node:fs/promises';
import {patchDashboardSource} from '../dashboard-patch.mjs';
const origin='https://127.0.0.1:4181',root=new URL('./',import.meta.url);
const existing=await readFile(new URL('./fixtures/existing-lobby.mjs',root),'utf8'),patched=patchDashboardSource(existing);
const retained=await readFile(new URL('./fixtures/existing-catalog-data.mjs',root),'utf8'),css=await readFile(new URL('./fixtures/existing-lobby.css',root),'utf8');
const snapshot=JSON.parse(await readFile(new URL('../catalog-snapshot.json',root),'utf8'));
const games=snapshot.games.map(game=>({id:'csa_'+game.game_id,title:game.name.trim(),edition:game.studio_name,accountPath:'/games/csa_'+game.game_id,category:game.category,studio:game.studio,new:game.new,featured:game.featured,landscape:origin+'/fixture-cover/'+game.game_id,cover:origin+'/fixture-cover/'+game.game_id,group:'all',status:'available',symbols:[],hue:145}));
const placeholder='<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="#193d32"/><text x="30" y="250" fill="white" font-family="Arial" font-size="25">ISOLATED COVER FIXTURE</text></svg>';
const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Existing All Games fixture</title><link rel="stylesheet" href="/fixture.css"></head><body><header id="existing-account">Existing Player · ETB</header><main class="player-main"><section id="portal-r9-gallery"><div id="legacy-gallery-promo">Old games promotion</div></section></main><nav class="bottom-nav"><button>Home</button><button>Sports</button><button>Deposit</button><button class="active">GAMES</button><button>Popular</button></nav><script type="module" src="/zplay-player-20261119-play-now-r1/lobby.mjs"></script></body></html>';
const state={catalogueRequests:0,launchNavigations:[]};
const server=https.createServer({key:await readFile(new URL('./fixture-key.pem',root)),cert:await readFile(new URL('./fixture-cert.pem',root))},async(req,res)=>{
 const path=new URL(req.url,origin).pathname;let body,status=200,type='text/plain';
 if(path==='/'){body=html;type='text/html';}
 else if(path==='/zplay-player-20261119-play-now-r1/lobby.mjs'){body=patched;type='application/javascript';}
 else if(path==='/zplay-player-20261119-play-now-r1/catalog-data.mjs'){body=retained;type='application/javascript';}
 else if(path==='/zplay-player-20261119-play-now-r1/lobby.css'){body=css;type='text/css';}
 else if(path==='/csa-assets-r3/dashboard-r3.mjs'){body=await readFile(new URL('../client/dashboard-r3.mjs',root),'utf8');type='application/javascript';}
 else if(path==='/csa-assets-r3/dashboard-r3.css'){body=await readFile(new URL('../client/dashboard-r3.css',root),'utf8');type='text/css';}
 else if(path==='/api/csa/dashboard-catalog'){state.catalogueRequests++;body=JSON.stringify({games:[...games,games[0],{id:'wrong',title:'not admitted',accountPath:'/outside'}]});type='application/json';}
 else if(path==='/fixture.css'){body='body{margin:0;background:#0b1726;color:#f3f8fb;font:16px Arial}#existing-account{padding:20px;border-bottom:1px solid #263b49}.player-main{max-width:1220px;margin:auto;padding:0}.bottom-nav{position:fixed;bottom:0;background:#03101b;display:flex;justify-content:space-around;width:100%;padding:12px 0}.bottom-nav button{background:none;color:#fff;border:0;padding:12px}';type='text/css';}
 else if(path==='/__qa/state'){body=JSON.stringify(state);type='application/json';}
 else if(path.startsWith('/games/')){state.launchNavigations.push(path);body='<!doctype html><html><body>Isolated game route; no provider, wager or balance.</body></html>';type='text/html';}
 else if(path.startsWith('/fixture-cover/')||/\.(?:webp|png|jpg|svg|gif)$/.test(path)){body=placeholder;type='image/svg+xml';}
 else {body='Not found';status=404;}
 res.writeHead(status,{'content-type':type,'cache-control':'no-store','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'"});res.end(body);
});server.listen(4181,'127.0.0.1',()=>console.log(JSON.stringify({origin,providerGames:games.length,externalCalls:0})));
