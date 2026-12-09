// Public navigation labels and destinations only; APIs and account data stay intact.
export function publicPortalTarget(value){
 const url=new URL(value),origins={'https://superwin-player.apdiy61.workers.dev':'https://superwinn.net','https://play.superwinn.net':'https://superwinn.net','https://www.superwinn.net':'https://superwinn.net','https://superwin-agent.apdiy61.workers.dev':'https://agentsystem.superwinn.net','https://agent.superwinn.net':'https://agentsystem.superwinn.net'};
 const origin=origins[url.origin];
 if(!origin||url.username||url.password||/^\/(?:api|_csa|csa-assets-r\d+)(?:\/|$)/.test(url.pathname))return null;
 return new URL(url.pathname+url.search+url.hash,origin).href;
}
export function installPublicPortalLinks({redirect=true}={}){
 if(redirect){const target=publicPortalTarget(location.href);if(target){location.replace(target);return;}}
 function update(){
  for(const link of document.querySelectorAll('a[href]:not([download])')){
   const raw=link.getAttribute('href');if(!/^(?:https?:)?\/\//i.test(raw))continue;
   let url;try{url=new URL(raw,location.href);}catch{continue;}
   if(/^\/(?:api|_csa|csa-assets-r\d+)(?:\/|$)/.test(url.pathname))continue;
   const target=publicPortalTarget(url.href);
   if(target)link.setAttribute('href',target);
   else if(!['https://superwinn.net','https://agentsystem.superwinn.net'].includes(url.origin))continue;
   for(const node of link.childNodes)if(node.nodeType===3){const value=node.nodeValue.replace(/(?:https?:\/\/)?superwin-player\.apdiy61\.workers\.dev[^\s]*/gi,'superwinn.net').replace(/(?:https?:\/\/)?superwin-agent\.apdiy61\.workers\.dev[^\s]*/gi,'agentsystem.superwinn.net');if(value!==node.nodeValue)node.nodeValue=value;}
  }
 }
 let frame=0;const schedule=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;update();});};
 update();
 new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['href']});
}
export function patchPublicPortalLinks(source){
 if(source.includes('/*superwinn-public-links-v2*/'))return source;
 const old=source.indexOf('/*superwinn-public-links-v1*/');
 if(old!==-1){const start=source.lastIndexOf('\n(function installPublicPortalLinks(',old);if(start===-1)throw Error('PUBLIC_LINKS_SOURCE_CHANGED');source=source.slice(0,start)+source.slice(old+'/*superwinn-public-links-v1*/'.length);}
 return source+'\n'+publicPortalTarget.toString()+'\n('+installPublicPortalLinks.toString()+')();\n/*superwinn-public-links-v2*/\n';
}

// Restore the original public Worker location without changing handlers or URLs.
export function stripPublicPortalLinks(source){
 if(typeof source!=='string')throw Error('PUBLIC_LINKS_SOURCE_REQUIRED');
 for(const version of[3,2,1]){
  const marker=`/*superwinn-public-links-v${version}*/`,at=source.indexOf(marker);if(at===-1)continue;
  const install=source.lastIndexOf('\n(function installPublicPortalLinks(',at);if(install===-1)throw Error('PUBLIC_LINKS_SOURCE_CHANGED');
  let start=install;
  if(version>=2){start=source.lastIndexOf('\nfunction publicPortalTarget(',install);if(start===-1||source.slice(start,install).trim()!==publicPortalTarget.toString())throw Error('PUBLIC_LINKS_HELPER_CHANGED');}
  source=source.slice(0,start)+source.slice(at+marker.length);
 }
 return source;
}
