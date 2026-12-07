/**
 * SUPERWIN branding smoke test (read-only; Node.js 20+).
 *
 * node integrations/seo/public-brand-smoke.mjs
 *
 * Does not log in, create a game/provider session, place a wager, touch a
 * wallet, or mutate any user data. Not proof of 11,913 real-money spins.
 */
const TARGETS=[
 {origin:'https://superwinn.net',title:'Superwin | Player Games',canonical:'https://superwinn.net/'},
 {origin:'https://play.superwinn.net',title:'Superwin | Player Games',canonical:'https://superwinn.net/'},
 {origin:'https://nextwin.superwinn.net',title:'Superwin | Player Games',canonical:'https://superwinn.net/'},
 {origin:'https://agentsystem.superwinn.net',title:'Superwin | Agent System',canonical:'https://agentsystem.superwinn.net/'},
];
const results=[];
function check(name,ok,extra={}){
 results.push({name,ok:!!ok,...extra});
}
const get=(url,opts={})=>fetch(url,{method:'GET',redirect:'follow',...opts,signal:AbortSignal.timeout(15000)});
for(const target of TARGETS){
 const r=await get(target.origin+'/'),html=await r.text();
 check(target.origin+' HTTP 200',r.status===200,{status:r.status});
 check(target.origin+' HTML title',html.includes('<title>'+target.title+'</title>'));
 check(target.origin+' site name',/property="og:site_name" content="Superwin"/.test(html));
 check(target.origin+' canonical',html.includes('href="'+target.canonical+'"'));
 const favicon=await get(target.origin+'/favicon.png'),png=Buffer.from(await favicon.arrayBuffer());
 const pngSignature='89504e470d0a1a0a';
 check(target.origin+' favicon',favicon.status===200&&png.subarray(0,8).toString('hex')===pngSignature&&png.readUInt32BE(16)===96&&png.readUInt32BE(20)===96,
 {status:favicon.status});
}
const manifest=await get('https://superwinn.net/site.webmanifest');
const app=manifest.ok?await manifest.json():{};
check('Canonical Chrome manifest start URL',manifest.status===200&&app.start_url==='/'&&app.name==='Superwin');
const wallet=await get('https://superwinn.net/api/csa/wallet-status');
const status=wallet.ok?await wallet.json():{};
check('ETB wallet ready',wallet.status===200&&status.currency==='ETB'&&status.walletReady===true);
const catalog=await get('https://superwinn.net/api/csa/lobby?offset=0&filter=all');
const data=catalog.ok?await catalog.json():{};
check('11,913 catalog and first 48',catalog.status===200&&data.total===11913&&data.games?.length===48);
check('All public cards have game routes',data.games?.length===48&&data.games.every(g=>g.accountPath==='/games/'+g.id));
const alias=await get('https://superwinn.net/?view=games&utm_source=chatgpt.com',{redirect:'manual'});
check('Query alias stripped',alias.status===302&&alias.headers.get('location')==='https://superwinn.net/');
const failures=results.filter(r=>!r.ok).length;
process.stdout.write(JSON.stringify({date:new Date().toISOString(),checks:results.length,failures,results},null,2)+'\n');
if(failures)process.exitCode=1;
