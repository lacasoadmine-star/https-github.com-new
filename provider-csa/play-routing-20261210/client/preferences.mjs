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
const PENDING_PLAY='nextwin:pending-play:v1';
const permitted=path=>typeof path==='string'&&/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(path);
export function pendingPlay(path){try{const value=JSON.parse(sessionStorage.getItem(PENDING_PLAY)||'null');return value?.path===path;}catch{return false;}}
let playInFlight=null;
// Repeat taps may share only the same game's launch. A different card must not
// report success for the first game's request or create a competing grant.
export function beginPlay(path){
 if(!permitted(path))return Promise.reject(Error('Select a game from Games.'));
 if(playInFlight){
  if(playInFlight.path!==path)return Promise.reject(Object.assign(Error('A game is already opening. Please wait.'),{code:'PLAY_LAUNCH_IN_PROGRESS'}));
  return playInFlight.promise;
 }
 const launch={path,promise:null};playInFlight=launch;
 launch.promise=launchPlay(path).catch(error=>{if(playInFlight===launch)playInFlight=null;throw error;});
 return launch.promise;
}
async function launchPlay(path){
 // A form navigation creates and opens the authorised launch on the server.
 // Session storage records the requested route for login. It carries no authority.
 try{sessionStorage.setItem(PENDING_PLAY,JSON.stringify({path}));}catch{}
 const form=document.createElement('form');
 form.method='post';form.action=path;form.hidden=true;
 const input=document.createElement('input');input.type='hidden';input.name='mode';input.value="real";
 form.append(input);document.body.append(form);
 try{form.submit();}catch(error){form.remove();throw error;}
}
export function preparePlayLink(link){
 link.addEventListener('click',async event=>{
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
  event.preventDefault();if(link.dataset.launching)return;
  link.dataset.launching='1';link.setAttribute('aria-busy','true');
  const prior=link.parentElement.querySelector('[data-play-error]');prior?.remove();
  try{await beginPlay(new URL(link.href,location.href).pathname);}
  catch(error){const message=document.createElement('p');message.dataset.playError='1';message.setAttribute('role','alert');message.textContent=error.message;link.after(message);delete link.dataset.launching;link.removeAttribute('aria-busy');}
 });
}
if(typeof window!=='undefined')window.addEventListener('storage',event=>{if(event.key===KEY||event.key===null){memoryOnly=false;for(const button of document.querySelectorAll('.restored-sheet-like'))paint(button);window.dispatchEvent(new Event('nextwin-likes-change'));}});
// A restored lobby must accept its next intentional Play immediately.
if(typeof window!=='undefined')for(const event of['pagehide','pageshow'])window.addEventListener(event,()=>{playInFlight=null;for(const link of document.querySelectorAll('[data-launching]')){delete link.dataset.launching;link.removeAttribute('aria-busy');}});
