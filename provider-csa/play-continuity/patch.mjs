// Apply to the existing Provider assets module without modifying the game engine.
const preferencesPath = 'preferences.mjs';
const revision = 'play-continuity-20261218-r1';

function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Unexpected Player asset: ' + before.slice(0, 48));
  return source.replace(before, () => after);
}

export function patchPreferences(source) {
  const start = source.indexOf('let playInFlight=null;');
  const end = source.indexOf('export function preparePlayLink(', start);
  if (start < 0 || end < 0) throw Error('Unexpected Player launch module');
  source = source.slice(0, start) + `const launches = new Map();
let activeIntent = null;

export async function beginPlay(path) {
 if (!permitted(path)) throw Error('Select a game from Games.');
 const intent = {path};
 activeIntent = intent;
 try { sessionStorage.setItem(PENDING_PLAY, JSON.stringify({path})); } catch {}

 let request = launches.get(path);
 if (!request) {
  request = requestPlay(path).finally(() => launches.delete(path));
  launches.set(path, request);
 }
 try {
  const result = await request;
  if (activeIntent !== intent) return;
  if (result.login) { location.assign(result.login); return; }
  clearPendingPlay();
  if (result.studio) {
   const link = document.createElement('a');
   link.href = result.studio;
   link.rel = 'noreferrer';
   link.referrerPolicy = 'no-referrer';
   link.target = '_self';
   link.click();
  } else if (result.path) location.assign(result.path);
  else {
   history.pushState(null, '', path);
   document.open(); document.write(result.html); document.close();
  }
 } catch (error) {
  if (activeIntent !== intent) return;
  clearPendingPlay();
  throw error;
 } finally {
  if (activeIntent === intent) activeIntent = null;
 }
}

function clearPendingPlay() {
 try { sessionStorage.removeItem(PENDING_PLAY); } catch {}
}

async function requestPlay(path) {
 const response = await fetch(path, {
  method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
  headers: {'content-type':'application/x-www-form-urlencoded','accept':'application/json',
   'x-superwin-play':'inline-v1','x-superwin-target':'studio-v1'}, body: 'mode=real',
 });
 const data = await response.json();
 if (response.status === 401 && typeof data.login_url === 'string') {
  const url = new URL(data.login_url, location.href);
  if (url.origin !== location.origin || url.pathname !== '/' || url.searchParams.get('return_to') !== path) throw Error('PLAY_RESPONSE_INVALID');
  return {login: url.href};
 }
 if (!response.ok) throw Error('PLAY_NOT_OPENED');
 if (Object.hasOwn(data, 'launch_url')) {
  if (data.requested_path !== path || typeof data.launch_url !== 'string') throw Error('PLAY_RESPONSE_INVALID');
  const url = new URL(data.launch_url);
  const trusted = url.origin === 'https://api.casinosoftwareaggregator.com' ||
   (url.origin === 'https://eu-server.ssgportal.com' && url.pathname === '/GameLauncher/Loader.aspx');
  if (!trusted || url.username || url.password) throw Error('PLAY_RESPONSE_INVALID');
  return {studio: url.href};
 }
 if (data.path === path && data.requested_path === path) return {path};
 if ((!data.requested_path || data.requested_path === path) && typeof data.html === 'string' && data.html.startsWith('<!doctype html>')) return {html: data.html};
 throw Error('PLAY_RESPONSE_INVALID');
}
` + source.slice(end);

  source = replaceOnce(source, '()=>{playInFlight=null;for(const link',
    "event=>{if(event.type==='pageshow'&&!event.persisted)return;activeIntent=null;for(const link");
  source = replaceOnce(source,
    "catch{link.title='The game did not open. Please try Play again.';delete link.dataset.launching;link.removeAttribute('aria-busy');}",
    "catch{link.title='The game did not open. Please try Play again.';}\n  finally{delete link.dataset.launching;link.removeAttribute('aria-busy');}");
  return replaceOnce(source,
    "catch{button.title='The game did not open. Please try Play again.';delete form.dataset.swSubmitting;button.disabled=false;button.removeAttribute('aria-busy');}",
    "catch{button.title='The game did not open. Please try Play again.';}\n  finally{delete form.dataset.swSubmitting;button.disabled=false;button.removeAttribute('aria-busy');}");
}

export function patchPlayerModules(modules) {
  const source = modules['assets.mjs'];
  const prefix = 'export const assets=';
  if (!source.startsWith(prefix) || !source.endsWith(';\n')) throw Error('Unexpected Provider assets module');
  const assets = JSON.parse(source.slice(prefix.length, -2));
  assets[preferencesPath].body = patchPreferences(assets[preferencesPath].body);
  const directory = assets['catalogue-directory.mjs'];
  if (directory) {
    directory.body += `\nimport {createPlayForm} from '/csa-assets-r3/preferences.mjs?v=previous';
const original = document.querySelector('form.play');
if (original && original.method === 'post' && new FormData(original).get('mode') === 'real') {
 const target = new URL(original.action);
 if (target.origin === location.origin && !target.username && !target.password && !target.search && !target.hash && /^\\/games\\/csa_[a-z0-9_-]{1,64}$/.test(target.pathname)) {
  const button = original.querySelector('button');
  const form = createPlayForm(target.pathname, button?.textContent || 'Play · ETB', button?.className || '');
  form.classList.add('play');
  original.replaceWith(form);
 }
}
`;
  }
  const changed = new Set([preferencesPath]);
  const reversion = text => text.replace(/(\/([\w-]+\.mjs))\?v=[\w-]+/g,
    (full, path, asset) => changed.has(asset) ? `${path}?v=${revision}` : full);
  // Imports and their callers can both be immutable cached assets.
  let previousSize;
  do {
    previousSize = changed.size;
    for (const [name, asset] of Object.entries(assets)) {
      if (asset.type.includes('javascript') && reversion(asset.body) !== asset.body) changed.add(name);
    }
  } while (changed.size !== previousSize);
  for (const asset of Object.values(assets)) {
    if (asset.type.includes('javascript')) asset.body = reversion(asset.body);
  }
  const candidate = {...modules, 'assets.mjs': prefix + JSON.stringify(assets) + ';\n'};
  for (const name of ['worker.mjs', 'dashboard-patch.mjs', 'directory.mjs']) {
    if (typeof candidate[name] === 'string') candidate[name] = reversion(candidate[name]);
  }
  if (typeof candidate['worker.mjs'] === 'string') {
    const cookies = '     const cookies=await launchCookies(request,env,{...data,game_id:id});';
    candidate['worker.mjs'] = replaceOnce(candidate['worker.mjs'], cookies, `     if(inlinePlay&&request.headers.get('x-superwin-target')==='studio-v1'){
      const response=json({requested_path:officialGamePath(requestedId),launch_url:launchUrl(data)});
      response.headers.set('cache-control','private, no-store');
      response.headers.set('referrer-policy','no-referrer');
      response.headers.set('server-timing',timing);
      return response;
     }
` + cookies);
  }
  return candidate;
}
