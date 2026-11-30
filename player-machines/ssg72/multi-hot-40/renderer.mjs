import {M40_SYMBOL_FRAME} from './assets.mjs';
export const M40_SCENE=Object.freeze({width:1363,height:740,grid:Object.freeze({x:390,y:174,width:562,height:453}),controls:Object.freeze({spin:{x:1135,y:280,width:164,height:164},auto:{x:1174,y:187,width:86,height:86},bet:{x:1174,y:451,width:86,height:86},quick:{x:1271,y:254,width:50,height:59},menu:{x:38,y:653,width:42,height:46},sound:{x:1290,y:659,width:35,height:35}})});
export function fitM40Viewport(width,height){if(!(width>0&&height>0))throw Error('M40_VIEWPORT');const scale=Math.min(width/M40_SCENE.width,height/M40_SCENE.height);return {scale,x:(width-M40_SCENE.width*scale)/2,y:(height-M40_SCENE.height*scale)/2,width:M40_SCENE.width*scale,height:M40_SCENE.height*scale};}
const validGrid=grid=>Array.isArray(grid)&&grid.length===4&&grid.every(row=>Array.isArray(row)&&row.length===5&&row.every(s=>Object.hasOwn(M40_SYMBOL_FRAME,s)));
// Displays supplied, validated receipts only. No network, RNG or wallet writes.
export function createM40Renderer({canvas,art,requestFrame=requestAnimationFrame,cancelFrame=cancelAnimationFrame,reducedMotion=false,decorations={},onPresented=()=>{}}){
 const context=canvas.getContext('2d');if(!context)throw Error('M40_CANVAS');let grid=null,round=null,started=0,raf=null,closed=false,fast=false,pending=false;
 const state={balance:'—',bet:'—',win:'0.00',wheel:1,phase:'DISCONNECTED',muted:true,hover:null};
 function text(value,x,y,size=18,color='#fff'){context.font='bold '+size+'px Arial';context.textAlign='center';context.textBaseline='middle';context.fillStyle=color;context.fillText(value,x,y);}
 function paint(time=0){if(closed)return;const rect=canvas.getBoundingClientRect(),dpr=Math.min(2,globalThis.devicePixelRatio||1),w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}context.setTransform(1,0,0,1,0,0);context.clearRect(0,0,w,h);const fit=fitM40Viewport(w,h);context.translate(fit.x,fit.y);context.scale(fit.scale,fit.scale);art.background(context,M40_SCENE);
  context.save();context.beginPath();context.rect(382,25,578,150);context.clip();art.draw(context,'Multiplier/Background',{x:292,y:38,width:758,height:758});art.draw(context,'Multiplier/Numbers',{x:337,y:0,width:668,height:668});context.restore();
  art.draw(context,'Box/Background',{x:383,y:22,width:576,height:613});
  const box=M40_SCENE.grid,cw=box.width/5,ch=box.height/4,animating=pending&&round,elapsed=Math.max(0,time-started);
  if(grid){context.save();context.beginPath();context.rect(box.x,box.y,box.width,box.height);context.clip();for(let c=0;c<5;c++)for(let r=0;r<4;r++){
   const symbol=grid[r][c],frame=M40_SYMBOL_FRAME[symbol],shift=animating&&!reducedMotion?Math.max(0,1-Math.min(1,elapsed/(fast?250:900+c*130)))*ch*2:0;
   art.draw(context,frame,{x:box.x+c*cw-cw*.55,y:box.y+r*ch-ch*.52+shift,width:cw*2.1,height:ch*2.1});
  }context.restore();}
  for(const[name,frame]of Object.entries({spin:animating?'SpinStop':'Spin',auto:'AutoPlay',bet:'Bet',quick:'QuickPlay',menu:'Menu',sound:state.muted?'SoundOff':'SoundOn'})){
   const b=M40_SCENE.controls[name],hover=state.hover===name,chosen=hover&&!animating&&['spin','auto','bet'].includes(name)?frame+'Hover':frame;art.draw(context,'Buttons/'+chosen,{x:b.x,y:b.y,width:b.width,height:b.height});
  }
  for(const[name,b]of [['balance',{x:382,y:655,width:166,height:52}],['bet',{x:794,y:655,width:166,height:52}]]){art.draw(context,'Start/Footer'+(name==='bet'?'Bet':'Balance'),b);text(name.toUpperCase(),b.x+b.width/2,b.y+16,14,'#e7ef00');text(state[name]+' ETB',b.x+b.width/2,b.y+35,15);}
  if(Number(state.win)>0){art.draw(context,'Start/FooterWin',{x:580,y:655,width:180,height:56});text('WIN',670,669,13,'#e7ef00');text(state.win+' ETB',670,690,17);}
  if(decorations.logo)decorations.logo.draw(context,{animation:'animation',timeSeconds:reducedMotion?0:time/1000,loop:true,box:{x:50,y:65,width:320,height:115}});
  if(state.wheel!==2)text(state.wheel+'x',671,99,72,'#effa54');
  if(animating){const complete=reducedMotion||elapsed>=(fast?250:1420);if(complete){pending=false;const id=round.roundId;round=null;onPresented(id);}else raf=requestFrame(paint);}
 }
 function setAccount(view){if(closed)return;for(const k of ['balance','bet','win','phase','muted','hover'])if(k in view)state[k]=view[k];paint();}
 function restore(receipt){if(!validGrid(receipt?.grid)||!Number.isInteger(receipt.wheelMultiplier))throw Error('M40_VALIDATED_RECEIPT_REQUIRED');grid=structuredClone(receipt.grid);state.wheel=receipt.wheelMultiplier;state.win=receipt.finalWin;paint();}
 function present(receipt){if(closed||pending)throw Error('M40_PRESENTATION_BUSY');restore(receipt);round=receipt;pending=true;fast=false;started=performance.now();raf=requestFrame(paint);}
 function accelerate(){if(!pending)return false;fast=true;return true;}
 function hit(clientX,clientY){const r=canvas.getBoundingClientRect(),fit=fitM40Viewport(r.width,r.height),x=(clientX-r.left-fit.x)/fit.scale,y=(clientY-r.top-fit.y)/fit.scale;return Object.entries(M40_SCENE.controls).find(([,b])=>x>=b.x&&x<=b.x+b.width&&y>=b.y&&y<=b.y+b.height)?.[0]??null;}
 function close(){if(closed)return;closed=true;cancelFrame(raf);grid=null;round=null;}
 return Object.freeze({paint,setAccount,restore,present,accelerate,hit,close});
}
