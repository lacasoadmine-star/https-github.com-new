/**
 * Minimal public Games one-tap hotfix, 2026-12-07.
 *
 * Tested against the deployed 26-module superwin-studio-provider build:
 * baseline Cloudflare version 5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6.
 *
 * Does NOT touch the provider's wallet URL validation, credentials, payment
 * callbacks, ledger, game session authorization, or the 439-module Player
 * Worker / 22-module Agent Worker.
 *
 * This changes only the public dashboard JS asset, and updates immutable
 * asset URLs in four module manifests so returning Players load the fix.
 *
 * Before deploying: back up the active Cloudflare version. After deploying:
 * verify three different cover taps each emit exactly one POST /games/csa_ID
 * and no details dialog, and verify wallet readiness / Player / Agent.
 */
export const BASELINE_VERSION='5e621d52-e0f7-46b1-8dcc-5fd8e9ce1aa6';
export const OLD_RELEASE='unified-back-20261206-r8';
export const NEW_RELEASE='play-direct-20261207-r3';
export const EXPECTED_COUNTS={
  'play-shell.mjs':4,
  'worker.mjs':7,
  'assets.mjs':6,
  'dashboard-patch.mjs':2
};

function exactlyOnce(s, before, after) {
  if(typeof s!=='string')throw Error('Missing source text');
  const parts=s.split(before);
  if(parts.length!==2)throw Error('Unexpected live source: '+before.slice(0,80));
  return parts.join(after);
}

export function patchOneTap(moduleMap){
  const names=Object.keys(moduleMap);
  if(names.length!==26)throw Error('Module count changed');
  for(const [name,count] of Object.entries(EXPECTED_COUNTS)){
    if(moduleMap[name]?.split(OLD_RELEASE).length-1!==count)
      throw Error('Version reference drift: '+name);
  }
  const prefix='export const assets=';
  if(!moduleMap['assets.mjs']?.startsWith(prefix))
    throw Error('Unexpected assets export');

  const assets=JSON.parse(moduleMap['assets.mjs'].slice(prefix.length).trim().replace(/;$/,''));
  if(Object.keys(assets).length!==19)throw Error('Unexpected asset manifest');
  if(!assets['preferences.mjs'].body.includes('export function beginPlay(path)')||
     !assets['preferences.mjs'].body.includes("form.method='post';form.action=path;")||
     !assets['preferences.mjs'].body.includes('form.submit()'))
    throw Error('Direct POST launcher missing');

  let dashboard=assets['dashboard-r3.mjs'].body;

  // All public cards: the existing details modal is bypassed. The original
  // createCard and its saved/favorite controls are preserved.
  dashboard=exactlyOnce(
    dashboard,
    'import {readLikedGames,preparePlayLink} from',
    'import {readLikedGames,preparePlayLink,beginPlay} from'
  );
  dashboard=exactlyOnce(
    dashboard,
    'function openDetails(game,opener){originalDetails(cardGame(game),opener);}',
    "function openDetails(game,opener){void beginPlay(game.accountPath).catch(()=>{location.assign('/?view=games');});}"
  );
  dashboard=exactlyOnce(
    dashboard,
    'function addCard(game){const card=createCard(cardGame(game));const details=card.querySelector(\'.restored-game-details\');',
    "function addCard(game){const card=createCard(cardGame(game));"+
    "const cover=card.querySelector('.restored-game-cover-link');"+
    "if(cover){cover.removeAttribute('aria-haspopup');cover.removeAttribute('aria-controls');cover.setAttribute('aria-label','Play '+game.title);}"+
    "card.addEventListener('click',event=>{"+
      "if(event.target?.closest?.('.restored-sheet-like,.restored-game-favorite,.restored-game-favourite,[data-like-game],[data-favorite-game]'))return;"+
      "event.preventDefault();event.stopImmediatePropagation();openDetails(game,card);"+
    "},true);"+
    "const details=card.querySelector('.restored-game-details');"
  );

  // The artwork itself is now the hero Play control; no second Play Now.
  dashboard=exactlyOnce(
    dashboard,
    "const play=el('a','csa-hero-play','Play Now');play.href=g.accountPath;play.setAttribute('aria-label','Play Now · '+g.title);preparePlayLink(play);copy.append(play);",
    ''
  );

  assets['dashboard-r3.mjs'].body=dashboard;
  const updated={...moduleMap,'assets.mjs':prefix+JSON.stringify(assets)+';'};
  for(const name of Object.keys(EXPECTED_COUNTS))
    updated[name]=updated[name].replaceAll(OLD_RELEASE,NEW_RELEASE);

  if(!updated['assets.mjs'].includes(NEW_RELEASE)||
     !updated['worker.mjs'].includes(NEW_RELEASE)||
     updated['assets.mjs'].includes(OLD_RELEASE)||
     updated['dashboard-patch.mjs'].includes(OLD_RELEASE))
    throw Error('Cached asset URL still points to stale script');
  return updated;
}
