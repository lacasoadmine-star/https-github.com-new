// Exact changes to the existing bot and image service. Retain webhook,
// permissions, opt-outs, contact policy and the existing hourly time slot.
function patch(source,before,after){
 if(!before||source.split(before).length!==2)throw Error('Unexpected source at '+before?.slice(0,60));
 return source.replace(before,()=>after);
}
function until(source,from,to){
 const a=source.indexOf(from),b=source.indexOf(to,a+1);
 if(a<0||b<a)throw Error('Missing block '+from);
 return source.slice(a,b);
}
export function formatETB(value){
 if(!Number.isSafeInteger(value)||value<1)throw Error('Invalid payout');
 const s=String(value).padStart(3,'0'),cents=s.slice(-2);
 return s.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,',')+(cents==='00'?'':'.'+cents)+' ETB';
}
export function validHighlight(p,now){
 const end=Math.floor((now-1800000)/3600000)*3600000+1800000;
 return !!p&&Number.isSafeInteger(p.time)&&p.time>end-3600000&&p.time<=end&&Number.isSafeInteger(p.minor)&&p.minor>0&&typeof p.title==='string'&&p.title.length>0&&p.title.length<=85&&!/[\x00-\x1f\x7f<>@#:/\u202a-\u202e\u2066-\u2069]|\b(?:ai|automatic|automatically)\b|\w\.\w/i.test(p.title);
}
export function winnerCaption(encoded,when){
 let hit;
 try{hit=JSON.parse(decodeURIComponent(encoded))}catch{}
 const link='https://superwinn.net/',foot='\n\n'+link+'  ·  21+  ·  Play responsibly.';
 if(!validHighlight(hit,when))return '🏆 SUPERWIN  ·  TOP WINNERS\nSee the latest recorded payouts in Games. Switch between Daily and Monthly to explore results.'+foot;
 const stamp=new Date(hit.time+10800000).toISOString();
 const day=stamp.slice(0,10).split('-').reverse().join('.');
 const headline=['🏆 SUPERWIN  ·  WINNER SPOTLIGHT','✨ SUPERWIN  ·  ON THE BOARD','🎉 SUPERWIN  ·  GAME HIGHLIGHT'][Math.floor(when/3600000)%3];
 return headline+'\n\n'+formatETB(hit.minor)+'  •  '+hit.title+'\n'+day+'  ·  '+stamp.slice(11,19)+' GMT+3\n\nRecorded payout including returned stake. Future results vary.'+foot;
}
// A bounded, locally rendered indexed PNG. No numbers supplied by an image
// model, no player details in art prompts, no third-party image requests.
export async function payoutPanel(value){
 const text=formatETB(value);
 const glyphs={
  '0':[14,27,27,27,27,27,14],'1':[4,12,28,12,12,12,30],'2':[30,3,3,14,24,24,31],
  '3':[30,3,3,14,3,3,30],'4':[6,14,30,22,31,6,6],'5':[31,24,24,30,3,3,30],
  '6':[15,24,24,30,27,27,14],'7':[31,3,6,6,12,12,12],'8':[14,27,27,14,27,27,14],
  '9':[14,27,27,15,3,3,30],',':[0,0,0,0,0,6,4],'.':[0,0,0,0,0,6,6],
  E:[31,24,24,30,24,24,31],T:[31,31,6,6,6,6,6],B:[30,27,27,30,27,27,30],
  P:[30,27,27,30,24,24,24],A:[14,27,27,31,27,27,27],Y:[27,27,27,14,4,4,4],
  O:[14,27,27,27,27,27,14],U:[27,27,27,27,27,27,14]
 };
 const w=1024,h=220,row=w+1,pixels=new Uint8Array(row*h);
 function rect(x,y,width,height,c){
  for(let r=y;r<y+height;r++)pixels.fill(c,1+r*row+x,1+r*row+x+width);
 }
 rect(0,0,w,4,1);rect(0,4,w,3,2);rect(0,h-4,w,4,1);
 rect(55,44,340,2,2);rect(w-395,44,340,2,2);
 function letters(str,scale,y,index){
  const advance=ch=>(',. '.includes(ch)?3:6)*scale;
  let x=Math.floor((w+scale-[...str].reduce((n,c)=>n+advance(c),0))/2);
  for(const ch of str){
   if(ch!==' ')for(let j=0;j<7;j++)for(let i=0;i<5;i++){
    if(glyphs[ch][j]&(16>>i))rect(x+(i-(',.'.includes(ch)?2:0))*scale,y+j*scale,scale,scale,index);
   }
   x+=advance(ch);
  }
 }
 letters('PAYOUT',5,28,3);
 const scale=Math.min(15,Math.floor(944/(text.length*6)));
 letters(text,scale,Math.floor(135-scale*3.5),1);
 const u32=n=>Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
 function block(tag,buf){
  const bytes=new Uint8Array(4+buf.byteLength);bytes.set(new TextEncoder().encode(tag));bytes.set(buf,4);
  let crc=-1;
  for(const byte of bytes){crc^=byte;for(let j=0;j<8;j++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
  return [u32(buf.length),bytes,u32(~crc)];
 }
 const packed=await new Response(new Response(pixels).body.pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
 return new Blob([Uint8Array.of(137,80,78,71,13,10,26,10),
  ...block('IHDR',Uint8Array.of(...u32(w),...u32(h),8,3,0,0,0)),
  ...block('PLTE',Uint8Array.of(6,17,33,255,215,112,114,86,47,248,251,255)),
  ...block('IDAT',new Uint8Array(packed)),...block('IEND',new Uint8Array())],{type:'image/png'});
}
const draw=String.raw`
 let highlight,overlay=false;
 try{
  const data=await env.STUDIO_REPORTS.hourlyHighlight();
  if(validHighlight(data,Date.now())){
   highlight={title:data.title,minor:data.minor,time:data.time};
   const panel=await payoutPanel(data.minor);
   const image=await env.PROMO_IMAGES.input(new Response(bytes).body)
    .transform({width:1280,height:1920,fit:'cover'})
    .draw(env.PROMO_IMAGES.input(panel.stream()),{left:128,bottom:100})
    .output({format:'image/jpeg',quality:94});
   const rendered=await image.response().arrayBuffer();
   if(jpegSize(rendered)==='1280x1920'&&rendered.byteLength>=8192&&rendered.byteLength<9000000){
    bytes=rendered;overlay=true;
   }
  }
 }catch{console.warn('poster_highlight_unavailable')}
 if(Math.floor(Date.now()/period)!==n||await kv.get(lock))return new Response(null,{status:204});
 const display=overlay?'payout-card':highlight?'payout-caption':'board';
 await kv.put(lock,'reserved',{expirationTtl:172800,metadata:{state,art:kind,size:jpegSize(bytes),display}});
 if(overlay)try{await kv.put(key,bytes,{expirationTtl:14400,metadata:{state,art:kind,size:jpegSize(bytes),display}})}catch{console.warn('poster_master_unavailable')}
 return new Response(bytes,{headers:{'content-type':'image/jpeg','x-art':kind,'cache-control':'private, no-store',
  ...(highlight?{'x-highlight':encodeURIComponent(JSON.stringify(highlight))}:{})}});
`;
export function assistantHour(src){
 const out={...src},dir='enhancements-20261214/';
 let edition=src[dir+'editions.mjs'];
 edition=patch(edition,'+headline+',"+['TOP WINNERS','WINNERS','GAME HIGHLIGHTS','WINNER BOARD'][n%4]+");
 edition=patch(edition,'Rich contrast, crisp depth, centered safe margins.', 'Gold trophy and confetti, elegant laurel framing, rich contrast, crisp depth. Keep all lettering in the top half. Keep the bottom fifth dark for a score plaque.');
 edition=patch(edition,until(edition," await kv.put(lock,'reserved'",'\n}'),draw);
 out[dir+'editions.mjs']=edition+'\n'+[validHighlight,formatETB,payoutPanel].map(f=>f.toString()).join('\n');
 let media=src[dir+'promotion-image.mjs'];
 media=patch(media,'![video,photo].every','!(video===undefined?[photo]:[video,photo]).every');
 media=patch(media,"metadata:{state:'video+photo',art}","metadata:{state:video?'video+photo':'photo',art}");
 out[dir+'promotion-image.mjs']=media;
 return out;
}
const justPhoto=String.raw`   const text=brandCaption(caption);
   body.set('caption',text.caption);
   body.set('caption_entities',JSON.stringify(text.caption_entities));
`;
const pictureReceipt=String.raw`    const post=receipt.result;
    if(!sent.ok||receipt.ok!==true||!Number.isSafeInteger(post?.message_id)||post.message_id<=0||post.chat?.id!==id||!post.photo?.at(-1)?.file_id)throw Error('CHANNEL_DELIVERY_UNCONFIRMED');
    album={edition:n,photo:post.photo.at(-1).file_id,message_id:post.message_id,caption,art:response.headers.get('x-art')};
`;
const mirrorOne=String.raw`  if(item.video===undefined){
   const post=await telegram(env,'sendPhoto',{chat_id,photo:item.photo,...brandCaption(item.caption+'\n'+tail),disable_notification:true});
   if(!Number.isSafeInteger(post?.message_id)||String(post.chat?.id)!==chat_id||!post.photo?.length)throw Error('MIRROR_UNCONFIRMED');
   return post.message_id;
  }
`;
export function telegramHour(src){
 const out={...src},key='enhancements-20261214/telegram-promotions.mjs';
 let bot=src[key];
 bot=patch(bot,"import {captionFor} from './copy.mjs';",[formatETB,validHighlight,winnerCaption].map(f=>f.toString()).join('\n'));
 bot=patch(bot,"  const result=await telegram(env,'sendMediaGroup'",mirrorOne+"  const result=await telegram(env,'sendMediaGroup'");
 bot=patch(bot,until(bot,'  const reel=await bridge','  const response=await bridge'),'');
 bot=patch(bot,"  const caption=captionFor(n);","  const caption=winnerCaption(response.headers.get('x-highlight'),when);");
 bot=patch(bot,until(bot,"   body.set('clip'","   let failure='network'"),justPhoto);
 bot=patch(bot,"+'/sendMediaGroup'","+'/sendPhoto'");
 bot=patch(bot,until(bot,'    const pair=receipt.result;', '   }catch(e){await status'),pictureReceipt);
 bot=patch(bot,'latest channel album','latest channel post');
 bot=patch(bot,'see the album','see the post');
 bot=patch(bot,'to receive it automatically','for hourly posts');
 bot=patch(bot,' async function channel(env,when,checkOnly=false){',` const delivering=new WeakMap();
 async function channel(env,when,checkOnly=false){
  if(checkOnly)return deliver(env,when,true);
  const slot=Math.floor(when/3600000);
  if(delivering.get(env)>=slot)return [];
  delivering.set(env,slot);
  return deliver(env,when,false);
 }
 async function deliver(env,when,checkOnly){`);
 out[key]=bot;
 return out;
}
