// Personal catalogue preferences only; no invented public like totals.
const KEY='nextwin:liked-game-ids:v1',valid=id=>typeof id==='string'&&/^csa_[A-Za-z0-9_-]{1,64}$/.test(id);
let memory=new Set(),memoryOnly=false;
export function readLikedGames(){
 if(memoryOnly)return new Set(memory);
 try{const value=JSON.parse(localStorage.getItem(KEY)||'[]');return new Set(Array.isArray(value)?value.filter(valid).slice(0,500):[]);}catch{return new Set(memory);}
}
function paint(button){
 const liked=readLikedGames().has(button.dataset.likeGame);
 button.setAttribute('aria-pressed',String(liked));button.setAttribute('aria-label',(liked?'Unlike':'Like')+' '+button.dataset.likeTitle);
 button.querySelector('.restored-sheet-like-count').textContent=liked?'1':'0';
}
export function createLikeButton(game){
 const button=document.createElement('button');button.type='button';button.className='restored-sheet-like';button.dataset.likeGame=game.id;button.dataset.likeTitle=game.title;
 button.title='Your like on this device';
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
 const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d','M7 10H3v11h4V10Zm3 11h8a2 2 0 0 0 2-1.6l1.5-7A2 2 0 0 0 19.5 10H14l1-5c.4-2-2-3-3-1L7 11v8l3 2Z');icon.append(path);
 const count=document.createElement('span');count.className='restored-sheet-like-count';button.append(icon,count);
 button.addEventListener('click',()=>{
  const likes=readLikedGames();if(likes.has(game.id))likes.delete(game.id);else if(valid(game.id)&&likes.size<500)likes.add(game.id);
  memory=likes;try{localStorage.setItem(KEY,JSON.stringify([...likes]));memoryOnly=false;}catch{memoryOnly=true;}
  paint(button);window.dispatchEvent(new Event('nextwin-likes-change'));
 });
 paint(button);return button;
}
export function preparePlayLink(link){
 link.addEventListener('click',event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
  if(link.dataset.launching){event.preventDefault();return;}
  link.dataset.launching='1';link.setAttribute('aria-busy','true');
  setTimeout(()=>{delete link.dataset.launching;link.removeAttribute('aria-busy');},8000);
 });
}
if(typeof window!=='undefined')window.addEventListener('storage',event=>{if(event.key===KEY||event.key===null){memoryOnly=false;for(const button of document.querySelectorAll('.restored-sheet-like'))paint(button);window.dispatchEvent(new Event('nextwin-likes-change'));}});
// A restored lobby must accept its next intentional Play immediately.
if(typeof window!=='undefined')for(const event of['pagehide','pageshow'])window.addEventListener(event,()=>{for(const link of document.querySelectorAll('[data-launching]')){delete link.dataset.launching;link.removeAttribute('aria-busy');}});
