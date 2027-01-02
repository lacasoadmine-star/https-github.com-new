// A re-exported handler list alone cannot identify the outer Worker. Preserve
// the entire import chain in the December integrated Player deployment.
export function checkedMain(name,modules){
 if(name==='superwin-seo-edge'&&modules['worker.mjs']?.includes('seo_edge_default as default'))return 'worker.mjs';
 if(name!=='superwin-studio-provider')throw Error('Unknown Worker entry point');
 const chain=[
  ['enhancements-20261214/provider-entry.mjs','../guest-play-entry-20261212/entry.mjs','enhancedBoundary(previous)'],
  ['guest-play-entry-20261212/entry.mjs','../video-navigation-20261211/entry.mjs','withGuestEntryPlay(retained)'],
  ['video-navigation-20261211/entry.mjs','../stability-entry.mjs','withVideoNavigation(retained,client)'],
  ['stability-entry.mjs','./player-services/entry.mjs','export default'],
  ['player-services/entry.mjs','../entry.mjs','installPlayerServices(previous,client)'],
  ['entry.mjs','./worker.mjs','installCsa(previous)']
 ];
 for(const [file,prior,fn] of chain){
  const body=modules[file];
  if(!body?.includes("from '"+prior+"'")||!body.includes(fn))throw Error('Review Player import chain at '+file);
 }
 return chain[0][0];
}
