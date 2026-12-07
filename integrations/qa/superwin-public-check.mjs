/**
 * SUPERWIN public, read-only regression smoke check.
 *
 * Run: node integrations/qa/superwin-public-check.mjs
 * Node 20+ (uses built-in fetch and AbortSignal.timeout).
 *
 * No cookies, secrets, API writes, wallet transfers, test bets, session
 * creation, demo launches, real-money spins, user data modifications, or
 * Cloudflare deployments.
 *
 * The live Player, Agent and Studio Provider remain separate Workers.
 * This single check validates the public boundary without merging them.
 */
const ORIGIN='https://superwinn.net';
const PLAYER='https://play.superwinn.net';
const AGENT='https://agentsystem.superwinn.net';
const MAX_TIME=15000;
const cases=[];

async function read(url,{redirect='follow'}={}){
  const response=await fetch(url,{
    method:'GET',
    redirect,
    headers:{accept:'text/html, application/json;q=0.9'},
    signal:AbortSignal.timeout(MAX_TIME),
  });
  return {
    status:response.status,
    final:response.url,
    location:response.headers.get('location'),
    type:response.headers.get('content-type')||'',
    content:await response.text(),
  };
}
function test(name,ok,details={}){
  cases.push({name,pass:Boolean(ok),details});
}
function isCanonical(href){
  try{return new URL(href).href===ORIGIN+'/'}catch{return false}
}
async function run(){
  const [root,alias,homeAlias,agent,catalog,wallet,playContext]=await Promise.all([
    read(ORIGIN+'/'),
    read(ORIGIN+'/?view=games',{redirect:'manual'}),
    read(PLAYER+'/'),
    read(AGENT+'/'),
    read(ORIGIN+'/api/csa/lobby?offset=0&filter=all'),
    read(ORIGIN+'/api/csa/wallet-status'),
    read(ORIGIN+'/api/csa/play-context?game_id=58059'),
  ]);
  test('Player homepage',root.status===200 && root.type.includes('text/html'),
    {status:root.status,canonicalName:root.content.includes('Superwin')});
  test('Canonical public Games alias',
    alias.status===302 && isCanonical(alias.location),
    {status:alias.status,target:alias.location});
  test('Player subdomain available',homeAlias.status===200,
    {status:homeAlias.status});
  test('Agent portal available',agent.status===200,
    {status:agent.status});
  let j;try{j=JSON.parse(catalog.content)}catch{j=null}
  const cards=j?.games||[],ids=cards.map(x=>x.id);
  test('Catalog 11,913 games / first 48',catalog.status===200 &&
       j?.total===11913 && cards.length===48 && new Set(ids).size===48,
       {status:catalog.status,total:j?.total,renderedPage:cards.length});
  test('Every displayed card has a valid original route',
    cards.length===48 && cards.every(x=>
      /^csa_\d+$/.test(x.id) &&
      x.accountPath==='/games/'+x.id &&
      !!x.providerGameId
    ),{count:cards.length});
  // The provider's catalog metadata may say demo:true; it does NOT prove
  // that the real-money provider grants a demo session. Don't filter games
  // by that field, as doing so currently removes the entire live catalog.
  test('No DEMO label on public HTML',
    root.status===200 &&
      !/>\s*DEMO\s*</i.test(root.content),
      {status:root.status});
  let w;try{w=JSON.parse(wallet.content)}catch{w=null}
  test('ETB wallet service responds',
    wallet.status===200 && w?.currency==='ETB' && w?.walletReady===true,
    {status:wallet.status,currency:w?.currency,ready:w?.walletReady});
  let context;try{context=JSON.parse(playContext.content)}catch{context=null}
  test('Unauthenticated real-game login gate',
    playContext.status===200 &&
      context?.currency==='ETB' &&
      context?.launch_mode==='blocked' &&
      context?.reason==='PLAYER_LOGIN_REQUIRED',
    {status:playContext.status,reason:context?.reason});
  test('Public URL has no tracking suffix', !root.final.includes('utm_source='),
    {url:root.final});
  const failed=cases.filter(c=>!c.pass);
  process.stdout.write(JSON.stringify({
    checked_at:new Date().toISOString(),
    site:ORIGIN,
    successful:cases.length-failed.length,
    tests:cases.length,
    failures:failed.length,
    cases,
    note:'Only public read-only tests. Not a funded provider-session or real-money SPIN check.'
  },null,2)+'\n');
  if(failed.length)process.exitCode=1;
}
run().catch(error=>{
  process.stderr.write('SUPERWIN public check failed: '+String(error?.message||error)+'\n');
  process.exitCode=1;
});
