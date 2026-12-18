// This function is embedded in the public dashboard. It cannot submit a
// game action or a wallet callback. Both attempts share the panel's signal.
export async function readWinnerList(period,order,signal){
 const url='/api/csa/winners?period='+period+(order==='recent'?'&order=recent':'');
 const read=()=>fetch(url,{method:'GET',credentials:'omit',cache:'no-store',signal});
 try{
  const response=await read();
  if(![502,503,504].includes(response.status)||response.headers.has('retry-after'))return response;
  if(response.body)void response.body.cancel().catch(()=>{});
 }catch(error){
  if(signal.aborted||error.name!=='TypeError')throw error;
 }
 await new Promise(resolve=>setTimeout(resolve,180));
 signal.throwIfAborted();
 return read();
}

export function patchWinnerRead(modules){
 const prefix='export const assets=';
 const text=modules['assets.mjs'];
 if(!text.startsWith(prefix)||!text.endsWith(';\n'))throw Error('Unknown module');
 const assets=JSON.parse(text.slice(prefix.length,-2));
 const panel=assets['dashboard-live.mjs'];
 const before="const response=await fetch('/api/csa/winners?period='+wanted+(wantedOrder==='recent'?'&order=recent':''),{credentials:'omit',cache:'no-store',signal:active.signal});";
 if(panel.body.split(before).length!==2)throw Error('Unexpected winner request');
 panel.body=panel.body.replace(before,()=>`const response=await (${readWinnerList.toString()})(wanted,wantedOrder,active.signal);`);
 const rev=body=>body.replace(/(\/(?:dashboard-live|dashboard-catalogue|catalogue-controls|catalogue-play)\.mjs\?v=)[\w-]+/g,'$1winner-read-20261218-r1');
 for(const item of Object.values(assets))if(item.type.includes('javascript'))item.body=rev(item.body);
 return {...modules,'assets.mjs':prefix+JSON.stringify(assets)+';\n','dashboard-patch.mjs':rev(modules['dashboard-patch.mjs']),'worker.mjs':rev(modules['worker.mjs'])};
}
