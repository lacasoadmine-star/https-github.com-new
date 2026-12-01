import {M40_OFFICIAL_MENU_HTML,M40_OFFICIAL_MENU_CSS} from './official-shell-static.mjs';
import {installM40OfficialBranding,m40ShellUrl} from './official-shell.mjs';
import {M40_SYMBOLS} from './public-quote.mjs';
if(globalThis.document)installM40OfficialBranding(globalThis.document);
const cents=value=>{if(typeof value!=='string'||!/^\d+\.\d{2}$/.test(value))throw Error('M40_HELP_BET');return BigInt(value.replace('.',''));};
const money=value=>`${value/100n}.${String(value%100n).padStart(2,'0')}`;
// Original launcher artwork and markup; no provider SDK, history or transport.
export function mountM40NativeMenu({model,slot,exit,readHistory=null,document=globalThis.document}){
 installM40OfficialBranding(document);
 const old=document.querySelector('.menu'),oldHelp=document.querySelector('#m40-help');if(old)old.style.display='none';if(oldHelp)oldHelp.hidden=true;
 const host=document.createElement('div');host.id='m40-official-menu';host.hidden=true;Object.assign(host.style,{position:'fixed',inset:'0',zIndex:'2200'});
 const root=host.attachShadow({mode:'open'}),style=document.createElement('style');
 style.textContent=M40_OFFICIAL_MENU_CSS.replaceAll('/native-ui/m40/',m40ShellUrl(''))+`\n:host{font-family:IntroRegular,Arial,sans-serif;color:#fff}#body{width:100%;height:100%;margin:0}#menu-popup-parent{display:block}.menu-popup-page-div{display:none}.menu-popup-page-div.active{display:block}.menu-popup-exit-game{cursor:pointer}.close-help{display:none}.menu-rules-popup-content{overflow:hidden}#help{display:block!important}.menu-rules-popup-content .container{height:auto;min-height:100%}.help-slider{height:auto!important}.menu-setting-history{display:none!important}`;
 // Empty native inline anchors paint their padded background but expose
 // zero-width content quads in Chromium. Preserve their artwork and original
 // vertical position while giving the existing controls real input boxes.
 style.textContent+=`.help-bet .carousel-control{display:inline-block;height:1em;box-sizing:content-box;vertical-align:top}.help-bet .right,.help-bet .left{top:3px}@media(max-width:1000px),(hover:none){.help-bet .right{top:4px}.help-bet .left{top:3px}}.checkbox-for-sound input,.checkbox-for-music input,.checkbox-for-full-screen input{display:block;position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;z-index:2;cursor:pointer}`;
 const body=document.createElement('div');body.id='body';body.className='has-history-tab';body.dataset.game='MultiHot40';body.dataset.category='Slots';body.dataset.mobile=/Android|iPhone|iPad|Mobile/i.test(globalThis.navigator?.userAgent??'')?'true':'false';body.dataset.lang='en';body.innerHTML=M40_OFFICIAL_MENU_HTML;root.append(style,body);
 for(const element of root.querySelectorAll('[onclick],[onchange]')){element.removeAttribute('onclick');element.removeAttribute('onchange');}
 for(const element of root.querySelectorAll('script,iframe'))element.remove();for(const text of root.querySelectorAll('.spinId-number'))text.textContent='';
 const help=root.querySelector('#help');help.classList.toggle('loader-help-mobile',body.dataset.mobile==='true');
 for(const tbody of root.querySelectorAll('.menu-popup-page-history-table tbody,.top-wins-tbody,.current-wins-tbody'))tbody.replaceChildren();
 document.body.append(host);
 const levels=model.betLevels.filter(value=>cents(value)>0n&&cents(value)%40n===0n);if(!levels.length)throw Error('M40_HELP_LEVELS');let preview=0,historyRows=[],historyGeneration=0;
 function renderHelp(){
  const bet=cents(levels[preview]),per=bet/40n;
  for(const element of help.querySelectorAll('#addelement,#addelement1,#addelement2,.totalBet'))element.textContent=money(bet);
  for(const element of root.querySelectorAll('.currencyValue,.currency,.headerCurrency'))element.textContent='ETB';
  for(let index=0;index<8;index++){
   const pay=model.paytable[M40_SYMBOLS[index]];
   for(const box of help.querySelectorAll('.help-box-'+index)){
    box.replaceChildren();const counts=document.createElement('div'),amounts=document.createElement('div');counts.className='info-number-left';amounts.className='info-number-right';
    for(const count of [5,4,3]){if(!Number.isSafeInteger(pay[count])||pay[count]<=0)continue;const left=document.createElement('p'),right=document.createElement('p');left.textContent=String(count)+' -';right.textContent=money(per*BigInt(pay[count]));counts.append(left);amounts.append(right);}box.append(counts,amounts);
   }
  }
  help.querySelector('.right')?.setAttribute('aria-disabled',String(preview===levels.length-1));help.querySelector('.left')?.setAttribute('aria-disabled',String(preview===0));
 }
 function syncSettings(){root.querySelector('.input-for-sound').checked=!!slot.canvas.sound;root.querySelector('.input-for-background-music').checked=!!slot.canvas.soundBackground;root.querySelector('.input-for-full-screen').checked=!!document.fullscreenElement;}
 function drawHistory(biggest=false){
  const target=root.querySelector(biggest?'.top-wins-list-content':'.history-list-content');target.replaceChildren();
  const rows=biggest?[...historyRows].sort((a,b)=>Number(cents(b.result.finalWin)-cents(a.result.finalWin))):historyRows;
  for(const {result,date}of rows){
   const row=document.createElement('div');row.className='row';const name=document.createElement('div');name.className='col col-name';name.textContent='Multi Hot 40';
   if(date){const time=new Date(date);if(Number.isFinite(time.getTime())){for(const [kind,value]of [['date',time.toLocaleDateString()],['time',time.toLocaleTimeString()]]){const span=document.createElement('span');span.className=kind;span.textContent=value;name.append(span);}}}
   row.append(name);for(const [kind,value]of [['bet',result.bet],['win',result.finalWin]]){const col=document.createElement('div');col.className='col col-'+kind;const amount=document.createElement('div');amount.textContent=money(cents(value));const code=document.createElement('span');code.textContent='ETB';amount.append(code);col.append(amount);row.append(col);}target.append(row);
  }
 }
 async function loadHistory(){
  const generation=++historyGeneration;historyRows=[];drawHistory();drawHistory(true);if(typeof readHistory!=='function')return;
  try{const supplied=await readHistory(),items=Array.isArray(supplied)?supplied:supplied?.items;if(!Array.isArray(items)||generation!==historyGeneration)return;
   historyRows=items.map(row=>({result:row.result_json??row.result??row,date:row.created_at??row.createdAt??null})).filter(row=>row.result?.gameId===model.id&&typeof row.result.roundId==='string'&&typeof row.result.bet==='string'&&typeof row.result.finalWin==='string');
   for(const row of historyRows){cents(row.result.bet);cents(row.result.finalWin);}drawHistory();drawHistory(true);
  }catch{historyRows=[];drawHistory();drawHistory(true);}
 }
 for(const heading of root.querySelectorAll('.history-list-header')){heading.replaceChildren();for(const text of ['Game','Bet','Win']){const label=document.createElement('span');label.textContent=text;heading.append(label);}}
 for(const tab of root.querySelectorAll('.history-content .tab'))tab.addEventListener('click',()=>{root.querySelector('.history-content').dataset.activeTab=tab.dataset.tab;for(const sibling of root.querySelectorAll('.history-content .tab'))sibling.classList.toggle('active',sibling===tab);});
 function page(name){
  if(!['rules','setting','history'].includes(name))return;
  for(const panel of root.querySelectorAll('.menu-popup-page-div'))panel.classList.toggle('active',panel.classList.contains('menu-popup-page-'+name));
  for(const link of root.querySelectorAll('.footer-navigation [data-page]'))link.classList.toggle('active',link.dataset.page===name);
  if(name==='rules')renderHelp();if(name==='setting')syncSettings();if(name==='history')void loadHistory();
 }
 const close=()=>{historyGeneration++;host.hidden=true;};
 const open=()=>{if(slot.autoPlay.spin.started||slot.box.spinning||slot.freeSpin?.view)return false;const current=(Math.round(slot.info.totalBet*100)/100).toFixed(2),index=levels.indexOf(current);preview=index<0?0:index;for(const text of root.querySelectorAll('.spinId-number'))text.textContent=slot.info.common.dealNumber?'#'+slot.info.common.dealNumber:'';page('rules');host.hidden=false;return true;};
 slot.buttons.menuDown=open;
 for(const button of root.querySelectorAll('.menu-popup-close,.close-help'))button.addEventListener('click',close);
 for(const button of root.querySelectorAll('.menu-popup-exit-game'))button.addEventListener('click',()=>{close();exit();});
 for(const link of root.querySelectorAll('.footer-navigation [data-page]'))link.addEventListener('click',()=>page(link.dataset.page));
 help.querySelector('.right')?.addEventListener('click',()=>{preview=Math.min(levels.length-1,preview+1);renderHelp();});help.querySelector('.left')?.addEventListener('click',()=>{preview=Math.max(0,preview-1);renderHelp();});
 root.querySelector('.input-for-sound').addEventListener('change',event=>{if(!!slot.canvas.sound!==event.target.checked)document.querySelector('.game-sound-bt').click();syncSettings();});
 root.querySelector('.input-for-background-music').addEventListener('change',event=>{if(!!slot.canvas.soundBackground!==event.target.checked)document.querySelector('.game-music-bt').click();syncSettings();});
 root.querySelector('.input-for-full-screen').addEventListener('change',async event=>{try{if(event.target.checked)await document.documentElement.requestFullscreen?.();else await document.exitFullscreen?.();}catch{}syncSettings();});
 const escape=event=>{if(event.key==='Escape')close();};document.addEventListener('keydown',escape);
 return Object.freeze({close,open,show:page,destroy(){document.removeEventListener('keydown',escape);host.remove();}});
}
