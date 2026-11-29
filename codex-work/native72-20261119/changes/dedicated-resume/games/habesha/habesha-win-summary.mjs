// Receipt-only presentation. Native artwork and geometry were checked against
// the current official mobile/desktop atlases; no outcome or wallet is computed.
export const HABESHA_WIN_SPRITES=Object.freeze(['Vertical/',''].flatMap(prefix=>[
 prefix+'Start/FooterWin',...Array.from({length:5},(_,i)=>prefix+'Box/Line/'+(i+1)),
 ...Array.from({length:9},(_,i)=>prefix+'Lines/'+i)
]));

export function habeshaWinGeometry(layout){
 const wide=layout.landscape,s=wide?510/811:.75,boardScale=layout.board.width/(wide?811:393);
 return {
  prefix:wide?'':'Vertical/',scale:s,
  banner:wide?{x:875*s,y:840*s,width:457*s,height:114*s}:{x:210*s,y:520*s,width:203*1.1*s,height:52*1.1*s},
  labelSize:(wide?20:12*1.1)*s,valueSize:(wide?35:16*1.1)*s,currencySize:(wide?22:12*1.1)*s,
  labelInset:(wide?27:12*1.1)*s,valueInset:(wide?51:25*1.1)*s,
  rowY:(wide?980:600)*s,rowTextY:(wide?9:4)*s,rowIconY:(wide?-4:-5)*s,
  rowFont:(wide?20:15)*s,iconSize:(wide?50:35)*s,
  iconX:(wide?[59,109,159]:[55,90,125]).map(x=>x*s),formulaX:(wide?210:170)*s,
  line:{x:layout.board.x+(wide?75:30)*boardScale,y:layout.board.y+(wide?115:35)*boardScale,
   width:(wide?680:340)*boardScale,height:(wide?608:340)*boardScale}
 };
}

// Preserve meaningful receipt precision. Never turn a displayed four-decimal
// line award into a different rounded amount or derive the credited total.
export function habeshaWinAmount(value){
 const match=/^(\d+)\.(\d{2,4})$/.exec(String(value));if(!match)throw Error('HABESHA_WIN_AMOUNT');
 const fraction=match[2].replace(/0+$/,'').padEnd(2,'0');return match[1]+'.'+fraction;
}

export function drawHabeshaWinSummary(ctx,{layout,result,activeLine,sprites,currency='ETB',elapsed=0}){
 if(!activeLine||!result||Number(result.finalWin)<=0)return;
 const geometry=habeshaWinGeometry(layout),g=geometry,b=g.banner;
 const banner=sprites.get(g.prefix+'Start/FooterWin'),icon=sprites.get(g.prefix+'Lines/'+activeLine.symbol.slice(7));
 const line=sprites.get(g.prefix+'Box/Line/'+activeLine.line);
 if(!banner||!icon||!line)throw Error('HABESHA_WIN_ART_MISSING');
 ctx.save();
 // The official native line flashes briefly; its source canvas retains trim
 // offsets, so diagonals and the three horizontal paths stay on their rows.
 if(elapsed%1100<200)ctx.drawImage(line,g.line.x,g.line.y,g.line.width,g.line.height);
 ctx.drawImage(banner,b.x,b.y,b.width,b.height);
 ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.textBaseline='top';
 ctx.font=g.labelSize+'px "Habesha Intro Caps"';ctx.fillText('WIN',b.x+b.width/2,b.y+g.labelInset);
 const total=habeshaWinAmount(result.finalWin),unit=' '+currency;
 ctx.font=g.valueSize+'px "Habesha Intro Caps"';const valueWidth=ctx.measureText(total).width;
 ctx.font=g.currencySize+'px "Habesha Intro Caps"';const currencyWidth=ctx.measureText(unit).width;
 const valueLeft=b.x+(b.width-valueWidth-currencyWidth)/2,amountY=b.y+g.valueInset;
 ctx.textAlign='left';ctx.font=g.valueSize+'px "Habesha Intro Caps"';ctx.fillText(total,valueLeft,amountY);
 ctx.font=g.currencySize+'px "Habesha Intro Caps"';ctx.fillText(unit,valueLeft+valueWidth,amountY+g.valueSize-g.currencySize);
 const formula=habeshaWinAmount(activeLine.baseWin)+' X '+result.wheelMultiplier+' = '+habeshaWinAmount(activeLine.win)+' '+currency;
 ctx.font=g.rowFont+'px "Habesha Intro Caps"';ctx.fillStyle='#fbf65c';
 const rowWidth=g.formulaX+ctx.measureText(formula).width,rowCenter=layout.landscape?layout.width/2:b.x+b.width/2,rowX=rowCenter-rowWidth/2;
 ctx.fillText('LINE '+activeLine.line,rowX,g.rowY+g.rowTextY);
 for(const x of g.iconX)ctx.drawImage(icon,rowX+x,g.rowY+g.rowIconY,g.iconSize,g.iconSize);
 ctx.fillText(formula,rowX+g.formulaX,g.rowY+g.rowTextY);
 ctx.restore();
}
