// The hidden mode field remains successful when the submit button is disabled.
document.addEventListener('submit',event=>{
  const form=event.target;
  if(!form.matches('form.play'))return;
  const button=form.querySelector('button');
  if(button.disabled){event.preventDefault();return;}
  button.disabled=true;
});
window.addEventListener('pageshow',()=>{
  for(const button of document.querySelectorAll('form.play button:disabled'))button.disabled=false;
});
