/**
 * Reversible, display-only source projection for the existing Superwin provider.
 * Guards the exact live build before changing only branding/static assets.
 * NO changes to Player/Agent authentication, ETB wallet or game engine.
 */
export const BASELINE='5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6';
export const OLD='superwinnbet-play-20261206-r5';
export const NEXT='superwin-only-brand-20261207-r6';
export const EXPECTED_ASSETS={'brand.mjs':4,'brand-shell.mjs':6,'brand.css':1,'brand-promo.svg':2,'game.html':2};
export function patchBrand(modules){
 const keys=Object.keys(modules);
 if(keys.length!==26||!modules['worker.mjs']||!modules['assets.mjs'])
  throw Error('Live Worker module set changed');
 if(modules['worker.mjs'].split(OLD).length-1!==3||
    modules['assets.mjs'].split(OLD).length-1!==2)
  throw Error('Brand asset references have changed');
 const prefix='export const assets=';
 if(!modules['assets.mjs'].startsWith(prefix))throw Error('Assets export changed');
 const assets=JSON.parse(modules['assets.mjs'].slice(prefix.length).trim().replace(/;$/,''));
 if(Object.keys(assets).length!==19)throw Error('Brand asset count changed');
 const touched=[];
 for(const [name,count]of Object.entries(EXPECTED_ASSETS)){
  const a=assets[name],b=a?.body;
  if(typeof b!=='string'||b.split('Superwinnbet').length-1!==count)
   throw Error('Display label source changed '+name);
  let next=b.replaceAll('Superwinnbet','Superwin');
  if(name==='brand.mjs'){
   const before="const title=view==='games'?'Superwin games':view==='casino'?'Superwin-casino':'Superwin';";
   const after="const title=view==='games'?'Superwin | Player Games':view==='casino'?'Superwin | Casino':'Superwin | Player Games';";
   if(next.split(before).length!==2)throw Error('Display title expression changed');
   next=next.replace(before,after);
  }
  if(name==='brand-shell.mjs'){
   const before="'SUPERWINNBET JETX':'TOP'";
   if(next.split(before).length!==2)throw Error('Badge mapping changed');
   next=next.replace(before,before+",'SUPERWIN JETX':'TOP'");
  }
  assets[name]={...a,body:next};
  touched.push(name);
 }
 const changed={...modules};
 changed['worker.mjs']=modules['worker.mjs'].replaceAll(OLD,NEXT);
 changed['assets.mjs']=(prefix+JSON.stringify(assets)+';').replaceAll(OLD,NEXT);
 if(changed['worker.mjs'].replaceAll(NEXT,OLD)!==modules['worker.mjs'])
  throw Error('Unexpected main worker source change');
 const newAssets=JSON.parse(changed['assets.mjs'].slice(prefix.length).trim().replace(/;$/,''));
 if(Object.keys(newAssets).length!==19||
    Object.entries(assets).some(([name,a])=>
      !touched.includes(name)&&a.body!==newAssets[name].body))
  throw Error('Unrelated asset changed');
 if(newAssets['dashboard-r3.mjs'].body!==
    JSON.parse(modules['assets.mjs'].slice(prefix.length).trim().replace(/;$/,''))
    ['dashboard-r3.mjs'].body)
  throw Error('Game Dashboard changed');
 if(modules['play-context.mjs'].includes('WALLET_CONNECTION_PENDING')===false)
  throw Error('Wallet gate missing');
 return{changed,touched,release:NEXT};
}
