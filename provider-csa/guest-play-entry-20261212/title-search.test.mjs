import test from 'node:test';
import assert from 'node:assert/strict';
import {titleSearch} from '../restore-games-20261215/title-search.mjs';

test('compact title match is exact and cannot cross a studio or invent a game',async()=>{
 const module=titleSearch(String.raw`
 const searchText=r=>r.g.name.toLowerCase();
 export function search(rows,q,studio=''){
 const filter='all',type='';
 const plain=filter==='all'&&!q&&!type;
 return rows.filter(r=>(!q||searchText(r).includes(q))&&(!studio||studio===r.g.studio));
 }`);
 const {search}=await import('data:text/javascript;base64,'+Buffer.from(module).toString('base64'));
 const rows=['Multihot5','Multi Hot 5 Wild','Multi Hot 50','Habesha Fortune 5'].map(name=>({g:{name,studio:'studio'}}));
 assert.deepEqual(search(rows,'multi hot 5'),rows.slice(0,3));
 assert.deepEqual(search(rows,'multi-hot-5'),[rows[0]]);
 assert.deepEqual(search(rows,'habeshafortune5'),[rows[3]]);
 assert.deepEqual(search(rows,'multi hot 5','different'),[]);
 assert.deepEqual(search(rows,'unknown title'),[]);
 assert.throws(()=>titleSearch(module),/Unexpected/);
});
