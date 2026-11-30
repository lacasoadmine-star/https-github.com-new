import {M40_SYMBOL_FRAME} from './assets.mjs';
// Numbers read clockwise from this title's native circular wheel texture.
// Geometry only: these repeats are not multiplier probabilities or RNG weights.
export const M40_WHEEL_ORDER=Object.freeze([2,1,2,5,1,3,5,2,5,2,4,1,3,5]);
export const M40_SCENE=Object.freeze({width:1363,height:740,grid:Object.freeze({x:390,y:174,width:562,height:453}),controls:Object.freeze({spin:{x:1135,y:280,width:164,height:164},auto:{x:1174,y:187,width:86,height:86},bet:{x:1174,y:451,width:86,height:86},quick:{x:1271,y:254,width:50,height:59},menu:{x:42,y:665,width:31,height:23},sound:{x:1293,y:663,width:30,height:24}})});
export function fitM40Viewport(width,height){if(!(width>0&&height>0))throw Error('M40_VIEWPORT');const scale=Math.min(width/M40_SCENE.width,height/M40_SCENE.height);return {scale,x:(width-M40_SCENE.width*scale)/2,y:(height-M40_SCENE.height*scale)/2,width:M40_SCENE.width*scale,height:M40_SCENE.height*scale};}
const validGrid=grid=>Array.isArray(grid)&&grid.length===4&&grid.every(row=>Array.isArray(row)&&row.length===5&&row.every(s=>Object.hasOwn(M40_SYMBOL_FRAME,s)));
// No requests, RNG, credits or settlements occur here. The host verifies a
// receipt before present(); a STOP click changes presentation duration only.
export function createM40Renderer({canvas,art,requestFrame=requestAnimationFrame,cancelFrame=cancelAnimationFrame,reducedMotion=false,decorations={},onPresented=()=>{},onReelStop=()=>{},now=()=>performance.now()}){
 const context=canvas.getContext('2d');if(!context)throw Error('M40_CANVAS');
 let grid=null,result=null,phase='IDLE',started=0,raf=null,closed=false,fast=false,reportedStops=0,wheelFrom=0,wheelTarget=0,displayAngle=0,completedAt=0,pausedAt=null,pausedTotal=0;
 const clock=()=>(pausedAt??now())-pausedTotal;
 const state={balance:'—',bet:'—',win:'0.00',wheel:2,muted:true,hover:null};
 function queue(){if(raf!==null||closed||pausedAt!==null)return;raf=requestFrame(time=>{raf=null;paint(time);});}
 function text(value,x,y,size=18,color='#fff'){context.font='bold '+size+'px "M40 Native",Arial';context.textAlign='center';context.textBaseline='middle';context.fillStyle=color;context.fillText(value,x,y);}
 function ring(name,angle,centerY){context.save();context.translate(671,centerY);context.rotate(angle);art.draw(context,name,{x:-334,y:-334,width:668,height:668});context.restore();}
 function wheel(time){
  if(phase==='REQUESTING'&&!reducedMotion)displayAngle=wheelFrom+(time-started)/180;
  else if(phase==='SETTLING'){const p=Math.min(1,Math.max(0,time-started)/(fast?200:1100)),ease=1-(1-p)**3;displayAngle=wheelFrom+(wheelTarget-wheelFrom)*ease;}
  else displayAngle=wheelTarget;
  context.save();context.beginPath();context.rect(382,25,578,150);context.clip();
  art.draw(context,'Multiplier/Background',{x:292,y:17,width:758,height:758});
  context.save();context.beginPath();context.rect(382,25,578,150);context.rect(596,25,154,140);context.clip('evenodd');ring('Multiplier/Numbers',displayAngle,334);context.restore();
  context.save();context.beginPath();context.rect(615,50,114,112);context.clip();ring('Multiplier/Light',displayAngle,365);context.restore();context.restore();
 }
 function symbol(name,box,blur=false){const key=M40_SYMBOL_FRAME[name],frame=blur?key.replace('Box/','Box/Blur/'):key;art.draw(context,frame,box);}
 function paint(time=now()){
  if(closed||pausedAt!==null)return;time-=pausedTotal;const rect=canvas.getBoundingClientRect(),dpr=Math.min(2,globalThis.devicePixelRatio||1),w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}context.setTransform(1,0,0,1,0,0);context.clearRect(0,0,w,h);const fit=fitM40Viewport(w,h);context.translate(fit.x,fit.y);context.scale(fit.scale,fit.scale);art.background(context,M40_SCENE);wheel(time);
  art.draw(context,'Box/Background',{x:372,y:12,width:596,height:634});
  const box=M40_SCENE.grid,cw=box.width/5,ch=box.height/4,age=Math.max(0,time-started),active=phase==='REQUESTING'||phase==='SETTLING';let finished=0;
  if(grid){context.save();context.beginPath();context.rect(box.x,box.y,box.width,box.height);context.clip();
   for(let col=0;col<5;col++){
    const duration=fast?180+col*15:700+col*120,stopped=phase!=='REQUESTING'&&(phase!=='SETTLING'||reducedMotion||age>=duration);
    if(stopped&&phase==='SETTLING'){finished++;if(reportedStops<=col){reportedStops=col+1;onReelStop(col+1);}}
    const cells=stopped&&result?result.grid:grid,offset=active&&!stopped&&!reducedMotion?(age/55+col*.4)%4:0,whole=Math.floor(offset),fraction=offset-whole;
    for(let row=-1;row<5;row++){const r=(row+whole+8)%4,s=cells[r][col];symbol(s,{x:box.x+col*cw-cw*.55,y:box.y+row*ch-ch*.52+fraction*ch,width:cw*2.1,height:ch*2.1},active&&!stopped&&!reducedMotion);}
   }context.restore();
  }
  const spinning=active;
  for(const[name,frame]of Object.entries({spin:spinning?'SpinStop':'Spin',auto:'AutoPlay',bet:'Bet',quick:fast?'QuickPlayTurbo':'QuickPlay',menu:'Menu',sound:state.muted?'SoundOff':'SoundOn'})){
   const b=M40_SCENE.controls[name],chosen=state.hover===name&&!spinning&&['spin','auto','bet'].includes(name)?frame+'Hover':frame;art.draw(context,'Buttons/'+chosen,{x:b.x,y:b.y,width:b.width,height:b.height});
  }
  if(!spinning){text('HOLD',1217,342,13);text('&',1217,360,13);text('SPIN',1217,378,13);}
  for(const[name,b]of [['balance',{x:382,y:655,width:166,height:52}],['bet',{x:794,y:655,width:166,height:52}]]){art.draw(context,'Start/Footer'+(name==='bet'?'Bet':'Balance'),b);text(name.toUpperCase(),b.x+b.width/2,b.y+16,14,'#e7ef00');text(state[name]+' ETB',b.x+b.width/2,b.y+35,15);}
  if(Number(state.win)>0){art.draw(context,'Start/FooterWin',{x:580,y:655,width:180,height:56});text('WIN',670,669,13,'#e7ef00');text(state.win+' ETB',670,690,17);}
  if(decorations.logo)decorations.logo.draw(context,{animation:'animation',timeSeconds:reducedMotion?0:time/1000,loop:true,box:{x:28,y:51,width:400,height:144}});
  if(phase==='IDLE'&&result?.winLines?.length){const seconds=Math.max(0,time-completedAt)/1000,line=result.winLines[Math.floor(seconds/1.5)%result.winLines.length];if(Number.isInteger(line.line)&&line.line>=1&&line.line<=40)art.draw(context,'Box/Line/'+line.line,{x:403,y:190,width:534,height:423});if(decorations.winBox)for(const [row,col]of line.positions)decorations.winBox.draw(context,{animation:'animation',timeSeconds:reducedMotion?.5:seconds%1.5,loop:true,box:{x:box.x+col*cw-12,y:box.y+row*ch-12,width:cw+24,height:ch+24}});}
  if(phase==='SETTLING'&&finished===5){completedAt=time;grid=structuredClone(result.grid);state.wheel=result.wheelMultiplier;state.win=result.finalWin;displayAngle=wheelTarget;phase='IDLE';const id=result.roundId;onPresented(id);}
  if(active||decorations.logo||result?.winLines?.length)queue();
 }
 function setAccount(view){if(closed)return;for(const k of ['balance','bet','win','muted','hover'])if(k in view)state[k]=view[k];paint();}
 function assertReceipt(receipt){if(!validGrid(receipt?.grid)||!Number.isInteger(receipt.wheelMultiplier)||receipt.wheelMultiplier<1||receipt.wheelMultiplier>5)throw Error('M40_VALIDATED_RECEIPT_REQUIRED');}
 function restore(receipt){assertReceipt(receipt);if(phase!=='IDLE')throw Error('M40_PRESENTATION_BUSY');grid=structuredClone(receipt.grid);state.wheel=receipt.wheelMultiplier;state.win=receipt.finalWin;wheelTarget=-M40_WHEEL_ORDER.indexOf(state.wheel)*2*Math.PI/14;displayAngle=wheelTarget;paint();}
 function preview(cells){if(closed||phase!=='IDLE'||result||!validGrid(cells))throw Error('M40_PREVIEW_PHASE');grid=structuredClone(cells);state.win='0.00';paint();}
 function beginSpin(){if(closed||phase!=='IDLE'||!grid)throw Error('M40_PRESENTATION_BUSY');phase='REQUESTING';result=null;fast=false;wheelFrom=displayAngle;started=clock();queue();}
 function present(receipt){if(closed||phase==='SETTLING')throw Error('M40_PRESENTATION_BUSY');assertReceipt(receipt);if(!grid)grid=structuredClone(receipt.grid);phase='SETTLING';result=receipt;reportedStops=0;started=clock();wheelFrom=displayAngle;const target=-M40_WHEEL_ORDER.indexOf(receipt.wheelMultiplier)*2*Math.PI/14;wheelTarget=target+Math.ceil((wheelFrom-target)/(2*Math.PI))*2*Math.PI+(fast?0:4*Math.PI);queue();}
 function accelerate(){if(!['REQUESTING','SETTLING'].includes(phase))return false;fast=true;return true;}
 function cancelRequest(){if(phase!=='REQUESTING')return false;phase='IDLE';displayAngle=wheelTarget;paint();return true;}
 function hit(clientX,clientY){const r=canvas.getBoundingClientRect(),fit=fitM40Viewport(r.width,r.height),x=(clientX-r.left-fit.x)/fit.scale,y=(clientY-r.top-fit.y)/fit.scale;return Object.entries(M40_SCENE.controls).find(([,b])=>x>=b.x&&x<=b.x+b.width&&y>=b.y&&y<=b.y+b.height)?.[0]??null;}
 function pause(){if(closed||pausedAt!==null)return;pausedAt=now();cancelFrame(raf);raf=null;}
 function resume(){if(closed||pausedAt===null)return;pausedTotal+=Math.max(0,now()-pausedAt);pausedAt=null;paint();}
 function close(){if(closed)return;closed=true;cancelFrame(raf);raf=null;grid=null;result=null;}
 return Object.freeze({paint,setAccount,restore,preview,beginSpin,present,accelerate,cancelRequest,hit,pause,resume,close,get phase(){return phase;}});
}
