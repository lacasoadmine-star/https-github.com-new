// Restrict the legacy public label normalizer to content that it owns.
// Keep the launch and account code, JS entry order and source domains.
export function playerLabels(src){
 const replace=(s,from,to)=>{
  if(s.split(from).length!==2)throw Error('Changed player label source');
  return s.replace(from,()=>to);
 };
 const data=src['assets.mjs'];
 const asset=JSON.parse(data.slice(data.indexOf('{'),data.lastIndexOf('}')+1))['brand.mjs'];
 const previous=asset.body;
 const extra='.sw-home-mark,.sw-public-guide,.sw-match,';
 let code=replace(previous,"const excluded='script,","const excluded='"+extra+"script,");
 code=replace(code,"const title='Superwin';","const title=location.pathname==='/'&&!document.body.hasAttribute('data-superwin-playing')?'Superwinn | Superwin Betting, Sport & Fast Games Online':'Superwin';");
 const next=replace(data,JSON.stringify(previous),JSON.stringify(code));
 const fresh=replace(src['worker.mjs'],'/csa-assets-r3/brand.mjs?v=direct-play-20261214-r1','/csa-assets-r3/brand.mjs?v=public-name-20261219-r1');
 return {...src,'assets.mjs':next,'worker.mjs':fresh};
}
