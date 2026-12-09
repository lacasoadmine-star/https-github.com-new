import test from 'node:test';import assert from 'node:assert/strict';
import {providerCatalogueSnapshot} from '../releases/catalog-withdrawal-20261209/catalogue-snapshot.mjs';
import {findOfficialGame,lobbyPage} from '../releases/catalog-withdrawal-20261209/catalogue.mjs';
const game=game_id=>({game_id,name:'Official '+game_id,studio:'fixture',category:'slots',images:{}}),studios={studios:[{studio:'fixture',name:'Fixture'}]};
test('only account-enabled titles enter lobby, favorites, featured and Play lookup; retired IDs never merge back',()=>{
 const active=[game('enabled'),game('new_release')],snapshot=providerCatalogueSnapshot({games:active,total:2},studios,1000);
 assert.equal(snapshot.source,'provider-account');assert.equal(snapshot.games.length,2);
 assert.equal(findOfficialGame(snapshot,'retired'),undefined);assert.equal(findOfficialGame(snapshot,'enabled'),active[0]);
 const all=lobbyPage(snapshot,new URL('https://superwinn.net/api/csa/lobby'));assert.equal(all.total,2);assert(all.games.every(g=>g.accountPath==='/games/'+g.id));
 const favorites=lobbyPage(snapshot,new URL('https://superwinn.net/api/csa/lobby?filter=favorites&ids=csa_retired,csa_enabled'));assert.deepEqual(favorites.games.map(g=>g.id),['csa_enabled']);
 assert(!all.featured.some(g=>g.id==='csa_retired'));assert(!all.hero.some(g=>g.id==='csa_retired'));
});
test('empty, partial, duplicate and malformed provider lists refuse replacement of the last complete catalogue',()=>{
 for(const value of [{games:[]},{games:[game('same'),game('same')]},{games:[game('../unsafe')]},{games:[game('one')],total:100},{games:[{...game('one'),images:[]}]}])assert.throws(()=>providerCatalogueSnapshot(value,studios),/CATALOGUE_INVALID/);
});
