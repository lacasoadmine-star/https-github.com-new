// Public navigation labels and destinations only; APIs and account data stay intact.
export function installPublicPortalLinks(){
 const origins={'https://superwin-player.apdiy61.workers.dev':'https://superwinn.net','https://superwin-agent.apdiy61.workers.dev':'https://agentsystem.superwinn.net'};
 function update(){
  for(const link of document.querySelectorAll('a[href]:not([download])')){
   const raw=link.getAttribute('href');if(!/^(?:https?:)?\/\//i.test(raw))continue;
   let url;try{url=new URL(raw,location.href);}catch{continue;}
   const origin=origins[url.origin];
   if(!origin||/^\/(?:api|_csa|csa-assets-r\d+)(?:\/|$)/.test(url.pathname))continue;
   const publicUrl=new URL(url.pathname+url.search+url.hash,origin);
   link.setAttribute('href',publicUrl.href);
   for(const node of link.childNodes)if(node.nodeType===3){const value=node.nodeValue.replace(/(?:https?:\/\/)?superwin-player\.apdiy61\.workers\.dev[^\s]*/gi,'superwinn.net').replace(/(?:https?:\/\/)?superwin-agent\.apdiy61\.workers\.dev[^\s]*/gi,'agentsystem.superwinn.net');if(value!==node.nodeValue)node.nodeValue=value;}
  }
 }
 update();
 new MutationObserver(update).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['href']});
}
export function patchPublicPortalLinks(source){
 if(source.includes('/*superwinn-public-links-v1*/'))return source;
 return source+'\n('+installPublicPortalLinks.toString()+')();\n/*superwinn-public-links-v1*/\n';
}
