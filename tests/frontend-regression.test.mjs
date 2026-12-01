// Isolated smoke tests. Never call production APIs, databases, or wallets.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

const portals = ["player", "agent", "admin"];
const read = (p) => readFileSync(path.join(process.cwd(), p), "utf8");

function startPortal(portal, pathname, startingToken = null, { respond, tier = "superadmin" } = {}) {
  const requests = [];
  const events = [];
  const popups = [];
  const listeners = {};
  const state = new Map();
  if (startingToken) state.set("superwin." + portal + ".token", startingToken);
  if (startingToken) state.set("superwin." + portal + ".tier", tier);

  const view = {
    innerHTML: "",
    addEventListener(name, callback) { listeners[name] = callback; },
  };
  const elements = new Map([
    ["view", view], ["who", { textContent: "" }], ["error", { textContent: "" }],
  ]);
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, { textContent: "", value: "" });
      return elements.get(id);
    },
    querySelectorAll() { return []; },
    createElement() { return { textContent: "" }; },
  };
  const sessionStorage = {
    getItem(key) { return state.has(key) ? state.get(key) : null; },
    setItem(key, value) { state.set(key, String(value)); },
    removeItem(key) { state.delete(key); },
  };
  const location = { pathname, href: pathname, host: "example.test", protocol: "https:" };
  const window = {
    open(url, target, features) {
      events.push({ action: "popup", url });
      const popup = { location: { href: url }, opener: {}, closed: false, close() { this.closed = true; } };
      popups.push(popup);
      return popup;
    },
    matchMedia() { return { matches: false }; },
  };
  class MockWebSocket { constructor(url) { this.url = url; } }
  class MockFormData {
    constructor(form) { this.values = Object.entries(form.fields || {}); }
    entries() { return this.values[Symbol.iterator](); }
  }
  async function fetch(url, options = {}) {
    requests.push({ url, options });
    events.push({ action: "fetch", url });
    const custom = respond ? await respond(url, options) : null;
    return {
      ok: !custom?.status || custom.status < 400,
      status: custom?.status || 200,
      async json() {
        if (custom) return custom.body;
        if (url === "/api/auth/login") return { token: "fresh-test-token", tier: "master" };
        if (url === "/api/v1/slotegrator/status") return integrationStatus();
        if (url.startsWith("/api/v1/slotegrator/games")) return catalogResponse(url);
        if (url === "/api/admin/casino" || url === "/api/player/casino") return { items: [] };
        return {
          username: "sample", balance: "0", house_balance: "0", players: 0,
          open_bets: 0, unread: 0, commission_total: "0", pending_withdrawals: 0,
        };
      },
    };
  }
  // The VM exercises portal behavior; the Canvas renderer has a separate test below.
  const source = read("apps/" + portal + "/src/boot.ts").replace(
    /^import \{ mountMultiHot5 \} from "\.\/games\/multi-hot-5\.canvas\.js";\r?\n/m,
    "",
  );
  runInNewContext(source, {
    document, sessionStorage, location, window, WebSocket: MockWebSocket,
    FormData: MockFormData, fetch, console, URL, URLSearchParams,
    navigator: { userAgent: "Desktop test browser" },
    mountMultiHot5() { return { destroy() {} }; },
  }, { filename: "apps/" + portal + "/src/boot.ts" });
  return {
    requests, events, popups, elements, view, listeners, location, sessionStorage,
    flush: () => new Promise((resolve) => setImmediate(resolve)),
  };
}

function integrationStatus(overrides = {}) {
  return {
    configured: false, syncing: false, target: 2000, imported: 0,
    last_synced: null, last_error: null, etb_enabled: false,
    missing_config: ["SLOTEGRATOR_BASE_URL", "SLOTEGRATOR_MERCHANT_ID", "SLOTEGRATOR_MERCHANT_KEY"],
    ...overrides,
  };
}

function catalogResponse(url, items = [], status = integrationStatus(), total = items.length) {
  const query = new URL(url, "https://example.test").searchParams;
  return {
    items, total, page: Number(query.get("page") || 1), per_page: 24,
    page_count: Math.max(1, Math.ceil(total / 24)), providers: [...new Set(items.map((item) => item.provider))], status,
  };
}

function clickTarget(selector, element) {
  return { id: element.id || "", closest: (query) => query === selector ? element : null };
}

