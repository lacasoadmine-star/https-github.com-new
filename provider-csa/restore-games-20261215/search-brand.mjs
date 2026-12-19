// The canonical site remains superwinn.net. Search phrases describe user
// intents, not additional organizations, download claims or web properties.
export const queries={
 'Superwinn':'home','Superwin':'home','Superwinn.net':'home','Superwin.net':'home',
 'Superwinnbet':'games','Superwin bet':'games','Superwin betting':'games',
 'Superwin sport':'virtual','Superwin sports':'virtual','Superwin games':'games',
 'Superwinn games':'games','Superwin homepage':'home','Superwin app':'mobile',
 'Superwin APK':'mobile','Superwin login':'login','Superwin register':'register',
 'Superwin promo code':'promotions','Superwin deposit':'deposit','Superwin withdrawal':'withdraw',
 'Superwin fast games':'games','Superwin fast games online':'games','Superwin play now':'games',
 'Superwin online':'home','Superwin website':'home'
};
const title='Superwinn | Superwin Betting, Sport & Fast Games Online';
const desc='Superwinn (superwinn.net) — Superwin games, virtual sport and fast games online. Log in or register, check promo codes, deposits and withdrawals. 21+ only.';
const hint='Superwinn — Superwin Betting, Sport & Fast Games Online';
const guide=`<section class="sw-public-guide" aria-label="Superwinn website"><h1>${hint}</h1><nav aria-label="Superwinn links"><a href="/">Superwin homepage</a><a href="/?view=games">Superwin games</a><a href="/?view=promotions">Promotions</a></nav><details><summary>Account and mobile access</summary><p>Use Login or Register on the Superwinn homepage. Open your wallet for an ETB deposit or withdrawal. Check Promotions for cashback terms and promo codes.</p><p>Use the Superwin website on your phone. You can add it to your home screen without downloading an APK. Check that the address is superwinn.net before signing in.</p></details></section>`;
const css=`
html[data-sw-dashboard] #root#root#root#root#root .player-header:has(.sw-home-mark) .site-brand.brand,
html[data-sw-dashboard] #root#root#root#root#root .player-header:has(.sw-home-mark) .site-brand{display:none!important}
html[data-sw-dashboard] #root#root#root#root .player-header .sw-home-mark{display:inline-flex!important;flex:0 1 auto;align-items:center;gap:4px;position:relative;grid-column:2;grid-row:1;min-width:0;max-width:100%;text-decoration:none!important;height:40px;color:#e9fffa!important;overflow:hidden;font:italic 900 19px/1.1 Arial,sans-serif;letter-spacing:-1px;white-space:nowrap;touch-action:manipulation}
.sw-home-mark img{width:29px;height:29px;flex:none;border-radius:25%;margin:0;object-fit:contain}
.sw-home-mark span{color:#ecfff6;background:linear-gradient(107deg,#c5fff1 3%,#55f0c2 48%,#f6d371 96%);background-clip:text;-webkit-background-clip:text;-webkit-text-fill-color:transparent}
@media(prefers-reduced-motion:no-preference){.sw-home-mark img{animation:swBrandIn .32s ease-out}.sw-home-mark:hover img,.sw-home-mark:focus-visible img{transform:rotate(-5deg) scale(1.06);transition:transform .14s ease}.sw-home-mark:active{transform:scale(.97)}}
@keyframes swBrandIn{from{opacity:.75;transform:scale(.85) rotate(-10deg)}to{opacity:1;transform:none}}
@media(max-width:699px){html[data-sw-dashboard] #root#root#root#root .player-header .sw-home-mark{font-size:clamp(12px,3.8vw,16px);gap:3px;letter-spacing:-.9px;max-width:100px}.sw-home-mark img{width:21px;height:21px}}
@media(max-width:360px){html[data-sw-dashboard] #root#root#root#root .player-header .sw-home-mark{font-size:12px;gap:2px}.sw-home-mark img{height:17px;width:17px}}
.sw-public-guide{box-sizing:border-box;margin:14px auto 0;padding:16px 14px calc(104px + env(safe-area-inset-bottom));max-width:880px;background:#0e1b2a;border-top:1px solid #26394e;color:#cddce5;font:400 13px/1.55 Arial,sans-serif;text-align:left}
.sw-public-guide h1{margin:0 0 4px;font:700 16px/1.4 Arial,sans-serif;color:#eef8ff}
.sw-public-guide nav{display:flex;gap:8px 15px;align-items:center;flex-wrap:wrap}
.sw-public-guide a,.sw-public-guide summary{color:#61e5a0;text-decoration:none;cursor:pointer;min-height:36px;line-height:36px}
.sw-public-guide summary{color:#e0ebf1}
body[data-superwin-playing] .sw-public-guide,body[data-portal-view]:not([data-portal-view=home]) .sw-public-guide,body:has(dialog[open],.payment-page,.modal-backdrop) .sw-public-guide{display:none!important}
#zplay-live-catalog .sw-match{background:#11263a;border:1px solid #2b4355;border-radius:12px;margin:4px 12px 12px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font:500 13px/1.45 Arial,sans-serif;color:white}
#zplay-live-catalog .sw-match[hidden]{display:none!important}
#zplay-live-catalog .sw-match>span{flex:1 1 122px;min-width:0;overflow-wrap:anywhere}
#zplay-live-catalog .sw-match button{min-height:40px;background:#28c865;color:#021620;font-size:13px;border:0;padding:9px 15px;border-radius:22px;cursor:pointer}
`;
function brandSearch(lookup,go){
 const labels={home:'Home',games:'Games',virtual:'Virtual sport',login:'Login',register:'Register',promotions:'Promotions',deposit:'Deposit',withdraw:'Withdraw',mobile:'Mobile website'};
 const key=q=>String(q||'').trim().toLowerCase().replace(/\s+/g,' ');
 const names=new Map(Object.entries(lookup).map(([term,action])=>[key(term),action]));
 names.set('superwinbet','games');names.set('superwnin bet','games');
 function mount(header){
  const brand=header.querySelector('.site-brand');
  if(brand&&!header.querySelector('.sw-home-mark')){
   const a=document.createElement('a');a.className='sw-home-mark';a.href='/';a.setAttribute('aria-label','Superwinn homepage');
   const img=document.createElement('img');img.src='/logo-192x192.png';img.alt='Superwinn Logo';img.width=192;img.height=192;img.fetchPriority='high';
   const label=document.createElement('span');label.textContent='Superwinn';a.append(img,label);
   img.addEventListener('error',()=>img.remove(),{once:true});
   brand.before(a);
  }
  const field=document.querySelector('#zplay-live-catalog .csa-search-bar input[type=search]');
  if(!field||field.dataset.swQuick)return;
  field.dataset.swQuick='1';
  const bar=field.closest('.csa-search-bar'),match=document.createElement('div');
  const note=document.createElement('span'),button=document.createElement('button');
  match.className='sw-match';match.hidden=true;button.type='button';match.append(note,button);bar.after(match);
  const render=()=>{
   const intent=names.get(key(field.value));match.hidden=!intent;
   if(!intent)return;
   note.textContent=intent==='mobile'?'Open superwinn.net on your phone. No APK is needed.':intent==='virtual'?'Browse virtual sport games.':'Superwinn.net  ·  '+labels[intent];
   button.textContent=['login','register'].includes(intent)&&document.querySelector('.player-header [aria-label="Account"]')?'Account':labels[intent];
  };
  // Only an explicit tap opens a service. No submitted payment or Play action.
  button.addEventListener('click',()=>{
   const intent=names.get(key(field.value));if(!intent)return;
   if(intent==='login'||intent==='register'){
    const target=document.querySelector('.player-header .'+intent+'-button')||document.querySelector('.player-header [aria-label="Account"]');
    if(target)target.click();else note.textContent='Select '+labels[intent]+' from the account menu.';
    return;
   }
   if(intent==='mobile'){location.assign('/');return;}
   field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));
   go(intent);
  });
  field.addEventListener('input',render);
  bar.querySelector('.csa-search-clear')?.addEventListener('click',render);
  document.getElementById('csa-game-filters')?.querySelector('.csa-reset')?.addEventListener('click',render);
  render();
 }
 return mount;
}
// Applied only for explicit public entry links. Hydration may replace the
// navigation once. A user gesture or Back always takes priority.
export function enterGames(){
 const p=new URLSearchParams(location.search);
 const entry=location.search+location.hash;
 const plain=p.size===1&&p.get('view')==='games';
 const search=p.size===1&&p.has('q')&&p.get('q').length<=100;
 const meta=document.querySelector('meta[name=sw-entry]')?.content==='games';
 if(location.hash&&location.hash!=='#games'||!(plain||search||!p.size&&(meta||location.hash==='#games')))return;
 let done=false,timer,frame,observer,previous,lastField,requested=false;
 const types=['pointerdown','keydown','pagehide','popstate','hashchange'];
 const finish=()=>{
  if(done)return;done=true;observer?.disconnect();clearTimeout(timer);cancelAnimationFrame(frame);
  for(const e of types)window.removeEventListener(e,finish,true);
 };
 const run=()=>{
  frame=0;if(done||location.pathname!=='/'||document.body.hasAttribute('data-superwin-playing'))return finish();
  if(document.querySelector('dialog[open],.drawer,.modal-backdrop'))return finish();
  const game=Array.from(document.querySelectorAll('.bottom-nav button')).find(b=>b.textContent.trim().toLowerCase().replace(/^777/,'')==='games');
  if(!game||game.disabled)return;
  const field=document.querySelector('#zplay-live-catalog input[type=search]');
  const ready=document.body.dataset.portalView==='games'&&field&&field.getClientRects().length>0;
  if(!ready){
   if(document.body.dataset.portalView==='games'){requested=true;return;}
   if(previous!==game||requested&&document.body.dataset.portalView==='home'){
    previous=game;requested=false;game.click();
   }
   return;
  }
  requested=true;previous=game;
  if(search&&lastField!==field){
   lastField=field;field.value=p.get('q').trim();
   field.dispatchEvent(new Event('input',{bubbles:true}));
   field.closest('.csa-search-bar')?.scrollIntoView({block:'center'});
  }
  if(entry&&entry===location.search+location.hash)history.replaceState(history.state,'','/');
 };
 const schedule=()=>{if(!done&&!frame)frame=requestAnimationFrame(run);};
 for(const e of types)window.addEventListener(e,finish,true);
 observer=new MutationObserver(schedule);
 observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-portal-view','disabled']});
 timer=setTimeout(finish,12000);schedule();
}
function unique(s,a,b){
 if(s.split(a).length!==2)throw Error('Unexpected source around '+a.slice(0,46));
 return s.replace(a,()=>b);
}
const encoded=t=>JSON.stringify(t).slice(1,-1);
export function searchIdentity(src,icons){
 let code=src['worker.mjs'],mobile=src['mobile.mjs'];
 for(const n of [48,96,192,512])if(!/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(icons[n]))throw Error('Invalid icon');
 const names=['Superwin','Superwinn.net','Superwinnbet','Superwin bet','Superwinbet','Superwin games','Superwinn games','Superwin homepage'];
 const slice=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)+1));
 const files={...icons};delete files[96];
 code=unique(code,slice('const brand=','var ROBOTS ='),`const brand="Superwinn";
const aliases=${JSON.stringify(names)};
const TITLE=${JSON.stringify(title)};
const DESC=${JSON.stringify(desc)};
const iconUrl=CANONICAL+"logo-512x512.png";
const brandIcons={...${JSON.stringify(files)},96:ICON};
`);
 code=unique(code,'description: DESC,\n      publisher:',`description: DESC,
      potentialAction:{"@type":"SearchAction",target:CANONICAL+"?q={search_term_string}","query-input":"required name=search_term_string"},
      publisher:`);
 code=unique(code,'logo: iconUrl,','logo: {"@type":"ImageObject",url:iconUrl,width:512,height:512},');
 code=unique(code,'icons: [{ src: "/favicon.png", sizes: "96x96", type: "image/png" }]','icons: [48,96,192,512].map(n=>({src:"/logo-"+n+"x"+n+".png",sizes:n+"x"+n,type:"image/png"}))');
 code=unique(code,'    if (["/favicon.png",',`    for(const n of [48,96,192,512])if(url.pathname==='/logo-'+n+'x'+n+'.png'){
      return staticResponse(Uint8Array.from(atob(brandIcons[n]),c=>c.charCodeAt(0)), "image/png",request);
    }
    if (["/favicon.png",`);
 code=unique(code,'    const pageTitle=games?"Superwin Games":TITLE;', `    const pageTitle=games?"Superwinn Games | Superwin":TITLE;
    const crawled=!url.search;
    const robots=crawled?'index, follow, max-image-preview:large, max-snippet:-1':'noindex, follow';`);
 const tags=[48,96,192,512].map(n=>'<link rel="'+(n===512?'apple-touch-icon':'icon')+'" type="image/png" sizes="'+n+'x'+n+'" href="https://superwinn.net/logo-'+n+'x'+n+'.png">').join('');
 code=unique(code,slice('      \'<link rel="icon"', '      \'<link rel="manifest"'),`      '<meta name="robots" content="'+robots+'">',
      '${tags}<link rel="shortcut icon" href="/favicon.ico">',
      '<link rel="preload" as="image" href="/logo-192x192.png">',
`);
 code=code.replace('name="application-name" content="Superwin"','name="application-name" content="Superwinn"').replace('property="og:site_name" content="Superwin"','property="og:site_name" content="Superwinn"');
 code=unique(code,'    return identityResponse(res, { title: pageTitle, extra });',`    const rendered=await identityResponse(res, {title:pageTitle,extra});
    if(!crawled)return rendered;
    const html=await rendered.text();
    return new Response(html.replace(/<\\/body\\s*>/i,()=>${JSON.stringify(guide)}+'</body>'),{headers:rendered.headers,status:rendered.status});`);
 code=unique(code,'  document.head.append(style);',encoded('  style.textContent+='+JSON.stringify(css)+';\n  document.head.append(style);'));
 code=unique(code,'  let initial=!location.search',encoded('  const mountBrand=('+brandSearch.toString()+')('+JSON.stringify(queries)+',go);\n  let initial=!document.querySelector(\'meta[name=sw-entry]\')&&!location.search'));
 code=unique(code,"    if(!one('.sw-desktop',header))headerTools(header);",encoded("    if(!one('.sw-desktop',header))headerTools(header);\n    mountBrand(header);"));
 // No shadow navigation or extra request when the terms are already settled.
 const start=mobile.indexOf(" if(document.querySelector('meta[name=sw-entry]')");
 const end=mobile.indexOf(" if(typeof window.setTimeout",start);
 if(start<0||end<=start)throw Error('Unknown mobile navigation');
 mobile=mobile.slice(0,start)+' ('+enterGames.toString()+')();\n'+mobile.slice(end);
 return {...src,'worker.mjs':code,'mobile.mjs':mobile};
}
