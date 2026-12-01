// Native first-page BET popup. Only the authenticated model supplies stakes.
// Paging changes a UI selection, never an account, entitlement or wager.
export function createM40BetPopup({root,art,betLevels,onSelect,document=root.ownerDocument}){
 if(!Array.isArray(betLevels)||!betLevels.length||typeof onSelect!=='function')throw Error('M40_BET_MODEL_REQUIRED');
 const backdrop=document.createElement('div'),panel=document.createElement('div'),canvas=document.createElement('canvas'),events=new AbortController();
 Object.assign(backdrop.style,{position:'absolute',inset:'0',display:'none',background:'rgba(0,10,29,.78)',zIndex:'20'});
 Object.assign(panel.style,{position:'absolute',width:'613px',height:'634px',transformOrigin:'top left'});canvas.width=613;canvas.height=634;panel.append(canvas);backdrop.append(panel);root.append(backdrop);
 const context=canvas.getContext('2d');let page=0,selected=betLevels[0],closed=false;const buttons=[];
 for(let i=0;i<5;i++){const b=document.createElement('button');b.type='button';Object.assign(b.style,{position:'absolute',left:'0',top:i*122+'px',width:'613px',height:'122px',background:'transparent',color:'transparent',border:'0',cursor:'pointer'});b.addEventListener('click',()=>{const value=betLevels[page*5+i];if(!value||!onSelect(value))return;selected=value;hide();},{signal:events.signal});panel.append(b);buttons.push(b);}
 const arrows=[];for(const[direction,top]of [[-1,0],[1,488]]){const button=document.createElement('button');button.type='button';button.setAttribute('aria-label',direction<0?'Previous bets':'More bets');Object.assign(button.style,{position:'absolute',left:'500px',top:top+'px',width:'100px',height:'122px',background:'transparent',color:'transparent',border:'0',cursor:'pointer'});button.addEventListener('click',()=>{const next=page+direction;if(next<0||next*5>=betLevels.length)return;page=next;paint();},{signal:events.signal});panel.append(button);arrows.push(button);}
 function paint(){context.clearRect(0,0,613,634);art.draw(context,'Bets/Popup',{x:0,y:0,width:613,height:634});for(let i=0;i<5;i++){const value=betLevels[page*5+i];buttons[i].hidden=!value;if(!value)continue;buttons[i].textContent='Bet '+value+' ETB';buttons[i].setAttribute('aria-pressed',String(value===selected));art.draw(context,value===selected?'Bets/ButtonActive':'Bets/Button',{x:0,y:i*122,width:613,height:122});context.textAlign='center';context.textBaseline='middle';context.font='bold 54px "M40 Native",Arial';context.fillStyle='#fff';context.fillText(value+' ETB',306,61+i*122);}arrows[0].disabled=page===0;arrows[1].disabled=(page+1)*5>=betLevels.length;art.draw(context,'Bets/Up',{x:526,y:50,width:29,height:21});art.draw(context,'Bets/Down',{x:526,y:548,width:29,height:20});}
 function resize(){const width=root.clientWidth,height=root.clientHeight,scale=Math.min(width/1363,height/740);panel.style.left=((width-1363*scale)/2+982*scale)+'px';panel.style.top=((height-740*scale)/2+111*scale)+'px';panel.style.transform='scale('+385/613*scale+')';}
 function show(value){if(closed)return false;selected=value;page=Math.max(0,Math.floor(betLevels.indexOf(value)/5));paint();resize();backdrop.style.display='block';buttons[Math.max(0,betLevels.indexOf(value)%5)].focus();return true;}
 function hide(){backdrop.style.display='none';}
 backdrop.addEventListener('click',event=>{if(event.target===backdrop)hide();},{signal:events.signal});
 backdrop.addEventListener('keydown',event=>{if(event.key==='Escape'){hide();return;}if(event.key==='PageDown'&&(page+1)*5<betLevels.length){page++;paint();}if(event.key==='PageUp'&&page>0){page--;paint();}},{signal:events.signal});
 function close(){if(closed)return;closed=true;events.abort();backdrop.remove();}
 return Object.freeze({show,hide,resize,close});
}
