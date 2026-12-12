import {rememberEntryPlay} from './intent.mjs';

export const oldAsset='/csa-assets-r3/catalogue-directory.mjs?v=etb-20261210';
export const newAsset='/csa-assets-r3/catalogue-directory.mjs?v=guest-login-20261212-r1';
export const originalDirectoryScript=`// The hidden mode field remains successful when the submit button is disabled.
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
`;
export const entryPlayScript=originalDirectoryScript.replace('  button.disabled=true;','  rememberEntryPlay(form);\n  button.disabled=true;')+'\n'+rememberEntryPlay.toString()+'\n';

function changed(response,body,script=false){
 const headers=new Headers(response.headers);
 for(const name of ['content-length','content-encoding','etag'])headers.delete(name);
 headers.set('cache-control',script?'public, max-age=300':'private, no-store');
 return new Response(body,{status:response.status,statusText:response.statusText,headers});
}

export function withGuestEntryPlay(retained){return {...retained,async fetch(request,env,ctx){
 const response=await retained.fetch(request,env,ctx);
 if(request.method!=='GET'||response.status!==200)return response;
 const url=new URL(request.url),type=response.headers.get('content-type')||'';
 if(url.pathname==='/csa-assets-r3/catalogue-directory.mjs'&&type.includes('javascript')){
  const body=await response.text();
  // Preserve an unrecognized future asset rather than changing its handlers.
  return body===originalDirectoryScript?changed(response,entryPlayScript,true):new Response(body,response);
 }
 if(!/^\/games\/csa_[a-z0-9_-]{1,64}\/?$/.test(url.pathname)||!type.includes('text/html'))return response;
 const body=await response.text();
 if(!body.includes('<form class="play"')||body.split(oldAsset).length!==2)return new Response(body,response);
 return changed(response,body.replace(oldAsset,newAsset));
}};}
