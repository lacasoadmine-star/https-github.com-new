// Apply to the deployed Provider 180 ESM modules, preserving existing clients.
// No signing keys, provider tokens, or generated URLs belong in this build.
export function patch(modules) {
 const edit=(name,before,after)=>{
  const text=modules[name];
  if(text.split(before).length!==2)throw Error('Unexpected module: '+name+' near '+before.slice(0,48));
  modules[name]=text.replace(before,()=>after);
 };
 const anchor='     const cookies=await launchCookies(request,env,{...data,game_id:id});';
 edit('worker.mjs',anchor,`     // Hand off only the result of this validated, authenticated ETB POST.
     // Keep the original receipt path for older tabs and active game documents.
     if(inlinePlay&&request.headers.get('x-superwin-target')==='studio-v1'){
      const response=json({requested_path:officialGamePath(requestedId),launch_url:launchUrl(data)});
      response.headers.set('cache-control','private, no-store');
      response.headers.set('referrer-policy','no-referrer');
      response.headers.set('server-timing',timing);
      return response;
     }
`+anchor);
 const original=modules['assets.mjs'];
 if(!original.startsWith('export const assets=')||!original.endsWith(';\n'))throw Error('Unexpected assets format');
 const files=JSON.parse(original.slice(20,-2));
 const prefs=files['preferences.mjs'];
 modules.client=prefs.body;
 edit('client',"'x-superwin-play':'inline-v1'","'x-superwin-play':'inline-v1','x-superwin-target':'studio-v1'");
 const start='  if(!response.ok)throw Error(\'PLAY_NOT_OPENED\');';
 edit('client',start,start+`
  if(Object.hasOwn(data,'launch_url')){
   if(data.requested_path!==path||typeof data.launch_url!=='string')throw Error('PLAY_RESPONSE_INVALID');
   const url=new URL(data.launch_url);
   const trusted=url.origin==='https://api.casinosoftwareaggregator.com'||
    (url.origin==='https://eu-server.ssgportal.com'&&url.pathname==='/GameLauncher/Loader.aspx');
   if(!trusted||url.username||url.password)throw Error('PLAY_RESPONSE_INVALID');
   try{sessionStorage.removeItem(PENDING_PLAY);}catch{}
   const link=document.createElement('a');
   link.href=url.href;link.rel='noreferrer';link.referrerPolicy='no-referrer';link.target='_self';
   link.click();return;
  }`);
 prefs.body=modules.client;delete modules.client;
 const version=(text)=>text.replace(/(\/(?:preferences|catalogue-play|dashboard-catalogue|play-resume)\.mjs\?v=)direct-play-20261214-r1/g,'$1official-20261218-r1');
 for(const asset of Object.values(files))if(asset.type.includes('javascript'))asset.body=version(asset.body);
 modules['assets.mjs']='export const assets='+JSON.stringify(files)+';\n';
 for(const name of ['dashboard-patch.mjs','worker.mjs'])modules[name]=version(modules[name]);
 return modules;
}
