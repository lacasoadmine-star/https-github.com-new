// Offline build from script modules only. Keep the service bindings separate.
import {createHash} from 'node:crypto';
import {playerLabels} from './player-labels.mjs';

const digest = s => createHash('sha256').update(s).digest('hex');
const fingerprint = modules => digest(JSON.stringify(
  Object.keys(modules).sort().map(key => [key, digest(modules[key])])));
const active = '3801e2fcf4cdf6c8239608ddc58467d7e12000803360b23b0fb2fb7178c07314';
const staged = 'cd5520fad7a0c0aa95d5e456ea443bf8fb562927639324c06941d1eff2aef0ce';

function once(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Unexpected source near ' + before.slice(0, 60));
  return source.replace(before, () => after);
}

// The initial pageshow may come after a real tap or a successful login.
// Only a restored document needs its old controls unlocked.
export function oneTapPreferences(source) {
  source = once(source, "window.addEventListener(event,()=>{playInFlight=null;",
    "window.addEventListener(event,e=>{if(e.type==='pageshow'&&!e.persisted)return;playInFlight=null;");
  source = once(source, "installed=true;window.addEventListener('pageshow',()=>{",
    "installed=true;window.addEventListener('pageshow',event=>{if(!event.persisted)return;");
  return once(source, "button.textContent='Try again';",
    "button.removeAttribute('aria-busy');button.textContent='Try again';");
}

const touchStyles = `
/* Keep the same hit areas with a pending, loaded or missing cover. */
#zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-content{width:100%;box-sizing:border-box}
#zplay-game-detail-sheet[open] button{touch-action:manipulation}
#zplay-game-detail-sheet[open] .restored-sheet-preferences button:active{filter:brightness(1.45)}
#zplay-game-detail-sheet[open] .restored-sheet-like svg{fill:currentColor;width:18px;height:18px}
#zplay-game-detail-sheet[open] .restored-sheet-star{font-size:20px}
.sw-launch-form :is(.restored-sheet-play,.csa-hero-play)[aria-busy=true]{position:relative;cursor:progress;opacity:1!important}
.sw-launch-form :is(.restored-sheet-play,.csa-hero-play)[aria-busy=true]::after{
 content:"";position:absolute;inset-inline-end:9px;width:12px;height:12px;border:2px solid currentColor;
 border-right-color:transparent;border-radius:50%;pointer-events:none}
@media(prefers-reduced-motion:no-preference){
 .sw-launch-form :is(.restored-sheet-play,.csa-hero-play)[aria-busy=true]::after{animation:swPlayWait .65s linear infinite}
 @keyframes swPlayWait{to{transform:rotate(1turn)}}
}
@media(max-width:699px){
 #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-content{max-width:none;align-self:stretch}
}
/* A landscape phone must expose Play without a scroll. */
@media(max-height:490px) and (orientation:landscape){
 html[data-sw-dashboard] #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-content{
  display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;
  gap:12px 16px!important;padding:12px 16px max(12px,env(safe-area-inset-bottom))!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-art{
  grid-row:1/4;min-height:0!important;width:100%!important;height:clamp(90px,calc(90dvh - 130px),200px)!important;margin:0!important}
 #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-art .restored-game-cover{object-fit:contain}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open][data-catalog-release] .restored-sheet-content>:not(.restored-sheet-art){
  grid-column:2;min-width:0;margin:0!important}
}
`;

const readAssets = modules => JSON.parse(modules['assets.mjs'].slice('export const assets='.length, -2));

// The export endpoint supplies the latest upload. If it is the inactive
// label experiment, recover the exact serving inputs before touching Play.
export function servingModules(modules, liveBrand) {
  const revision = fingerprint(modules);
  if (revision === active) return modules;
  if (revision !== staged || !liveBrand) throw Error('Recheck the active provider export');
  const original = {...modules,
    'worker.mjs': once(modules['worker.mjs'], 'brand.mjs?v=public-name-20261219-r1', 'brand.mjs?v=direct-play-20261214-r1'),
    'assets.mjs': once(modules['assets.mjs'], JSON.stringify(readAssets(modules)['brand.mjs'].body), JSON.stringify(liveBrand)),
  };
  if (fingerprint(original) !== active || fingerprint(playerLabels(original)) !== staged)
    throw Error('Provider label baseline mismatch');
  return original;
}

// Use one shared preferences module for the hero, sheet and login return.
// The lobby script is already no-store. Only invalidate changed public imports.
export function oneTapDashboard(modules, liveBrand) {
  const original = servingModules(modules, liveBrand);
  const assets = readAssets(original);
  const fresh = s => s.replace(/((?:catalogue-controls|play-resume|catalogue-play|dashboard-catalogue|preferences)\.mjs\?v=)games-touch-20261219-r1/g,
    (_, prefix) => prefix + 'games-touch-20261219-r2');
  for (const key of ['catalogue-controls.mjs', 'catalogue-play.mjs', 'dashboard-catalogue.mjs', 'play-resume.mjs'])
    assets[key].body = fresh(assets[key].body);
  assets['preferences.mjs'].body = oneTapPreferences(assets['preferences.mjs'].body);
  assets['dashboard-r3.css'].body += touchStyles;
  return {...original,
    'worker.mjs': once(fresh(original['worker.mjs']), 'dashboard-r3.css?v=wallet-20261214-r4', 'dashboard-r3.css?v=games-touch-20261219-r2'),
    'dashboard-patch.mjs': fresh(original['dashboard-patch.mjs']),
    'assets.mjs': 'export const assets=' + JSON.stringify(assets) + ';\n',
  };
}
