import {identityResponse} from './identity.mjs';
var CANONICAL = "https://superwinn.net/";
var ICON = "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";
const TITLE = "Superwinn.bet — Superwin";
var DESC = "Superwin casino games and support for deposits, withdrawals and accounts. 21+ Play responsibly. Betting can be addictive. Set limits and take breaks.";
const iconUrl = CANONICAL + "favicon.png";
var ROBOTS = "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /operations\nSitemap: https://superwinn.net/sitemap.xml\n";
var SITEMAP = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://superwinn.net/</loc></url></urlset>';
var JSONLD = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": CANONICAL + "#website", name: "Superwinn.bet",
      alternateName: ["Superwin", "Superwinn", "superwinn.net"], url: CANONICAL },
    { "@type": "Organization", "@id": CANONICAL + "#organization", name: "Superwin",
      alternateName: "Superwinn.bet", url: CANONICAL, logo: iconUrl,
      sameAs: ["https://t.me/SuperwinnNetOfficial"] }
  ]
});
var MANIFEST = JSON.stringify({ name: "Superwin", alternateName: "Superwinn.bet", short_name: "Superwin", description: DESC, start_url: "/", scope: "/", display: "browser", background_color: "#071321", theme_color: "#071321", icons: [{ src: "/favicon.png", sizes: "96x96", type: "image/png" }] });
var TITLE_JS = "(()=>{if(location.pathname!=='/')return;const title='Superwinn.bet — Superwin';const apply=()=>{if(document.title!==title)document.title=title;};apply();const node=document.querySelector('title');if(node){const observer=new MutationObserver(()=>{apply();});observer.observe(node,{childList:true,characterData:true,subtree:true});}addEventListener('pageshow',apply,{passive:true});})();";
var escape = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
function staticResponse(body, type, request) {
  return new Response(request.method === "HEAD" ? null : body, { status: 200, headers: { "content-type": type, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff", "access-control-allow-origin": "*" } });
}
var seo_edge_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!["GET", "HEAD"].includes(request.method)) {
      return env.PLAYER.fetch(new Request(CANONICAL + url.search, request));
    }
    if (["/favicon.png", "/favicon.ico", "/apple-touch-icon.png"].includes(url.pathname)) {
      const bytes = Uint8Array.from(atob(ICON), (c) => c.charCodeAt(0));
      if (url.pathname !== "/favicon.ico") return staticResponse(bytes, "image/png", request);
      // ICO supports an embedded PNG. Use the same square brand artwork.
      const ico = new Uint8Array(22 + bytes.length);
      const header = new DataView(ico.buffer);
      header.setUint16(2, 1, true);
      header.setUint16(4, 1, true);
      ico[6] = ico[7] = 96;
      header.setUint16(10, 1, true);
      header.setUint16(12, 32, true);
      header.setUint32(14, bytes.length, true);
      header.setUint32(18, 22, true);
      ico.set(bytes, 22);
      return staticResponse(ico, "image/x-icon", request);
    }
    if (url.pathname === "/seo-title.js") return staticResponse(TITLE_JS, "application/javascript; charset=utf-8", request);
    if (url.pathname === "/site.webmanifest") return staticResponse(MANIFEST, "application/manifest+json; charset=utf-8", request);
    if (url.pathname === "/robots.txt") return staticResponse(ROBOTS, "text/plain; charset=utf-8", request);
    if (url.pathname === "/sitemap.xml") return staticResponse(SITEMAP, "application/xml; charset=utf-8", request);
    if (url.pathname !== "/") return new Response("Not found", { status: 404 });
    const res = await env.PLAYER.fetch(new Request(CANONICAL + url.search, request));
    if (request.method === "HEAD" || res.status !== 200 || !/^text\/html/i.test(res.headers.get("content-type") || "")) return res;
    const extra = [
      '<meta name="description" content="' + escape(DESC) + '">',
      '<link rel="canonical" href="' + CANONICAL + '">',
      '<link rel="icon" type="image/png" sizes="96x96" href="/favicon.png">',
      '<link rel="shortcut icon" href="/favicon.ico">',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
      '<link rel="manifest" href="/site.webmanifest">',
      '<meta name="theme-color" content="#0b0e14">',
      '<meta property="og:site_name" content="Superwinn.bet">',
      '<meta property="og:type" content="website">',
      '<meta property="og:url" content="' + CANONICAL + '">',
      '<meta property="og:title" content="' + escape(TITLE) + '">',
      '<meta property="og:description" content="' + escape(DESC) + '">',
      '<meta property="og:image" content="' + iconUrl + '">',
      '<script type="application/ld+json">' + JSONLD + '</script>',
      '<script defer src="/seo-title.js?v=brand-20261214-r2"></script>'
    ].join('');
    return identityResponse(res, { title: TITLE, extra });
  }
};
export {
  seo_edge_default as default
};