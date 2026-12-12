// Native navigation remains available while modules load or the lobby is restored.
// This form submits only the original explicit ETB launch; it never spins or credits.
let installed=false;
export function createPlayForm(path,label='Play · ETB',className='restored-sheet-play'){
 if(!/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(path))throw Error('INVALID_GAME_PATH');
 const form=document.createElement('form');
 form.method='post';form.action=path;form.className='sw-launch-form';
 const mode=document.createElement('input');mode.type='hidden';mode.name='mode';mode.value='real';
 const button=document.createElement('button');button.type='submit';button.className=className;button.textContent=label;
 form.append(mode,button);
 if(!installed){installed=true;window.addEventListener('pageshow',()=>{
  for(const form of document.querySelectorAll('.sw-launch-form')){
   delete form.dataset.swSubmitting;const control=form.querySelector('button');
   if(control){control.disabled=false;control.removeAttribute('aria-busy');}
  }
 });}
 form.addEventListener('submit',event=>{
  if(event.defaultPrevented)return;
  if(form.dataset.swSubmitting){event.preventDefault();return;}
  form.dataset.swSubmitting='1';button.disabled=true;button.setAttribute('aria-busy','true');
  try{sessionStorage.setItem('nextwin:pending-play:v1',JSON.stringify({path}));}catch{}
 });
 return form;
}
