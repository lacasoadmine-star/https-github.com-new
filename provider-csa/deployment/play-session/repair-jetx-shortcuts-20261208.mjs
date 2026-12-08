// Superwin Player Games: repair JetX Home/menu shortcuts only.
// Cloudflare production release: superwin-studio-provider version
// 9211bb68-7fc0-418a-a636-ca3942cbefa3 (2026-12-08).
// Previous version for rollback: 1e1e1598-cd52-40be-8411-c542b439d722.
//
// The Cloudflare /games/csa_<id> handler deliberately requires a POST with
// mode=real to establish the provider session. Ordinary GET deep links
// without a launch grant redirect to Games. Two JetX shortcuts incorrectly
// used location.assign(path), so they never launched a game.
//
// Apply this pure patch to the source text for the dashboard-r3.mjs asset
// inside superwin-studio-provider's assets.mjs. Do not alter Agent, wallet,
// binding definitions, the database, authentication or other game routes.

const OLD_IMPORT =
  "import {readLikedGames,preparePlayLink} from '/csa-assets-r3/preferences.mjs?v=unified-back-20261206-r8';";
const NEW_IMPORT =
  "import {readLikedGames,preparePlayLink,beginPlay} from '/csa-assets-r3/preferences.mjs?v=unified-back-20261206-r8';";
const OLD_SHORTCUT = 'location.assign(path);return;';
const NEW_SHORTCUT =
  "void beginPlay(path).catch(()=>{location.assign('/?view=games');});return;";

export function repairJetxShortcuts(dashboardSource) {
  if (typeof dashboardSource !== 'string') throw new TypeError('Invalid dashboard source');
  if (dashboardSource.split(OLD_IMPORT).length !== 2) {
    throw new Error('JetX repair: source import changed; manual review required');
  }
  if (dashboardSource.split(OLD_SHORTCUT).length !== 3) {
    throw new Error('JetX repair: expected exactly two GET shortcuts');
  }
  const revised = dashboardSource
    .replace(OLD_IMPORT, NEW_IMPORT)
    .replaceAll(OLD_SHORTCUT, NEW_SHORTCUT);
  if (!revised.includes(NEW_IMPORT) ||
      revised.split(NEW_SHORTCUT).length !== 3 ||
      revised.includes(OLD_SHORTCUT)) {
    throw new Error('JetX repair: verification failed');
  }
  return revised;
}

// Runtime proof from Cloudflare Browser Rendering: clicking a JetX shortcut
// on the patched deployment issued POST /games/csa_58059.
// 48 catalogue cards still loaded; no pageerror was observed.
// The unauthenticated test does NOT prove a paid spin succeeds. Real spins
// require an authorized QA player session and provider credit readiness.
