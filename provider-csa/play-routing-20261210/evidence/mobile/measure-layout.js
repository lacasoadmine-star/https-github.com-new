() => {
  const link = document.querySelector('#zplay-live-catalog .csa-full-catalogue');
  const identify = element => element ? {tag:element.tagName.toLowerCase(),id:element.id || null,classes:[...element.classList]} : null;
  const rect = element => {
    if (!element) return null;
    const r=element.getBoundingClientRect(),s=getComputedStyle(element);
    return {...identify(element),x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,display:s.display,position:s.position,zIndex:s.zIndex,scrollMarginTop:s.scrollMarginTop,scrollMarginBottom:s.scrollMarginBottom};
  };
  if (!link) return {error:'CATALOGUE_LINK_NOT_FOUND'};
  const r=link.getBoundingClientRect();
  const points=[['center',r.left+r.width/2,r.top+r.height/2],['top-left',r.left+4,r.top+4],['top-right',r.right-4,r.top+4],['bottom-left',r.left+4,r.bottom-4],['bottom-right',r.right-4,r.bottom-4]].map(([name,x,y])=>{
    const inViewport=x>=0&&x<innerWidth&&y>=0&&y<innerHeight,hit=inViewport?document.elementFromPoint(x,y):null;
    return {name,x,y,inViewport,linkReceivesPointer:!!hit&&(hit===link||link.contains(hit)),hit:identify(hit)};
  });
  const selectors=['.cashback','.player-header','.sw-local-time','.bottom-nav','.sw-support-launcher','.portal-r9-scroll-top','.csa-search-bar','.csa-filter-toggle','.csa-filter-panel','.csa-studio-rail'];
  return {viewport:{width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth},scrollY,link:rect(link),points,controls:selectors.map(selector=>({selector,rect:rect(document.querySelector(selector))})),catalogueLinkCount:document.querySelectorAll('#zplay-live-catalog .csa-full-catalogue').length,catalogueCount:document.querySelector('[data-catalog-count]')?.textContent?.trim() || null};
}
