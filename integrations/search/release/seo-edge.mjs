// repo/provider-csa/portal-boundary/session-guard.mjs
function portalIdentityAllowed(value, portal) {
  const user = value?.user && typeof value.user === "object" ? value.user : value;
  return Boolean(user?.id && (!user.status || user.status === "active") && (portal === "player" ? user.role === "player" : portal === "agent" && ["owner", "agent", "cashier", "admin"].includes(user.role)));
}
function cookies(response) {
  return response.headers.getSetCookie?.() || (response.headers.has("set-cookie") ? [response.headers.get("set-cookie")] : []);
}
function hostOnlySessionCookie(value) {
  if (!/^sw_session=/i.test(value)) return value;
  const parts = value.split(";").filter((part, index) => index === 0 || !/^\s*(?:domain|path|secure|httponly|samesite)(?:\s*=|\s*$)/i.test(part));
  return parts.join(";") + "; Path=/; Secure; HttpOnly; SameSite=Lax";
}
function privateResponse(response, { reject = false, portal } = {}) {
  if (reject) return Response.json(
    { error: portal === "player" ? "PLAYER_LOGIN_REQUIRED" : "AGENT_LOGIN_REQUIRED" },
    { status: 401, headers: {
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-superwin-portal": portal
    } }
  );
  const headers = new Headers(response.headers);
  const all = cookies(response);
  headers.delete("set-cookie");
  for (const value of all) headers.append("set-cookie", hostOnlySessionCookie(value));
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-superwin-portal", portal);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
function installPortalBoundary(previous, { portal } = {}) {
  if (!previous?.fetch || !["player", "agent"].includes(portal)) throw Error("PORTAL_BOUNDARY_CONFIGURATION");
  return { ...previous, async fetch(request, env, ctx) {
    const url = new URL(request.url), path = url.pathname;
    if (!["/api/login", "/api/register", "/api/me", "/api/logout"].includes(path)) return previous.fetch(request, env, ctx);
    if (["/api/login", "/api/register", "/api/logout"].includes(path) && request.method === "POST" && request.headers.get("origin") !== url.origin) {
      return Response.json({ error: "ORIGIN_NOT_ALLOWED" }, { status: 403, headers: { "cache-control": "no-store" } });
    }
    const response = await previous.fetch(request, env, ctx);
    if (!response.ok || path === "/api/logout") return privateResponse(response, { portal });
    if (path === "/api/me") {
      const identity = await response.clone().json().catch(() => null);
      return privateResponse(response, { portal, reject: !portalIdentityAllowed(identity, portal) });
    }
    if (["/api/login", "/api/register"].includes(path) && request.method === "POST") {
      const issued = cookies(response);
      const session = issued.find((value) => /^sw_session=[a-f0-9]{64}(?:;|$)/i.test(value));
      if (!session) return privateResponse(response, { portal, reject: true });
      const headers = new Headers(request.headers);
      for (const name of ["content-type", "content-length", "content-encoding", "x-guard-content-length"]) headers.delete(name);
      headers.set("cookie", issued.map((value) => value.split(";")[0]).join("; "));
      headers.set("accept", "application/json");
      let identity;
      try {
        const check = await previous.fetch(new Request(url.origin + "/api/me", { headers }), env, ctx);
        if (check.ok) identity = await check.json();
      } catch {
      }
      return privateResponse(response, { portal, reject: !portalIdentityAllowed(identity, portal) });
    }
    return privateResponse(response, { portal });
  } };
}

// repo/integrations/search/identity.mjs
var ownedMeta = /* @__PURE__ */ new Set(["description", "og:site_name", "og:type", "og:title", "og:description", "og:url", "twitter:card"]);
function attributes(tag) {
  const values = {};
  for (const match of tag.matchAll(/([^\s=<>\/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) values[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4];
  return values;
}
function withoutWebsite(value) {
  if (Array.isArray(value)) return value.map(withoutWebsite).filter((item) => item !== null);
  if (!value || typeof value !== "object") return value;
  const types = [value["@type"]].flat().filter(Boolean);
  if (types.some((type) => /(?:^|[/#])WebSite$/.test(type))) return null;
  if (Array.isArray(value["@graph"])) {
    const graph = withoutWebsite(value["@graph"]);
    if (!graph.length) return null;
    return { ...value, "@graph": graph };
  }
  return value;
}
function normalizeIdentityHead(html, { title, extra, privatePortal = false }) {
  const extraTags = [...extra.matchAll(/<(?:meta|link)\b[^>]*>/gi)].map((match) => attributes(match[0]));
  const managedMeta = /* @__PURE__ */ new Set([...ownedMeta, ...extraTags.map((attrs) => (attrs.name || attrs.property || "").toLowerCase())]);
  const hasManifest = extraTags.some((attrs) => attrs.rel === "manifest");
  return html.replace(/(<head\b[^>]*>)([\s\S]*?)(<\/head\s*>)/i, (_, open, head, close) => {
    const cleaned = head.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<title\b[^>]*>[\s\S]*?<\/title\s*>|<(?:meta|link)\b[^>]*>/gi, (tag) => {
      if (/^<title\b/i.test(tag)) return "";
      if (/^<(?:meta|link)\b/i.test(tag)) {
        const attrs = attributes(tag), key = (attrs.name || attrs.property || "").toLowerCase(), rels = (attrs.rel || "").toLowerCase().split(/\s+/);
        if (/^<meta\b/i.test(tag) && (managedMeta.has(key) || privatePortal && key === "robots")) return "";
        if (/^<link\b/i.test(tag) && (rels.includes("canonical") || rels.includes("icon") || hasManifest && rels.includes("manifest"))) return "";
        return tag;
      }
      if (/^<script\b/i.test(tag)) {
        const attrs = attributes(tag.slice(0, tag.indexOf(">") + 1));
        if (attrs.src && /^\/(?:seo-title|_superwin-brand)\.js(?:\?|$)/.test(attrs.src)) return "";
        if (attrs.type?.toLowerCase() !== "application/ld+json") return tag;
        try {
          const body = tag.slice(tag.indexOf(">") + 1, tag.toLowerCase().lastIndexOf("<\/script"));
          const original = JSON.parse(body), next = withoutWebsite(original);
          if (next === null || Array.isArray(next) && !next.length) return "";
          if (JSON.stringify(next) === JSON.stringify(original)) return tag;
          return '<script type="application/ld+json">' + JSON.stringify(next).replaceAll("<", "\\u003c") + "<\/script>";
        } catch {
          return tag;
        }
      }
      return tag;
    });
    const safeTitle = title.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    return open + cleaned + "<title>" + safeTitle + "</title>" + extra + close;
  });
}
async function identityResponse(response, options) {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.delete("content-encoding");
  headers.set("x-superwin-identity", "20261208-r3");
  if (options.privatePortal) {
    headers.set("x-robots-tag", "noindex, nofollow");
    headers.set("cache-control", "private, no-store");
  }
  return new Response(normalizeIdentityHead(await response.text(), options), { status: response.status, statusText: response.statusText, headers });
}

// repo/integrations/search/seo-edge.mjs
var CANONICAL = "https://superwinn.net/";
var ICON = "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";
var DESC = "Superwin games: browse the Player catalog, sign in securely, and manage your ETB account and deposit or withdrawal options.";
var ROBOTS = "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /operations\nSitemap: https://superwinn.net/sitemap.xml\n";
var SITEMAP = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://superwinn.net/</loc></url></urlset>';
var JSONLD = JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "Superwin", url: CANONICAL });
var MANIFEST = JSON.stringify({ name: "Superwin", short_name: "Superwin", description: DESC, start_url: "/", scope: "/", display: "browser", background_color: "#071321", theme_color: "#071321", icons: [{ src: "/favicon.png", sizes: "96x96", type: "image/png" }] });
var TITLE_JS = "(()=>{if(location.pathname!=='/')return;const title='Superwin';const apply=()=>{if(document.title!==title)document.title=title;};apply();const node=document.querySelector('title');if(node){const observer=new MutationObserver(()=>{apply();});observer.observe(node,{childList:true,characterData:true,subtree:true});}addEventListener('pageshow',apply,{passive:true});})();";
var escape = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function staticResponse(body, type, request) {
  return new Response(request.method === "HEAD" ? null : body, { status: 200, headers: { "content-type": type, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff", "access-control-allow-origin": "*" } });
}
var seo_edge_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (["/api/login", "/api/register", "/api/me", "/api/logout"].includes(url.pathname)) return installPortalBoundary(env.PLAYER, { portal: "player" }).fetch(request, env, ctx);
    if (!["GET", "HEAD"].includes(request.method)) {
      return env.PLAYER.fetch(new Request(CANONICAL + url.search, request));
    }
    if (url.pathname === "/favicon.png") {
      const bytes = Uint8Array.from(atob(ICON), (c) => c.charCodeAt(0));
      return staticResponse(bytes, "image/png", request);
    }
    if (url.pathname === "/seo-title.js") return staticResponse(TITLE_JS, "application/javascript; charset=utf-8", request);
    if (url.pathname === "/site.webmanifest") return staticResponse(MANIFEST, "application/manifest+json; charset=utf-8", request);
    if (url.pathname === "/robots.txt") return staticResponse(ROBOTS, "text/plain; charset=utf-8", request);
    if (url.pathname === "/sitemap.xml") return staticResponse(SITEMAP, "application/xml; charset=utf-8", request);
    if (url.pathname !== "/") return new Response("Not found", { status: 404 });
    const res = await env.PLAYER.fetch(new Request(CANONICAL + url.search, request));
    if (request.method === "HEAD" || res.status !== 200 || !/^text\/html/i.test(res.headers.get("content-type") || "")) return res;
    const extra = '<meta name="description" content="' + escape(DESC) + '"><link rel="canonical" href="' + CANONICAL + '"><link rel="icon" type="image/png" sizes="96x96" href="/favicon.png"><link rel="manifest" href="/site.webmanifest"><meta name="theme-color" content="#071321"><meta property="og:site_name" content="Superwin"><meta property="og:type" content="website"><meta property="og:title" content="Superwin"><meta property="og:description" content="' + escape(DESC) + '"><meta property="og:url" content="' + CANONICAL + '"><meta name="twitter:card" content="summary"><script type="application/ld+json">' + JSONLD + '<\/script><script src="/seo-title.js?v=20261208-r19" defer><\/script>';
    return identityResponse(res, { title: "Superwin", extra });
  }
};
export {
  seo_edge_default as default
};
