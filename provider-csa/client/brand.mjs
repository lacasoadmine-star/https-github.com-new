// Display labels only: keep original links, account fields and event handlers.
const brandPattern=/\b(?:zplay(?:bet)?(?:\.(?:xyz|net|com|bet))?|superwinn?(?:\.(?:net|bet))?)\b/gi;
const replace=value=>String(value).replace(brandPattern,'Nextwin.bet');
const excluded='script,style,textarea,input,code,pre,svg,[contenteditable="true"]';
function text(node){if(node.parentElement&&!node.parentElement.closest(excluded)){let next=replace(node.nodeValue);if(node.parentElement.closest('footer'))next=next.replace(/\s*[·-]\s*v\d+\.\d+(?:\.\d+)?\b/g,'');if(next!==node.nodeValue)node.nodeValue=next;}}
function element(node){
 if(node.closest(excluded))return;
 for(const key of['alt','title','aria-label','placeholder']){const value=node.getAttribute(key);if(value){const next=replace(value);if(next!==value)node.setAttribute(key,next);}}
 // The old promotional raster contains the previous operator name.
 // Replace its artwork while retaining the original clickable container.
 if(node.matches('img')&&new URL(node.getAttribute('src')||'',location.href).pathname==='/zplaybet-v232/reference-promo.webp')node.src='/csa-assets-r3/brand-promo.svg?v=nextwin-text-20261204-r1';
}
function apply(root){
 if(root.nodeType===Node.TEXT_NODE){text(root);return;}
 if(root.nodeType!==Node.ELEMENT_NODE||root.closest(excluded))return;
 element(root);for(const item of root.querySelectorAll('[alt],[title],[aria-label],[placeholder],img'))element(item);
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode())text(node);
}
document.documentElement.classList.add('nextwin-labels');
let frame=0;const pending=new Set();
function flush(){frame=0;const view=new URL(location.href).searchParams.get('view');const title=view==='games'?'Nextwin games':view==='casino'?'Nextwin-casino':'Nextwin.bet';if(title!==document.title)document.title=title;for(const node of pending)if(node.isConnected)apply(node);pending.clear();}
const observer=new MutationObserver(records=>{for(const record of records){if(record.type==='characterData')pending.add(record.target);else for(const node of record.addedNodes)pending.add(node);}if(!frame)frame=requestAnimationFrame(flush);});
function start(){apply(document.body);pending.add(document.body);flush();observer.observe(document.body,{subtree:true,childList:true,characterData:true});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
