// Presentation history only. Native controls retain their handlers and API calls.
export function installVideoNavigation({doc=document,win=window}={}) {
  if(win.location.pathname!=='/'||doc.documentElement.dataset.swVideoNavigation)return;
  doc.documentElement.dataset.swVideoNavigation='1';
  const key='swVideoNavigation',returnKey='superwin:lobby-return:v1';
  const allowed=new Set(['home','games','popular','sports','live','live casino','tv games','virtual sport','all games','bonuses','tournaments','sport race']);
  let replay=false,disposed=false,restoreTimer=null,restoreObserver=null;
  const label=button=>(button.getAttribute('aria-label')||[...button.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ')||button.textContent).trim().replace(/\s+/g,' ').toLowerCase();
  const current=()=>win.history.state?.[key];
  const write=(state,push=false)=>win.history[push?'pushState':'replaceState']({...win.history.state,[key]:state},'');
  const scroll=()=>({x:Math.max(0,win.scrollX||0),y:Math.max(0,win.scrollY||0)});
  function lobby() {
    const root=doc.getElementById('zplay-live-catalog');if(!root)return null;
    const selected=(selector,attribute)=>root.querySelector(selector)?.getAttribute(attribute)||'';
    return {view:selected('[data-csa-view][aria-selected=true]','data-csa-view'),filter:selected('[data-catalog-filter][aria-pressed=true]','data-catalog-filter'),studio:selected('[data-csa-studio][aria-pressed=true]','data-csa-studio'),category:root.querySelector('select[aria-label="Game type"]')?.value||'all',query:(root.querySelector('input[type=search]')?.value||'').slice(0,100),loaded:Math.min(480,Number(root.querySelector('[data-csa-grid]')?.dataset.csaLoaded)||0),studioScroll:root.querySelector('.csa-studio-rail')?.scrollLeft||0};
  }
  function remember() {const state=current();if(state)write({...state,...scroll(),lobby:lobby()||state.lobby});}
  function safeState(state) {
    if(!state||state.version!==1||!allowed.has(state.view)||!Number.isFinite(state.y)||state.y<0||state.y>10000000)return null;
    return state;
  }
  function initialView() {
    const value=doc.body.dataset.portalView;
    return value==='home'?'home':value==='popular'?'popular':'games';
  }
  if(!safeState(current()))write({version:1,view:initialView(),...scroll()});
  function stopRestore(){restoreObserver?.disconnect();restoreObserver=null;win.clearTimeout(restoreTimer);restoreTimer=null;}
  function restore(state,navigate=false) {
    stopRestore();let phase=0,loads=0,scheduled=false;
    const saved=state.lobby;
    const clicked=new Set();
    function run() {
      scheduled=false;if(disposed)return;
      if(navigate){
        if(!doc.querySelector('.bottom-nav'))return;
        navigate=false;replay=true;try{nativeControl(state.view)?.click();}finally{replay=false;}
      }
      const root=doc.getElementById('zplay-live-catalog');
      if(saved&&['games','all games','home','popular','live casino','live','tv games','virtual sport'].includes(state.view)) {
        if(!root||root.getAttribute('aria-busy')==='true')return;
        const controls=[['[data-csa-view]','data-csa-view',saved.view],['[data-catalog-filter]','data-catalog-filter',saved.filter],['[data-csa-studio]','data-csa-studio',saved.studio]];
        while(phase<controls.length){const [selector,attribute,value]=controls[phase++];const button=[...root.querySelectorAll(selector)].find(n=>n.getAttribute(attribute)===value);if(button&&button.getAttribute(attribute==='data-csa-view'?'aria-selected':'aria-pressed')!=='true'){replay=true;try{button.click();}finally{replay=false;}return;}}
        const category=root.querySelector('select[aria-label="Game type"]');
        if(category&&category.value!==saved.category&&!clicked.has('category')&&[...category.options].some(o=>o.value===saved.category)){clicked.add('category');category.value=saved.category;category.dispatchEvent(new win.Event('change',{bubbles:true}));return;}
        const search=root.querySelector('input[type=search]');
        if(search&&search.value!==saved.query&&!clicked.has('query')){clicked.add('query');search.value=saved.query;search.dispatchEvent(new win.Event('input',{bubbles:true}));return;}
        const count=Number(root.querySelector('[data-csa-grid]')?.dataset.csaLoaded)||0,more=root.querySelector('[data-catalog-more]');
        if(count<saved.loaded&&more&&!more.hidden&&!more.disabled&&loads++<10){more.click();return;}
        const rail=root.querySelector('.csa-studio-rail');if(rail)rail.scrollLeft=saved.studioScroll||0;
      }
      win.scrollTo({left:state.x||0,top:state.y,behavior:'instant'});stopRestore();
    }
    restoreObserver=new win.MutationObserver(()=>{if(!scheduled){scheduled=true;win.requestAnimationFrame(run);}});
    restoreObserver.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-busy','data-csa-loaded']});
    restoreTimer=win.setTimeout(stopRestore,15000);win.requestAnimationFrame(run);
  }
  function nativeControl(view) {
    const direct=[...doc.querySelectorAll('.bottom-nav button,.drawer button')].find(n=>label(n)===view);if(direct)return direct;
    const open=doc.querySelector('button[aria-label="Open menu"]');open?.click();
    // React commits the newly opened drawer after the original click returns.
    // A later Back/Forward must not replay an older pending selection.
    win.requestAnimationFrame(()=>{if(disposed||current()?.view!==view||current()?.overlay)return;const button=[...doc.querySelectorAll('.drawer button')].find(n=>label(n)===view);if(button){replay=true;try{button.click();}finally{replay=false;}}});
    return null;
  }
  function onPop(event) {
    const state=safeState(event.state?.[key]);if(!state)return;
    replay=true;
    try {
      if(state.overlay==='menu'){if(!doc.querySelector('.drawer'))doc.querySelector('button[aria-label="Open menu"]')?.click();return;}
      doc.querySelector('button[aria-label="Close menu"]')?.click();
      const button=nativeControl(state.view);button?.click();
    } finally {replay=false;}
    restore(state);
  }
  function onClick(event) {
    if(replay||disposed||event.defaultPrevented||event.button>0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const anchor=event.target.closest?.('a[href]');
    if(anchor){let target;try{target=new URL(anchor.href,win.location.href);}catch{return;}
      if(target.origin===win.location.origin&&/^\/games\/csa_[a-z0-9_-]{1,64}\/?$/.test(target.pathname)){
        remember();try{win.sessionStorage.setItem(returnKey,JSON.stringify({at:Date.now(),state:current()}));}catch{}
      }return;
    }
    const button=event.target.closest?.('button');if(!button)return;
    if(button.getAttribute('aria-label')==='Open menu'){
      if(current()?.overlay!=='menu'){remember();write({...current(),overlay:'menu'},true);}return;
    }
    if(button.getAttribute('aria-label')==='Close menu'){
      if(current()?.overlay==='menu')win.history.back();return;
    }
    if(!button.closest('.bottom-nav,.drawer'))return;
    const view=label(button);if(!allowed.has(view))return;
    const old=current();if(old?.view===view&&!old.overlay)return;
    const fromMenu=old?.overlay==='menu';if(!fromMenu)remember();
    write({version:1,view,x:0,y:0},!fromMenu);
  }
  function onPageShow(event) {
    let saved;try{saved=JSON.parse(win.sessionStorage.getItem(returnKey)||'null');win.sessionStorage.removeItem(returnKey);}catch{}
    if(saved&&Date.now()-saved.at>=0&&Date.now()-saved.at<3600000&&safeState(saved.state)){
      const state={...saved.state};delete state.overlay;write(state);restore(state,true);
    }else if(event.persisted&&safeState(current()))restore(current());
  }
  doc.addEventListener('click',onClick,true);win.addEventListener('popstate',onPop);win.addEventListener('pageshow',onPageShow);
  // Modules may finish loading after pageshow on a newly returned document.
  onPageShow({persisted:false});
  return {dispose(){disposed=true;stopRestore();doc.removeEventListener('click',onClick,true);win.removeEventListener('popstate',onPop);win.removeEventListener('pageshow',onPageShow);delete doc.documentElement.dataset.swVideoNavigation;}};
}
