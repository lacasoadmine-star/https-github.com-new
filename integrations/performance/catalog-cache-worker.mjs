/**
 * Public catalog caching only.
 *
 * Route (after QA):
 *   GET https://superwinn.net/api/csa/lobby?... 
 *
 * Isolated Cloudflare Worker with a service binding named PLAYER pointing
 * to the existing superwin-player Worker. Never touches wallet, game launch,
 * provider session, agent auth, balance, history, or financial transactions.
 *
 * Cache is safe only for deterministic public pages and is not consulted for
 * "favorites" / ids, text searches, unknown filters, or other URL paths.
 * A cache failure falls through to the existing Player Worker, unchanged.
 *
 * Original Player Worker and Agent Worker remain 100% unmodified.
 */

const RELEASE = "catalog-cache-20261207-r2";
const ORIGIN = "https://superwinn.net";
const TTL_SECONDS = 20;
const QA_PATH = "/_qa/catalog-lobby-20261207";
const LIVE_PATH = "/api/csa/lobby";

function publicCacheKey(inputUrl) {
  const url = new URL(inputUrl);
  const path = url.pathname === QA_PATH ? LIVE_PATH : url.pathname;
  if (path !== LIVE_PATH) return null;
  const allowed = new Set(["offset", "filter", "studio", "category", "type"]);
  for (const key of url.searchParams.keys()) {
    if (!allowed.has(key) || url.searchParams.getAll(key).length !== 1) return null;
  }
  const offset = url.searchParams.get("offset") ?? "0";
  if (!/^(?:0|[1-9]\d{0,4})$/.test(offset)) return null;
  if (Number(offset) > 11952) return null;
  const filter = url.searchParams.get("filter") ?? "all";
  if (!["all", "new", "featured"].includes(filter)) return null;
  const studio = url.searchParams.get("studio") ?? "";
  const category = url.searchParams.get("category") ?? "";
  const type = url.searchParams.get("type") ?? "";
  if (studio && !/^[a-zA-Z0-9_-]{1,64}$/.test(studio)) return null;
  if (category && !/^[a-zA-Z0-9_-]{1,64}$/.test(category)) return null;
  if (type && !["baccarat", "roulette", "blackjack", "poker", "card", "christmas"].includes(type)) return null;
  const key = new URL("/_edge-cache/superwin-public-catalog-20261207-r2", ORIGIN);
  key.searchParams.set("offset", String(Number(offset)));
  key.searchParams.set("filter", filter);
  if (studio) key.searchParams.set("studio", studio);
  if (category) key.searchParams.set("category", category);
  if (type) key.searchParams.set("type", type);
  return key;
}

function result(response, tag) {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-store");
  headers.set("x-superwin-public-catalog", tag);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function originFetch(env, url, originalRequest) {
  if (!env.PLAYER || typeof env.PLAYER.fetch !== "function") {
    return new Response("Catalog temporarily unavailable", { status: 503 });
  }
  // Preserve Cloudflare's incoming network metadata and request headers so
  // the original security guard performs the same check as a direct browser
  // visit. Never fabricate client IPs or disable an existing guard.
  return env.PLAYER.fetch(new Request(url.href, originalRequest));
}

export default {
  async fetch(request, env, ctx) {
    const input = new URL(request.url);
    const isQa = input.pathname === QA_PATH;
    if (!isQa && input.pathname !== LIVE_PATH) {
      return env.PLAYER.fetch(request);
    }
    if (request.method !== "GET") {
      return env.PLAYER.fetch(isQa
        ? new Request(new URL(LIVE_PATH + input.search, ORIGIN), request)
        : request);
    }

    // A logged-in Player's catalog request may include personalized fields.
    // NEVER share its response across users: forward all identity-bearing
    // requests unchanged to the authenticated Player Worker.
    if (request.headers.has("cookie") ||
        request.headers.has("authorization") ||
        request.headers.has("x-api-key") ||
        request.headers.has("x-player-token") ||
        request.headers.has("x-session-token")) {
      return env.PLAYER.fetch(isQa
        ? new Request(new URL(LIVE_PATH + input.search, ORIGIN), request)
        : request);
    }

    const key = publicCacheKey(input);
    if (!key) {
      return env.PLAYER.fetch(isQa
        ? new Request(new URL(LIVE_PATH + input.search, ORIGIN), request)
        : request);
    }

    const cache = typeof caches !== "undefined" ? caches.default : null;
    const cacheRequest = new Request(key.href, { method: "GET" });

    if (cache) {
      try {
        const hit = await cache.match(cacheRequest);
        if (hit) return result(hit, "HIT");
      } catch { /* Keep public catalog functional on cache errors. */ }
    }

    const originUrl = new URL(LIVE_PATH + key.search, ORIGIN);
    const origin = await originFetch(env, originUrl, request);
    if (origin.status !== 200 ||
        !/^application\/json(?:;|$)/i.test(origin.headers.get("content-type") || "") ||
        origin.headers.has("set-cookie")) {
      return result(origin, "BYPASS");
    }

    // Do not cache a provider error encoded with HTTP 200 or a personalized
    // payload. Only the expected public lobby DTO may be shared.
    let parsed;
    try {
      parsed = await origin.clone().json();
    } catch {
      return result(origin, "BYPASS");
    }
    if (!parsed || !Array.isArray(parsed.games) ||
        !Array.isArray(parsed.studios) ||
        !Number.isSafeInteger(parsed.total) ||
        !Number.isSafeInteger(parsed.overallTotal) ||
        parsed.limit !== 48 ||
        parsed.games.length > 48 ||
        parsed.games.some(g => !/^csa_\d+$/.test(g.id || "") ||
          typeof g.title !== "string" ||
          g.accountPath !== "/games/" + g.id)) {
      return result(origin, "BYPASS");
    }

    if (cache && ctx?.waitUntil) {
      const headers = new Headers(origin.headers);
      headers.delete("set-cookie");
      headers.set("cache-control", "public, max-age=" + TTL_SECONDS);
      const cacheable = new Response(origin.clone().body, {
        status: origin.status,
        statusText: origin.statusText,
        headers,
      });
      ctx.waitUntil(cache.put(cacheRequest, cacheable).catch(() => {}));
    }
    return result(origin, "MISS");
  },
};
