// Player presentation only. Links, sessions, provider names and games retain
// their existing values and handlers.
export function applyNextwinPlayerBrand(doc=document){
 if(!doc.querySelector('.app.player'))return;
 doc.documentElement.classList.add('nextwin-player');
 if(doc.title!=='Superwinn.net')doc.title='Superwinn.net';
 const theme=doc.querySelector('meta[name="theme-color"]');
 if(theme&&theme.content!=='#071321')theme.content='#071321';
 for(const node of doc.querySelectorAll('.app.player .site-brand,.drawer .site-brand')){
  if(node.textContent!=='Superwinn.net')node.textContent='Superwinn.net';
  if(node.getAttribute('aria-label')!=='Superwinn.net')node.setAttribute('aria-label','Superwinn.net');
 }
 for(const element of doc.querySelectorAll('.app.player .cashback,.app.player .player-support span,.app.player .release-version,.app.player .sw-hero-copy small,.app.player .rebrand-race>span,.drawer button,.drawer .brand')){
  for(const node of element.childNodes){
   if(node.nodeType!==3)continue;
   const text=node.nodeValue.replace(/\b(?:ZPLAY(?:\.(?:NET|BET))?|SUPERWINN?\.NET|SUPERWIN)\b/gi,'Superwinn.net');
   if(text!==node.nodeValue)node.nodeValue=text;
  }
 }
 // Only the displayed label changes; the existing destination stays intact.
 for(const link of doc.querySelectorAll('.app.player a'))for(const node of link.childNodes){
  if(node.nodeType!==3)continue;
  const text=node.nodeValue.replace(/(?:https?:\/\/)?superwin-player\.apdiy61\.workers\.dev\/?/gi,'superwinn.net');
  if(text!==node.nodeValue)node.nodeValue=text;
 }
}

if(typeof document!=='undefined'){
 const apply=()=>applyNextwinPlayerBrand(document);
 let frame=0;const schedule=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;apply();});};
 apply();
 // React can replace the original shell after login or navigation.
 const observer=new MutationObserver(schedule);
 observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-label']});
}
