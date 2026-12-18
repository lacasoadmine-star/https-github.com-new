import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {patchPlayerModules,patchPreferences} from './patch.mjs';

const original = process.env.CSA_PUBLIC_PREFERENCES ? readFileSync(process.env.CSA_PUBLIC_PREFERENCES,'utf8') : `
const PENDING_PLAY='nextwin:pending-play:v1';
const permitted=path=>/^\\/games\\/csa_[a-z0-9_-]{1,64}$/.test(path);
export function readLikedGames(){return new Set();}
export function pendingPlay(path){return JSON.parse(sessionStorage.getItem(PENDING_PLAY)||'null')?.path===path;}
let playInFlight=null;
export function beginPlay(){return playInFlight;}
export function preparePlayLink(link){
 try{beginPlay();}
 catch{link.title='The game did not open. Please try Play again.';delete link.dataset.launching;link.removeAttribute('aria-busy');}
}
const reset=()=>{playInFlight=null;for(const link of [])link.click();};
export function createPlayForm(button,form){
 try{beginPlay();}
 catch{button.title='The game did not open. Please try Play again.';delete form.dataset.swSubmitting;button.disabled=false;button.removeAttribute('aria-busy');}
}
`;

const paths = ['/games/csa_58059','/games/csa_58069'];

test('the transformed preferences module still provides the dashboard imports',async()=>{
  const dataUrl = `data:text/javascript;base64,${Buffer.from(patchPreferences(original)).toString('base64')}`;
  const preferences = await import(dataUrl);
  for (const name of ['readLikedGames','preparePlayLink','beginPlay','createPlayForm','pendingPlay']) {
    assert.equal(typeof preferences[name],'function',name);
  }
});

function browser() {
  const requests = [], navigations = [], values = new Map();
  const origin = 'https://superwinn.net';
  const sandbox = {
    URL,
    location:{origin,href:origin+'/',assign:target=>navigations.push(target)},
    sessionStorage:{setItem:(key,value)=>values.set(key,value),getItem:key=>values.get(key),removeItem:key=>values.delete(key)},
    fetch(path,options) {
      return new Promise((resolve,reject)=>requests.push({path,options,resolve,reject}));
    },
    document:{},
  };
  const source = patchPreferences(original).replace(/^export /gm,'');
  const {beginPlay,pendingPlay} = runInNewContext(source+'\n;({beginPlay,pendingPlay})',sandbox);
  return {requests,navigations,beginPlay,pendingPlay};
}

test('same-title clicks join once and a late result cannot open a previously selected title',async()=>{
  const {requests,navigations,beginPlay,pendingPlay} = browser();
  const first = beginPlay(paths[0]);
  const repeat = beginPlay(paths[0]);
  const second = beginPlay(paths[1]);
  assert.deepEqual(requests.map(r=>r.path),paths);
  assert.ok(pendingPlay(paths[1]));
  assert.equal(requests[1].options.signal,undefined);
  assert.equal(requests[1].options.headers['x-superwin-play'],'inline-v1');
  requests[0].resolve(Response.json({requested_path:paths[0],path:paths[0]}));
  await Promise.all([first,repeat]);
  assert.deepEqual(navigations,[]);
  assert.ok(pendingPlay(paths[1]));
  requests[1].resolve(Response.json({requested_path:paths[1],path:paths[1]}));
  await second;
  assert.deepEqual(navigations,[paths[1]]);
  assert.equal(pendingPlay(paths[1]),false);
});

test('login resumes the specific selection; hosted and foreign launches are checked',async()=>{
  const {requests,navigations,beginPlay,pendingPlay} = browser();
  const guest = beginPlay(paths[0]);
  requests[0].resolve(Response.json({login_url:'/?return_to='+encodeURIComponent(paths[0])},{status:401}));
  await guest;
  assert.equal(pendingPlay(paths[0]),true);
  assert.match(navigations[0],/^https:\/\/superwinn\.net\/\?return_to=/);

  const invalid = beginPlay(paths[0]);
  requests[1].resolve(Response.json({requested_path:paths[0],path:paths[1]}));
  await assert.rejects(invalid,/PLAY_RESPONSE_INVALID/);
  assert.equal(navigations.length,1);

  const hosted = beginPlay(paths[0]);
  requests[2].resolve(Response.json({requested_path:paths[0],path:paths[0]}));
  await hosted;
  assert.equal(navigations[1],paths[0]);
});

test('immutable versions follow the changed client through shell, lobby and login imports',()=>{
  const type = 'application/javascript; charset=utf-8';
  const assets = {
    'preferences.mjs':{type,body:original},
    'dashboard-catalogue.mjs':{type,body:"import '/csa-assets-r3/preferences.mjs?v=old'"},
    'catalogue-play.mjs':{type,body:"import '/csa-assets-r3/dashboard-catalogue.mjs?v=old'"},
    'catalogue-directory.mjs':{type,body:'// Bookmarked game fallback.\n'},
    'brand.mjs':{type,body:"import '/csa-assets-r3/unrelated.mjs?v=old'"},
  };
  const candidate = patchPlayerModules({
    'assets.mjs':'export const assets='+JSON.stringify(assets)+';\n',
    'worker.mjs':'<script src="/csa-assets-r3/catalogue-play.mjs?v=old">',
    'directory.mjs':`<script src="/csa-assets-r3/catalogue-directory.mjs?v=old"> script-src 'self'; style-src 'self';`,
    'untouched.mjs':'untouched',
  });
  assert.match(candidate['worker.mjs'],/catalogue-play\.mjs\?v=play-continuity/);
  assert.match(candidate['assets.mjs'],/dashboard-catalogue\.mjs\?v=play-continuity/);
  assert.match(candidate['assets.mjs'],/preferences\.mjs\?v=play-continuity/);
  assert.match(candidate['directory.mjs'],/catalogue-directory\.mjs\?v=play-continuity/);
  assert.match(candidate['directory.mjs'],/connect-src 'self'/);
  const transformed = JSON.parse(candidate['assets.mjs'].slice('export const assets='.length,-2));
  assert.match(transformed['catalogue-directory.mjs'].body,/^import \{createPlayForm\}/m);
  assert.match(candidate['assets.mjs'],/unrelated\.mjs\?v=old/);
  assert.equal(candidate['untouched.mjs'],'untouched');
});
