// Native coordinates: official MultiHot40 mobile configuration and renderer
// bounds, observed2026-12-01 at560×1174 logical pixels. Responsive anchors
// are the provider's0.5(center) and1(bottom) values, not screenshot scaling.
export const M40_PORTRAIT=Object.freeze({width:560,minHeight:1006,maxHeight:1314,referenceHeight:1174});
const controls=Object.freeze({
 spin:{x:185,y:730,width:187,height:187},auto:{x:90,y:780,width:95,height:95},
 bet:{x:373,y:780,width:95,height:96},quick:{x:345,y:716,width:58,height:68},
 menu:{x:20,y:940,width:33.6,height:23.1},sound:{x:508,y:942,width:35,height:28}
});
export function portraitM40Layout(width,height){
 if(!(width>0&&height>0))throw Error('M40_VIEWPORT');
 const scale=Math.min(width/560,height/1006),logicalHeight=Math.min(1314,height/scale),extra=logicalHeight-1006;
 return {scale,x:(width-560*scale)/2,y:0,width:560*scale,height:logicalHeight*scale,logicalWidth:560,logicalHeight,
  controls:Object.fromEntries(Object.entries(controls).map(([key,rect])=>[key,{...rect,y:rect.y+extra}])),
  box:{x:-6,y:100+extra/2,width:706*.81,height:731*.81},
  symbols:{x:-59.15,y:179.0868+extra/2,width:246.1,height:246.1,dx:109.14,dy:107},
  mask:{x:-53.8,y:244.1+extra/2,width:620.6,height:428},
  multiplier:{x:281,y:510+extra/2,scale:.525},
  footer:{balance:{x:75,y:923+extra,width:199,height:62},bet:{x:285,y:923+extra,width:199,height:62}},
  // The native vertical logo is a Spine timeline, not another title label.
  logo:{x:10,y:42+extra/2,width:540,height:140}
 };
}
export const M40_WHEEL_STOP_FRACTIONS=Object.freeze([null,3/14,5/14,2/14,4/14,1/14]);
export function m40WheelStop(value,from=0){
 if(!Number.isInteger(value)||value<1||value>5||!Number.isFinite(from))throw Error('M40_WHEEL_VALUE');
 const turn=2*Math.PI;return(Math.trunc(from/turn)+1+M40_WHEEL_STOP_FRACTIONS[value])*turn;
}
export const M40_MOBILE_WHEEL_MASK=Object.freeze([207,237,349,114,514,45,567,232,732,226,788,36,950,101,1112,232]);
export const M40_MOBILE_LIGHT_MASK=Object.freeze([545,45,657,20,760,45,716,222,590,222]);
