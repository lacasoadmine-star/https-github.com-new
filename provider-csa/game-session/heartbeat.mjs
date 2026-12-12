// Schedule read-only play-session checks. Wallet/session authority stays on
// the server; visibility changes never end or recreate a provider session.
export function createGameHeartbeat({check,isVisible,now=Date.now,random=Math.random,setTimer=setTimeout,clearTimer=clearTimeout,interval=25000,jitter=5000,minGap=3000}){
 let timer=null,busy=false,stopped=false,started=false,lastStarted=null;
 function pause(){if(timer!==null)clearTimer(timer);timer=null;}
 function schedule(delay){
  pause();if(stopped||!started||!isVisible())return;
  timer=setTimer(()=>{timer=null;void run(false);},delay);
 }
 async function run(force){
  if(stopped||!started||busy||!isVisible())return;
  const gap=lastStarted===null?0:Math.max(0,minGap-(now()-lastStarted));
  if(gap){schedule(gap);return;}
  busy=true;lastStarted=now();
  try{await check(force);}catch{/* The check owns its visible recovery state. */}
  finally{
   busy=false;
   if(!stopped&&isVisible())schedule(interval+Math.floor(Math.max(0,Math.min(1,random()))*jitter));
  }
 }
 function wake(){
  if(stopped||!started)return;
  if(!isVisible()){pause();return;}
  if(busy)return;
  // Browser focus/online/pageshow can arrive in one burst. A fresh check
  // already in progress or just completed must not become four requests.
  if(timer!==null&&lastStarted!==null&&now()-lastStarted<minGap)return;
  pause();void run(true);
 }
 return{
  start({verified=false}={}){
   if(stopped||started)return;
   started=true;
   if(verified){
    // This document has just been authorised by the existing server heartbeat.
    // Use the same minimum gap as a recently completed client check.
    lastStarted=now();
    schedule(minGap);
   }else void run(false);
  },
  wake,pause,
  stop(){stopped=true;pause();}
 };
}
