import test from 'node:test';
import assert from 'node:assert/strict';
import {playerLabels} from '../restore-games-20261215/player-labels.mjs';
import {runInNewContext} from 'node:vm';

test('public labels and title survive a legacy observer flush',()=>{
 const asset="const excluded='script,style';const title='Superwin';result(excluded,title)";
 const before={'worker.mjs':'/csa-assets-r3/brand.mjs?v=direct-play-20261214-r1','assets.mjs':'export const assets='+JSON.stringify({'brand.mjs':{body:asset},'game.mjs':{body:'game original'}})+';','api.mjs':'api original'};
 const after=playerLabels(before);
 assert.equal(after['api.mjs'],before['api.mjs']);
 assert.match(after['worker.mjs'],/public-name-20261219-r1/);
 const copy=JSON.parse(after['assets.mjs'].slice('export const assets='.length,-1));
 assert.equal(copy['game.mjs'].body,'game original');
 for(const [pathname,playing,expected] of [['/',false,'Superwinn | Superwin Betting, Sport & Fast Games Online'],['/',true,'Superwin'],['/games/example',false,'Superwin']]){
  const result=(exclusion,title)=>{
   assert.equal(title,expected);
   assert.equal(exclusion,'.sw-home-mark,.sw-public-guide,.sw-match,script,style');
  };
  runInNewContext(copy['brand.mjs'].body,{location:{pathname},document:{body:{hasAttribute:()=>playing}},result});
 }
 assert.throws(()=>playerLabels(after));assert.throws(()=>playerLabels({...before,'worker.mjs':'changed'}));
});
