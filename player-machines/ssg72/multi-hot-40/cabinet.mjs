import {installNativePresentationLifecycle} from '../lifecycle.mjs';
import {WalletAdapter} from '../../public/wallet.mjs';
import {loadM40NativeArt} from './native-art.mjs';
import {createM40Sound} from './audio.mjs';
import {createM40Renderer} from './renderer.mjs';
import {createM40NativeRoundController} from './round-controls.mjs';
import {verifyM40Model,verifyM40Receipt} from './receipt.mjs';
import {createM40Startup} from './startup.mjs';
import {createM40BetPopup} from './bets.mjs';
import {bindM40Inputs} from './inputs.mjs';
// Default idle cells observed visually on the ordinary official M40 demo.
// These are a preview, not an outcome, history record, RNG strip or receipt.
export const M40_IDLE=Object.freeze([
 ['watermelon','grapes','plum','cherry','cherry'],
 ['grapes','cherry','orange','bell','bell'],
 ['watermelon','cherry','lemon','grapes','cherry'],
 ['watermelon','cherry','lemon','grapes','cherry'],
].map(Object.freeze));
export async function createM40Cabinet({root,model,retainedModels=[],readPin,onSettings,onAuto,onQuick,stopAuto=()=>{},onState=()=>{},onError=()=>{},api=new WalletAdapter(),signal}){
 verifyM40Model(model);if([onSettings,onAuto,onQuick].some(f=>typeof f!=='function'))throw Error('M40_PER_TITLE_CONTROL_CONTRACT_REQUIRED');
 const document=root.ownerDocument,canvas=document.createElement('canvas');canvas.setAttribute('role','img');Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',touchAction:'none'});root.style.position='relative';root.style.overflow='hidden';root.append(canvas);
 let art,audio,renderer,rounds,bets,inputs,startup,observer,lifecycle,disposed=false;
 const fault=error=>onError(error);
 async function close(){if(disposed)return;disposed=true;observer?.disconnect();lifecycle?.close();inputs?.close();bets?.close();startup?.close();rounds?.close();if(!rounds){api.close();renderer?.close();}if(audio)await audio.close();art?.close();canvas.remove();}
 signal?.addEventListener('abort',()=>{void close();},{once:true});
 startup=createM40Startup({root,audio:{choose:enabled=>audio.choose(enabled)},document});
 try{
  art=await loadM40NativeArt({readPin});if(disposed){art.close();throw Error('M40_CABINET_CLOSED');}audio=createM40Sound({readVerified:art.readVerified});
  const[logo,winBox]=await Promise.all([art.nativeSpine('Logo'),art.nativeSpine('WinBox'),art.loadFonts(document)]);
  renderer=createM40Renderer({canvas,art,decorations:{logo,winBox},
   onReelStop:index=>void audio.play('stop'+index).catch(fault),
   onPresented:roundId=>{if(rounds?.presented(roundId)){void audio.play('wheel').catch(fault);const result=rounds.snapshot().lastRound;if(result&&Number(result.finalWin)>0)void audio.play('win').catch(fault);}}
  });renderer.preview(M40_IDLE);lifecycle=installNativePresentationLifecycle({document,window:document.defaultView,audio,renderer,stopAuto,stopHold:()=>inputs?.stopHold()});
  rounds=createM40NativeRoundController({model,retainedModels,view:renderer,onState,onError,api});
  bets=createM40BetPopup({root,art,betLevels:model.betLevels,onSelect:rounds.selectBet});
  await startup.begin((async()=>{
   await rounds.connect();
   const history=await api.history();
   const result=history.items?.map(item=>typeof item.result_json==='string'?JSON.parse(item.result_json):item.result_json).find(value=>value?.gameId===model.id);
   if(result){const pin=[model,...retainedModels].find(m=>m.mathSha256===result.mathSha256&&m.mathVersion===result.mathVersion&&m.engineVersion===result.engineVersion);if(!pin)throw Error('M40_HISTORY_MODEL_UNAVAILABLE');verifyM40Receipt(result,pin,result.bet);renderer.restore(result);}
  })());
  if(disposed)return null;renderer.setAccount({muted:audio.muted});
  inputs=bindM40Inputs({root,canvas,rounds,renderer,bets,audio,onSettings,onAuto,onQuick});
  observer=new ResizeObserver(()=>{renderer.paint();bets.resize();});observer.observe(root);canvas.focus();
  return Object.freeze({close,rounds,renderer,audio,bets});
 }catch(error){await close();throw error;}
}
