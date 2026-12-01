import {assets} from '../../public/official-startup-assets.mjs';
// The original PR25 SmartSoft loader and Yes/No controls are common provider
// assets. This code owns readiness and sound consent for the distinct M40 ID.
export function createM40Startup({root,audio,document=root.ownerDocument}){
 const events=new AbortController(),cover=document.createElement('div'),dialog=document.createElement('div');
 cover.className='m40-loader';cover.setAttribute('role','status');cover.setAttribute('aria-label','Loading Multi Hot40');
 Object.assign(cover.style,{position:'absolute',inset:'0',zIndex:'40',display:'grid',placeItems:'center',background:'#000'});
 const logo=document.createElement('img');logo.src=assets.logo;logo.alt='SmartSoft';logo.style.width='210px';cover.append(logo);
 Object.assign(dialog.style,{position:'absolute',inset:'0',display:'none',placeContent:'center',justifyItems:'center',gap:'20px',background:'rgba(0,0,0,.9)',color:'#fff',font:'24px "M40 Startup",Arial',zIndex:'41'});
 dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','Would you like sound?');
 const question=document.createElement('p');question.textContent='Would you like sound?';dialog.append(question);const row=document.createElement('div');row.style.display='flex';row.style.gap='20px';dialog.append(row);
 let closed=false,choosing=false,resolveChoice=null;
 for(const[label,enabled,key]of [['Yes',true,'yes'],['No',false,'no']]){
  const button=document.createElement('button');button.type='button';button.textContent=label;
  Object.assign(button.style,{backgroundImage:'url("'+assets[key]+'")',backgroundSize:'100% 100%',width:'180px',height:'68px',color:'white',border:'0',font:'inherit',cursor:'pointer'});
  button.addEventListener('click',async()=>{if(closed||choosing)return;choosing=true;const buttons=[...row.children];buttons.forEach(b=>b.disabled=true);
   try{await audio.choose(enabled);if(closed)return;dialog.style.display='none';const finish=resolveChoice;resolveChoice=null;finish?.(enabled);}
   catch(error){question.textContent='Sound could not start. Choose No to continue.';}
   finally{choosing=false;buttons.forEach(b=>b.disabled=false);}
  },{signal:events.signal});row.append(button);
 }
 root.append(cover,dialog);
 const fontReady=typeof FontFace==='function'?new FontFace('M40 Startup','url('+assets.font+')').load().then(font=>document.fonts.add(font)):Promise.resolve();
 async function begin(ready){
  try{await Promise.all([ready,fontReady]);if(closed)return false;cover.style.display='none';dialog.style.display='grid';row.querySelector('button').focus();return await new Promise(resolve=>{resolveChoice=resolve;});}
  catch(error){if(!closed){cover.textContent='The game could not finish loading.';cover.setAttribute('aria-label',error.message);}throw error;}
 }
 function close(){if(closed)return;closed=true;events.abort();resolveChoice?.(false);resolveChoice=null;cover.remove();dialog.remove();}
 return Object.freeze({begin,close});
}
