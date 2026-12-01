import {M40_ASSETS,M40_FRAMES} from './assets.mjs';
const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
export function nativeFrameTransform(meta,{x=0,y=0,width=meta.sourceSize.w,height=meta.sourceSize.h}={}){
 const f=meta.frame,t=meta.spriteSourceSize,s=meta.sourceSize;
 if(![x,y,width,height,f.x,f.y,f.w,f.h,t.x,t.y,s.w,s.h].every(Number.isFinite)||width<=0||height<=0||s.w<=0||s.h<=0)throw Error('M40_BAD_FRAME_GEOMETRY');
 return {origin:{x,y},scale:{x:width/s.w,y:height/s.h},trim:{x:t.x,y:t.y},source:{x:f.x,y:f.y,width:meta.rotated?f.h:f.w,height:meta.rotated?f.w:f.h},rotated:!!meta.rotated,rotationTranslationY:meta.rotated?f.h:0};
}
export async function loadM40NativeArt({readPin=async pin=>{const response=await fetch(new URL(pin.localFile,import.meta.url));if(!response.ok)throw Error('M40_ASSET_UNAVAILABLE');return new Uint8Array(await response.arrayBuffer());},createImage=async blob=>createImageBitmap(blob),assets=M40_ASSETS,frames=M40_FRAMES}={}){
 const urls=[],images=new Map(),data=new Map(),timelines=new Set();let disposed=false;
 async function bytes(pin){if(!data.has(pin.sha256)){const raw=await readPin(pin);if(disposed)throw Error('M40_ASSETS_DISPOSED');if(!(raw instanceof Uint8Array)||raw.byteLength!==pin.bytes||hex(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)))!==pin.sha256)throw Error('M40_NATIVE_ART_PIN_MISMATCH');data.set(pin.sha256,raw);}return data.get(pin.sha256);}
 try{
  await Promise.all(assets.filter(pin=>/\/Images\/(background(?:-vertical)?|Sprites\/Images-\d+)\.png$/.test(pin.url)).map(async pin=>{
   const image=await createImage(new Blob([await bytes(pin)],{type:'image/png'}));if(disposed){image.close?.();throw Error('M40_ASSETS_DISPOSED');}images.set(pin.sha256,image);
  }));
 }catch(error){disposed=true;for(const image of images.values())image.close?.();throw error;}
 function draw(context,name,rect){if(disposed)throw Error('M40_ASSETS_DISPOSED');const meta=frames[name];if(!meta)throw Error('M40_NATIVE_FRAME_MISSING:'+name);const image=images.get(meta.atlasSha256);if(!image)throw Error('M40_NATIVE_PAGE_MISSING');
  const t=nativeFrameTransform(meta,rect),s=t.source;context.save();context.translate(t.origin.x,t.origin.y);context.scale(t.scale.x,t.scale.y);context.translate(t.trim.x,t.trim.y);
  if(t.rotated){context.translate(0,t.rotationTranslationY);context.rotate(-Math.PI/2);}context.drawImage(image,s.x,s.y,s.width,s.height,0,0,s.width,s.height);context.restore();
 }
 function background(context,{width,height}){const pin=assets.find(p=>height>width?/\/Images\/background-vertical\.png$/.test(p.url):/\/Images\/background\.png$/.test(p.url))??assets.find(p=>/\/Images\/background(?:-vertical)?\.png$/.test(p.url)),image=pin&&images.get(pin.sha256);if(!image)throw Error('M40_NATIVE_BACKGROUND_MISSING');const scale=Math.max(width/image.width,height/image.height);context.drawImage(image,(width-image.width*scale)/2,(height-image.height*scale)/2,image.width*scale,image.height*scale);}
 async function nativeSpine(group){if(disposed)throw Error('M40_ASSETS_DISPOSED');const related=assets.filter(p=>p.url.includes('/Spine/'+group+'/')),json=related.find(p=>p.url.endsWith('.json')),atlas=related.find(p=>p.url.endsWith('.atlas.txt'));if(!json||!atlas)throw Error('M40_NATIVE_TIMELINE_MISSING');
  const [skeleton,atlasBytes]=await Promise.all([bytes(json),bytes(atlas)]),pages={};
  for(const pin of related.filter(p=>p.url.endsWith('.png'))){const objectURL=URL.createObjectURL(new Blob([await bytes(pin)],{type:'image/png'}));urls.push(objectURL);pages[decodeURIComponent(new URL(pin.url).pathname.split('/').pop())]=objectURL;}
  const {createNativeAnimation}=await import('../../public/native-animation-runtime.mjs');if(disposed)throw Error('M40_ASSETS_DISPOSED');const instance=await createNativeAnimation({skeleton:JSON.parse(new TextDecoder().decode(skeleton)),atlas:new TextDecoder().decode(atlasBytes),pages});if(disposed){instance.destroy();throw Error('M40_ASSETS_DISPOSED');}timelines.add(instance);return instance;
 }
 async function loadFonts(document){if(typeof FontFace==='undefined')return;const pin=assets.find(p=>p.url.endsWith('/font1/fontmt1-regular-webfont.woff2'));if(!pin)throw Error('M40_FONT_PIN_MISSING');const raw=await bytes(pin),font=await new FontFace('M40 Native',raw).load();if(disposed)throw Error('M40_ASSETS_DISPOSED');document.fonts.add(font);}
 function close(){if(disposed)return;disposed=true;for(const image of images.values())image.close?.();for(const url of urls)URL.revokeObjectURL(url);for(const t of timelines)t.destroy();images.clear();data.clear();timelines.clear();}
 return Object.freeze({draw,background,nativeSpine,loadFonts,readVerified:bytes,close,has:name=>Object.hasOwn(frames,name),size:name=>frames[name]?.sourceSize});
}