const providerGame = {
  uuid: "fixture-demo-desktop", name: "Fixture & <game>", provider: "Fixture Provider",
  type: "Slots", image: "/api/v1/slotegrator/images/fixture.webp", is_mobile: false, demo_status: "unknown",
};

function demoResponses({ items = [providerGame], total = items.length, status = integrationStatus({ configured: true, imported: 7, missing_config: [] }), launch } = {}) {
  return async (url, options) => {
    if (url === "/api/v1/slotegrator/status") return { body: status };
    if (url.startsWith("/api/v1/slotegrator/games")) return { body: catalogResponse(url, items, status, total) };
    if (url === "/api/v1/slotegrator/launch-demo") {
      return launch ? launch(url, options) : { body: { url: "https://demo.example.test/launch?session=fixture" } };
    }
    if (url === "/api/v1/slotegrator/sync") return { status: 202, body: { ...status, syncing: true } };
    return null;
  };
}

for (const portal of portals) {
  test(portal + ": login uses scoped auth and redirects", async () => {
    const app = startPortal(portal, "/" + portal + "/login");
    await app.flush();
    assert.match(app.view.innerHTML, /data-action="login"/);
    const form = { dataset: { action: "login" }, fields: { username: "sample", password: "test-secret" } };
    let prevented = false;
    await app.listeners.submit({
      target: { closest: () => form },
      preventDefault() { prevented = true; },
    });
    assert.equal(prevented, true);
    const login = app.requests.find((request) => request.url === "/api/auth/login");
    assert.ok(login, "login API should be called");
    assert.equal(login.options.method, "POST");
    assert.deepEqual(JSON.parse(login.options.body), {
      username: "sample", password: "test-secret", portal,
    });
    assert.equal(app.sessionStorage.getItem("superwin." + portal + ".token"), "fresh-test-token");
    assert.equal(app.location.href, portal === "player" ? "/player" : "/" + portal + "/dashboard");
  });

  test(portal + ": dashboard sends bearer token to the correct API", async () => {
    const page = portal === "player" ? "/player" : "/" + portal + "/dashboard";
    const app = startPortal(portal, page, "existing-test-token");
    await app.flush();
    const dashboard = app.requests.filter((request) => request.url === "/api/" + portal + "/dashboard");
    assert.ok(dashboard.length >= 1, "dashboard API should be called");
    assert.ok(dashboard.every((request) => request.options.headers?.Authorization === "Bearer existing-test-token"),
      "dashboard requests must carry the scoped token");
    assert.match(app.view.innerHTML, /dashboard/i);
  });

  test(portal + ": navigation declarations and Vite base remain aligned", () => {
    const html = read("apps/" + portal + "/index.html");
    const routesSource = read("apps/" + portal + "/src/pages/routes.ts");
    const config = read("apps/" + portal + "/vite.config.ts");
    const routes = new Set([...routesSource.matchAll(/"\/(?:player|agent|admin)[^"]*"/g)].map(([s]) => s.slice(1, -1)));
    const hrefs = [...html.matchAll(/href="(\/(?:player|agent|admin)[^"]*)"/g)].map((match) => match[1]);
    assert.ok(hrefs.length >= 5, "portal should retain its navigation");
    for (const href of hrefs) {
      assert.ok(href.startsWith("/" + portal), "cross-portal navigation: " + href);
      assert.ok(routes.has(href), "missing route declaration: " + href);
    }
    assert.match(config, new RegExp("base:\\s*[\"']/" + portal + "/[\"']"));
  });
}

test("package manifests and lockfile match secure Vite/esbuild versions", () => {
  const lock = JSON.parse(read("package-lock.json"));
  const vite = lock.packages["node_modules/vite"];
  const esbuild = lock.packages["node_modules/esbuild"];
  assert.ok(vite && esbuild, "Vite and esbuild must be resolved in the lockfile");
  const [vm, vn, vp] = vite.version.split(".").map(Number);
  const [em, en] = esbuild.version.split(".").map(Number);
  assert.ok(vm > 6 || (vm === 6 && (vn > 4 || (vn === 4 && vp >= 5))),
    "Vite version below required baseline: " + vite.version);
  assert.ok(em > 0 || en >= 25, "esbuild version is vulnerable: " + esbuild.version);
  assert.match(vite.dependencies?.esbuild || "", /^\^0\.25\.0$|^\^0\.(2[6-9]|[3-9]\d)\./);
  for (const portal of portals) {
    const manifest = JSON.parse(read("apps/" + portal + "/package.json"));
    assert.equal(manifest.devDependencies.vite, "^6.4.5");
    assert.equal(lock.packages["apps/" + portal].devDependencies.vite, manifest.devDependencies.vite);
  }
});

test("local practice spin settles its UI without a wallet or provider request", async () => {
  const context = new Proxy({}, { get: (object, key) => object[key] ?? (() => {}) });
  const canvas = {
    style: {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {},
    getContext: () => context,
  };
  let clock = 0;
  const runtime = {
    document: {
      hidden: false, createElement: () => canvas,
      addEventListener() {}, removeEventListener() {},
    },
    window: {}, performance: { now: () => { clock += 1000; return clock; } },
    setInterval: () => 1, clearInterval() {}, setTimeout, clearTimeout,
    requestAnimationFrame(callback) { callback(); },
  };
  const source = read("apps/player/src/games/multi-hot-5.canvas.js")
    .replace(/^export function mountMultiHot5/m, "function mountMultiHot5");
  runInNewContext(source, runtime);
  const game = runtime.mountMultiHot5({ replaceChildren() {} });
  await game.spin();
  assert.equal(game.state.busy, false);
  assert.equal(game.state.win, 0);
  assert.equal(game.state.status, "VISUAL DEMO • NO PAYOUT");
  game.destroy();
});

test("empty provider catalog keeps local practice available and shows the real imported count", async () => {
  const app = startPortal("player", "/player/casino", "player-test-token");
  await app.flush();
  assert.match(app.view.innerHTML, /<output id="catalog-imported">0<\/output>/);
  assert.match(app.view.innerHTML, /id="catalog-target">2,000<\/span>/);
  assert.match(app.view.innerHTML, /href="\/player\/games\/multi-hot-5"/);
  assert.match(app.view.innerHTML, /API sugaya/);
  assert.doesNotMatch(app.view.innerHTML, /data-demo=/);
  assert.equal(app.requests.some(({ url, options }) => options.method === "POST"), false);
});

test("provider cards show cached data, escape text and keep every ETB button disabled", async () => {
  const app = startPortal("player", "/player/casino", "player-test-token", {
    respond: demoResponses({ items: [providerGame, { ...providerGame, uuid: "no-demo", demo_status: "unsupported", image: "https://aggregator.example.test/forbidden.jpg" }] }),
  });
  await app.flush();
  assert.match(app.view.innerHTML, /<output id="catalog-imported">7<\/output>/);
  assert.match(app.view.innerHTML, /Fixture &amp; &lt;game&gt;/);
  assert.match(app.view.innerHTML, /src="\/api\/v1\/slotegrator\/images\/fixture.webp"/);
  assert.doesNotMatch(app.view.innerHTML, /aggregator\.example\.test/);
  assert.match(app.view.innerHTML, /data-demo="no-demo"[^>]*disabled/);
  const etbButtons = [...app.view.innerHTML.matchAll(/<button\b([^>]*)>Play ETB/g)];
  assert.ok(etbButtons.length >= 3);
  assert.ok(etbButtons.every(([, attributes]) => /\bdisabled\b/.test(attributes)));
  assert.doesNotMatch(app.view.innerHTML, /name="(?:merchant_key|merchant_id|base_url)"/i);
});

test("desktop Play Demo uses the demo endpoint and never posts a wallet transaction", async () => {
  const app = startPortal("player", "/player/casino", "player-test-token", { respond: demoResponses() });
  await app.flush();
  const button = { dataset: { demo: providerGame.uuid, mobile: "0" }, disabled: false, textContent: "Play Demo" };
  await app.listeners.click({ target: clickTarget("[data-demo]", button) });
  const posts = app.requests.filter(({ options }) => options.method === "POST");
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "/api/v1/slotegrator/launch-demo");
  assert.equal(posts[0].options.headers.Authorization, "Bearer player-test-token");
  assert.deepEqual(JSON.parse(posts[0].options.body), { game_uuid: providerGame.uuid, device: "desktop", language: "en" });
  assert.equal(app.location.href, "https://demo.example.test/launch?session=fixture");
  assert.equal(app.popups.length, 0);
  assert.equal(button.disabled, false);
});

test("mobile Play Demo opens its tab before the launch request and closes it on provider failure", async () => {
  const app = startPortal("player", "/player/casino", "player-test-token", {
    respond: demoResponses({ launch: () => ({ status: 422, body: { detail: "Provider has no demo mode." } }) }),
  });
  await app.flush();
  const button = { dataset: { demo: providerGame.uuid, mobile: "1" }, disabled: false, textContent: "Play Demo" };
  await app.listeners.click({ target: clickTarget("[data-demo]", button) });
  const openIndex = app.events.findIndex(({ action }) => action === "popup");
  const requestIndex = app.events.findIndex(({ url }) => url === "/api/v1/slotegrator/launch-demo");
  assert.ok(openIndex >= 0 && openIndex < requestIndex);
  assert.equal(app.popups.length, 1);
  assert.equal(app.popups[0].opener, null);
  assert.equal(app.popups[0].closed, true);
  assert.equal(app.location.href, "/player/casino");
  assert.equal(app.elements.get("error").textContent, "Provider has no demo mode.");
  const launch = app.requests.find(({ url }) => url === "/api/v1/slotegrator/launch-demo");
  assert.equal(JSON.parse(launch.options.body).device, "mobile");
});

test("demo launch rejects a non-HTTPS destination without navigating", async () => {
  const app = startPortal("player", "/player/casino", "player-test-token", {
    respond: demoResponses({ launch: () => ({ body: { url: "javascript:alert('untrusted')" } }) }),
  });
  await app.flush();
  const button = { dataset: { demo: providerGame.uuid, mobile: "0" }, disabled: false, textContent: "Play Demo" };
  await app.listeners.click({ target: clickTarget("[data-demo]", button) });
  assert.equal(app.location.href, "/player/casino");
  assert.ok(app.elements.get("error").textContent);
});

test("catalog search resets pagination and preserves encoded query and provider values", async () => {
  const app = startPortal("player", "/player/casino", "player-test-token", {
    respond: demoResponses({ total: 60, status: integrationStatus({ configured: true, imported: 60, missing_config: [] }) }),
  });
  await app.flush();
  assert.match(app.view.innerHTML, /data-catalog-page="2"\s*>Next/);
  await app.listeners.click({ target: clickTarget("[data-catalog-page]", { dataset: { catalogPage: "2" }, disabled: false }) });
  const before = app.requests.filter(({ url }) => url.startsWith("/api/v1/slotegrator/games")).at(-1);
  assert.equal(new URL(before.url, "https://example.test").searchParams.get("page"), "2");
  const form = { dataset: { action: "catalog-search" }, fields: { q: "Gold & <coins>", provider: "Provider & Co" } };
  await app.listeners.submit({ target: { closest: () => form }, preventDefault() {} });
  const after = app.requests.filter(({ url }) => url.startsWith("/api/v1/slotegrator/games")).at(-1);
  const query = new URL(after.url, "https://example.test").searchParams;
  assert.equal(query.get("page"), "1");
  assert.equal(query.get("q"), "Gold & <coins>");
  assert.equal(query.get("provider"), "Provider & Co");
  assert.equal(query.get("per_page"), "24");
  assert.match(app.view.innerHTML, /value="Gold &amp; &lt;coins&gt;"/);
});

test("admin catalog synchronization posts only to the protected sync endpoint", async () => {
  const app = startPortal("admin", "/admin/casino", "admin-test-token", { respond: demoResponses(), tier: "superadmin" });
  await app.flush();
  assert.match(app.view.innerHTML, /id="catalog-sync"/);
  await app.listeners.click({ target: clickTarget("button", { id: "catalog-sync", disabled: false }) });
  const posts = app.requests.filter(({ options }) => options.method === "POST");
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "/api/v1/slotegrator/sync");
  assert.equal(posts[0].options.headers.Authorization, "Bearer admin-test-token");
});

test("admin import waits for credentials and stays unavailable to support staff", async () => {
  const unconfigured = startPortal("admin", "/admin/casino", "admin-test-token", { tier: "superadmin" });
  await unconfigured.flush();
  assert.match(unconfigured.view.innerHTML, /id="catalog-sync"[^>]*disabled/);
  assert.match(unconfigured.view.innerHTML, /<output id="catalog-imported">0<\/output>/);
  const support = startPortal("admin", "/admin/casino", "support-test-token", { respond: demoResponses(), tier: "support" });
  await support.flush();
  assert.doesNotMatch(support.view.innerHTML, /id="catalog-sync"/);
  assert.equal(support.requests.some(({ options }) => options.method === "POST"), false);
});
