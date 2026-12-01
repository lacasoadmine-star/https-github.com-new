// The provider's menu button normally asks its launcher to open this panel.
// Superwin owns the launcher here; no cross-frame message can place a wager.
export function mountM40NativeMenu({model,slot,exit,document=globalThis.document}){
 const panel=document.querySelector('.menu'),help=document.querySelector('#m40-help');
 const close=()=>panel.style.display='none';
 slot.buttons.menuDown=()=>{if(!slot.autoPlay.spin.started&&!slot.box.spinning){document.querySelector('#game-id').textContent=slot.info.common.dealNumber??'';panel.style.display='block';}};
 panel.querySelector('.menu-background').addEventListener('click',close);
 panel.querySelector('.menu-help').addEventListener('click',()=>{close();help.replaceChildren();
  const back=document.createElement('button');back.type='button';back.textContent='Close';back.addEventListener('click',()=>help.hidden=true);help.append(back);
  const title=document.createElement('h1');title.textContent='Multi Hot 40';help.append(title);
  const intro=document.createElement('p');intro.textContent='5 reels · 4 rows · 40 fixed lines. Line wins start at the leftmost reel. A line wins with 3, 4 or 5 matching symbols. The wheel multiplies all line wins by 1–5.';help.append(intro);
  const table=document.createElement('table'),head=document.createElement('tr');
  for(const label of ['Symbol','3','4','5']){const cell=document.createElement('th');cell.textContent=label;head.append(cell);}table.append(head);
  for(const symbol of model.symbols){const row=document.createElement('tr');for(const value of [symbol.toUpperCase(),3,4,5].map((n,i)=>i?String(model.paytable[symbol][n]):n)){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}table.append(row);}help.append(table);
  for(const text of ['Line win = total bet ÷ 40 × the table coefficient × wheel multiplier. Maximum win: 2,500 × total bet.','RED / BLACK: gamble an eligible win up to 5 times. A correct colour doubles the amount; an incorrect colour loses it. Maximum gamble stake: 500.00 ETB. It expires after 10 minutes or another round. TAKE keeps the amount already credited to your wallet.','Theoretical return under Superwin rules: 96.7428%. The provider’s private random generator is not used.']){const p=document.createElement('p');p.textContent=text;help.append(p);}
  help.hidden=false;back.focus();
 });
 panel.querySelector('.menu-exit').addEventListener('click',()=>{close();exit();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){close();help.hidden=true;}});
 return Object.freeze({close});
}
