import {ProviderError} from './api.mjs';
// Replace the public catalogue with the authenticated account's complete list.
// Never merge retired historical titles back into an enabled snapshot.
export function providerCatalogueSnapshot(catalogue,studios,now=Date.now()){
 const games=catalogue?.games,list=studios?.studios;
 if(!Array.isArray(games)||!games.length||!Array.isArray(list)||!list.length||
  catalogue.total!==undefined&&catalogue.total!==games.length)throw new ProviderError('CATALOGUE_INVALID',502);
 const ids=new Set();
 for(const g of games){
  if(!g||typeof g.game_id!=='string'||! /^[a-z0-9_-]{1,64}$/.test(g.game_id)||ids.has(g.game_id)||
   typeof g.name!=='string'||!g.name.trim()||typeof g.studio!=='string'||!g.studio||
   !g.images||typeof g.images!=='object'||Array.isArray(g.images))throw new ProviderError('CATALOGUE_INVALID',502);
  ids.add(g.game_id);
 }
 if(list.some(s=>!s||typeof s.studio!=='string'||!s.studio))throw new ProviderError('CATALOGUE_INVALID',502);
 return{games,studios:list,updated_at:new Date(now).toISOString(),source:'provider-account'};
}
