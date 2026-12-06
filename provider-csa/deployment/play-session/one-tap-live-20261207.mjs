// Cloudflare production hotfix: 2026-12-07. Apply to the existing 26-module
// superwin-studio-provider source snapshot. Do not replace bindings, secrets,
// wallet code, session authorization, or original game assets.
// Production release: one-tap-20261207-r1.
export const release = 'one-tap-20261207-r1';
export const previousRelease = 'game-launch-20261206-r11';
const guard = (source, before, after) => {
  const chunks = source.split(before);
  if (chunks.length !== 2) throw new Error('Live source drift: ' + before.slice(0, 70));
  return chunks.join(after);
};

export function oneTapLive(modules) {
  const original = modules['assets.mjs'];
  if (!original?.startsWith('export const assets=')) throw new Error('Unexpected assets module');
  const assets = JSON.parse(original.slice('export const assets='.length).trim().replace(/;$/, ''));
  if (Object.keys(assets).length !== 24) throw new Error('Unexpected asset count');
  let pref = assets['preferences.mjs'].body;
  pref = guard(pref, ' openGame(path);\n}', ` const form=document.createElement('form');
 form.method='post';form.action=path;form.hidden=true;
 const mode=document.createElement('input');mode.type='hidden';mode.name='mode';mode.value='real';
 form.append(mode);document.body.append(form);
 try{form.submit();}catch(error){form.remove();throw error;}
}`);
  assets['preferences.mjs'].body = pref;
  let dash = assets['dashboard-r3.mjs'].body;
  dash = guard(dash, 'import {readLikedGames,preparePlayLink} from',
    'import {readLikedGames,preparePlayLink,beginPlay} from');
  dash = guard(dash,
    'function openDetails(game,opener){originalDetails(cardGame(game),opener);}',
    "function openDetails(game,opener){void beginPlay(game.accountPath).catch(()=>{location.assign('/?view=games');});}");
  dash = guard(dash,
    "const play=el('a','csa-hero-play','Play Now');play.href=g.accountPath;play.setAttribute('aria-label','Play Now · '+g.title);preparePlayLink(play);copy.append(play);",
    '');
  dash = guard(dash,
    "function addCard(game){const card=createCard(cardGame(game));const details=card.querySelector('.restored-game-details');",
    "function addCard(game){const card=createCard(cardGame(game));card.addEventListener('click',event=>{if(event.target.closest('button[aria-label*=\\\"favourite\\\" i],button[aria-label*=\\\"like\\\" i],.restored-sheet-like,.restored-game-favorite,.restored-game-favourite'))return;event.preventDefault();event.stopImmediatePropagation();openDetails(game,card);},true);const details=card.querySelector('.restored-game-details');");
  assets['dashboard-r3.mjs'].body = dash;

  // Rev every active import, otherwise previously immutable-cached scripts
  // continue to show the old modal/overlay even after a successful upload.
  const next = {...modules, 'assets.mjs':'export const assets='+JSON.stringify(assets)+';'};
  const expected = {'worker.mjs':9,'play-shell.mjs':6,'assets.mjs':7,'dashboard-patch.mjs':3};
  for (const [name,count] of Object.entries(expected)) {
    const found = next[name].split(previousRelease).length - 1;
    if (found !== count) throw new Error('Release version drift: '+name+' '+found);
    next[name] = next[name].replaceAll(previousRelease, release);
  }
  return next;
}
