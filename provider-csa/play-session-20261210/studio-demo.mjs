import {launchUrl, providerRequest, ProviderError} from './api.mjs';
import {findOfficialGame, readCatalogue} from './catalogue.mjs';

const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const headers = {
  'content-type':'text/html; charset=utf-8',
  'cache-control':'private, no-store',
  'referrer-policy':'no-referrer',
  'x-content-type-options':'nosniff',
  'content-security-policy':"default-src 'none'; style-src 'self'; frame-src https:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'"
};
function documentFor(title, content, status) {
  const label = escape(title);
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>'+label+' · Demo</title><link rel="stylesheet" href="/csa-assets-r3/play-session.css?v=unified-back-20261206-r8"></head><body><header><a href="/?view=games">← Games</a><span>Demo · '+label+'</span></header>'+content+'</body></html>', {status,headers});
}
export async function studioDemo(env, id, device, origin) {
  let title = 'Game';
  try {
    const game = findOfficialGame(await readCatalogue(env), id);
    if (!game || game.demo !== true) {
      return documentFor(game?.name || title, '<p>The studio does not offer this demo.</p>', 404);
    }
    title = game.name.trim();
    const data = await providerRequest(env, 'POST', '/v1/demo', {
      game_id:id, currency:'ETB', lang:'en', device, return_url:origin+'/?view=games'
    });
    if ((data.demo !== undefined && data.demo !== true) || data.player_id != null ||
        (data.currency !== undefined && data.currency !== 'ETB')) {
      throw new ProviderError('INVALID_DEMO_SESSION');
    }
    const url = launchUrl(data);
    return documentFor(title,'<main><iframe title="'+escape(title)+' demo" src="'+escape(url)+'" allow="autoplay; fullscreen" referrerpolicy="no-referrer" allowfullscreen></iframe></main>',200);
  } catch (error) {
    const status = error instanceof ProviderError ? error.status : 503;
    return documentFor(title,'<p>The studio demo is unavailable. Return to Games to choose another game.</p>',status);
  }
}
