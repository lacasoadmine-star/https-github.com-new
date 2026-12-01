// @ts-nocheck
import { mountMultiHot5 } from "./games/multi-hot-5.canvas.js";
const TOKEN_KEY = "superwin.player.token";
const catalogFilter = { page: 1, q: "", provider: "" };
let drawing = 0;

function catalogSummary(status = {}) {
  const imported = Number(status.imported) || 0;
  return `<div class="catalog-summary"><p class="eyebrow">SLOTEGRATOR · DEMO CATALOG</p><h2><output id="catalog-imported">${esc(imported.toLocaleString())}</output> / <span id="catalog-target">2,000</span> ciyaarood</h2><p>${status.syncing ? "Ciyaaraha waa la soo dejinayaa. Dib u cusboonaysii si aad u aragto tirada cusub." : status.configured ? "Ciyaaraha la soo dejiyey ayaa halkan ka muuqda. Demo wuxuu ku xiran yahay taageerada provider-ka." : "Ciyaaraha Slotegrator waxay sugayaan API-ga. Demo-ga Superwin ee hoose waad furi kartaa."}</p><span class="status-chip">Play ETB · API sugaya</span></div>`;
}

function localDemoCard() {
  return `<article class="practice-card"><div class="practice-art" aria-hidden="true">★ 7 ★</div><div><p class="eyebrow">SUPERWIN · LOCAL PRACTICE</p><h2>Multi Hot 5</h2><p>Demo muuqaal ah oo hadda la furi karo. Lacag lagama jaro wallet-ka.</p><div class="row"><a class="button-link" href="/player/games/multi-hot-5">Play Demo</a><button type="button" disabled title="API sugaya">Play ETB · API sugaya</button></div></div></article>`;
}

async function casinoCatalog() {
  try {
    const data = await api(`/api/v1/slotegrator/games?page=${catalogFilter.page}&per_page=24&q=${encodeURIComponent(catalogFilter.q)}&provider=${encodeURIComponent(catalogFilter.provider)}`);
    const status = data.status || {};
    const options = (data.providers || []).map((provider) => `<option value="${esc(provider)}" ${provider === catalogFilter.provider ? "selected" : ""}>${esc(provider)}</option>`).join("");
    const games = (data.items || []).map((game) => {
      const localImage = typeof game.image === "string" && /^\/api\/v1\/slotegrator\/images\/[a-zA-Z0-9._-]+$/.test(game.image);
      const disabled = !status.configured || game.demo_status === "unsupported";
      return `<article class="game-card">${localImage ? `<img src="${esc(game.image)}" alt="" loading="lazy" width="320" height="180">` : `<div class="game-art" aria-hidden="true">${esc(String(game.name || "G").slice(0, 1))}</div>`}<div class="game-details"><p class="eyebrow">${esc(game.provider)}</p><h3>${esc(game.name)}</h3><p>${esc(game.type)} · ${game.demo_status === "unsupported" ? "Demo lama taageero" : game.demo_status === "available" ? "Demo diyaar" : "Demo: isku day furitaanka"}</p><div class="game-actions"><button type="button" data-demo="${esc(game.uuid)}" data-mobile="${game.is_mobile ? "1" : "0"}" ${disabled ? "disabled" : ""}>Play Demo</button><button type="button" class="etb-pending" disabled title="API sugaya">Play ETB<span>API sugaya</span></button></div></div></article>`;
    }).join("");
    const current = Number(data.page) || 1;
    const pages = Math.max(1, Number(data.page_count) || 1);
    return `${catalogSummary(status)}${localDemoCard()}<section aria-labelledby="provider-games"><div class="catalog-heading"><div><p class="eyebrow">PROVIDER GAMES</p><h2 id="provider-games">Raadi ciyaar</h2></div><button type="button" id="catalog-refresh" class="secondary">Refresh</button></div><form data-action="catalog-search" class="catalog-filters"><label>Game name<input name="q" value="${esc(catalogFilter.q)}" placeholder="Raadi magaca ciyaarta" maxlength="120"></label><label>Provider<select name="provider"><option value="">All providers</option>${options}</select></label><button>Search</button></form><p class="catalog-note" role="status">${esc(Number(data.total) || 0)} ciyaarood ayaa ku habboon raadinta.${status.syncing ? " Soo dejintu way socotaa." : ""}</p>${games ? `<div class="game-grid">${games}</div>` : `<div class="catalog-empty"><h3>${status.imported ? "Ciyaar la waayey" : "Catalog-ku weli waa madhan yahay"}</h3><p>${status.imported ? "Beddel magaca ama provider-ka aad raadineyso." : "Marka API-ga Slotegrator la diyaariyo, admin-ku wuxuu soo dejin karaa ilaa 2,000 ciyaarood oo dhab ah."}</p></div>`}<div class="catalog-pagination"><button type="button" data-catalog-page="${current - 1}" ${current <= 1 ? "disabled" : ""}>Previous</button><span>Page ${current} / ${pages}</span><button type="button" data-catalog-page="${current + 1}" ${current >= pages ? "disabled" : ""}>Next</button></div>${status.last_error ? `<p class="error">${esc(status.last_error)}</p>` : ""}</section>`;
  } catch (err) {
    return `${localDemoCard()}<section class="catalog-empty"><h2>Catalog-ka lama soo qaadin</h2><p class="error">${esc(err.message)}</p><button type="button" id="catalog-refresh">Retry</button><p>Play ETB · API sugaya</p></section>`;
  }
}

async function demoDashboardCard() {
  try {
    const status = await api("/api/v1/slotegrator/status");
    return `<article class="card"><h2>Demo games</h2><p>${esc(Number(status.imported) || 0)} / 2,000 provider games</p><p>${status.configured ? "Slotegrator catalog" : "Slotegrator · API sugaya"}</p><a class="button-link" href="/player/casino">Open demo catalog</a></article>`;
  } catch (_error) {
    return `<article class="card"><h2>Demo games</h2><p>Play Demo · Play ETB API sugaya</p><a class="button-link" href="/player/casino">Open demo catalog</a></article>`;
  }
}

async function savedLocalCatalog() {
  try {
    const data = await api("/api/player/casino");
    const games = (data.items || []).map((game) => `<li>${esc(game.name)} · ${esc(game.kind)}</li>`).join("");
    return games ? `<details class="local-catalog"><summary>Existing local catalog</summary><ul>${games}</ul><p>Demo-ga la furi karo: <a href="/player/games/multi-hot-5">Multi Hot 5</a>. Play ETB · API sugaya.</p></details>` : "";
  } catch (_error) {
    return "";
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function headers() {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const base = { "Content-Type": "application/json" };
  if (token) base.Authorization = "Bearer " + token;
  return base;
}

async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 || response.status === 403) {
    if (response.status === 401) sessionStorage.removeItem(TOKEN_KEY);
    const message = typeof data.detail === "string" ? data.detail : "Request denied";
    if (response.status === 401 && location.pathname !== "/player/login") location.href = "/player/login";
    throw new Error(message);
  }
  if (!response.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : "Request failed");
  }
  return data;
}

function page() {
  const path = location.pathname.replace(/\/$/, "") || "/player";
  return path === "/player" ? "/player" : path;
}

function shell(title, inner) {
  return `<h1>${esc(title)}</h1><p id="error" class="error"></p>${inner}<ul id="live"></ul>`;
}

async function refreshWho() {
  const who = document.getElementById("who");
  if (!sessionStorage.getItem(TOKEN_KEY)) {
    who.textContent = "Guest";
    return;
  }
  try {
    const data = await api("/api/player/dashboard");
    who.textContent = `${data.username} · ${data.balance}`;
  } catch (_error) {
    who.textContent = "Guest";
  }
}

function connectLive() {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (!token || window.__superwinPlayerSocket) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${proto}://${location.host}/ws/player?token=${encodeURIComponent(token)}`);
  window.__superwinPlayerSocket = socket;
  socket.onmessage = (event) => {
    const list = document.getElementById("live");
    if (!list) return;
    const item = document.createElement("li");
    item.textContent = event.data;
    list.prepend(item);
  };
}

let activeGame = null;
async function draw() {
  const drawVersion = ++drawing;
  activeGame?.destroy(); activeGame = null;
  const view = document.getElementById("view");
  const current = page();
  document.querySelectorAll("nav a").forEach((link) => {
    link.setAttribute("aria-current", link.getAttribute("href") === current ? "page" : "false");
  });
  let html = "";
  if (current === "/player/login") {
    html = shell("Player login", `<form data-action="login"><label>Username<input name="username" autocomplete="username"></label><label>Password<input name="password" type="password" autocomplete="current-password"></label><button>Enter Superwin</button></form><p>Demo account: player / play123</p>`);
  } else if (current === "/player/register") {
    html = shell("Create player", `<form data-action="register"><label>Username<input name="username"></label><label>Email<input name="email"></label><label>Password<input name="password" type="password"></label><button>Register</button></form>`);
  } else if (!sessionStorage.getItem(TOKEN_KEY)) {
    html = shell("Sign in required", `<p><a href="/player/login">Open the player login</a></p>`);
  } else if (current === "/player") {
    const data = await api("/api/player/dashboard");
    html = shell("Player dashboard", `<div class="cards"><article class="card"><h2>Balance</h2><p id="balance">${esc(data.balance)}</p></article><article class="card"><h2>Open bets</h2><p>${esc(data.open_bets)}</p></article><article class="card"><h2>Unread</h2><p>${esc(data.unread)}</p></article>${await demoDashboardCard()}</div>`);
  } else if (current === "/player/sports" || current === "/player/live") {
    const data = await api(current === "/player/live" ? "/api/player/sports?live=true" : "/api/player/sports?live=false");
    const rows = data.items.map((item) => `<tr><td>${esc(item.name)}</td><td>${esc(item.league)}</td><td><button class="odds" data-bet="${item.id}" data-selection="home">${esc(item.odds.home)}</button> <button class="odds" data-bet="${item.id}" data-selection="away">${esc(item.odds.away)}</button> <button class="odds" data-bet="${item.id}" data-selection="draw">${esc(item.odds.draw)}</button></td></tr>`).join("");
    html = shell(current === "/player/live" ? "Live board" : "Sports", `<label>Stake<input id="stake" value="10"></label><table><tr><th>Event</th><th>League</th><th>Home / Away / Draw</th></tr>${rows}</table>`);
  } else if (current === "/player/bets") {
    const data = await api("/api/player/bets");
    const sports = data.sports.map((row) => `<tr><td>${esc(row.selection)}</td><td>${esc(row.stake)}</td><td>${esc(row.odds)}</td><td>${esc(row.status)}</td></tr>`).join("");
    const casino = data.casino.map((row) => `<tr><td>${esc(row.game)}</td><td>${esc(row.stake)}</td><td>${esc(row.payout)}</td></tr>`).join("");
    html = shell("My bets", `<h2>Sports</h2><table>${sports}</table><h2>Casino</h2><table>${casino}</table>`);
  } else if (current === "/player/games/multi-hot-5") {
    html = shell("Multi Hot 5 · Superwin practice", `<p>Demo muuqaal ah · lacag lagama jaro wallet-ka.</p><div id="multi-hot-5-root"></div><p><a href="/player/casino">Back to demo catalog</a></p>`);
  } else if (current === "/player/casino") {
    view.innerHTML = shell("Casino demos", `${localDemoCard()}<p role="status">Catalog-ka waa la soo qaadayaa…</p>`);
    const [catalog, local] = await Promise.all([casinoCatalog(), savedLocalCatalog()]);
    html = shell("Casino demos", catalog + local);
  } else if (current === "/player/wallet") {
    const data = await api("/api/player/wallet");
    const rows = data.items.map((row) => `<tr><td>${esc(row.direction)}</td><td>${esc(row.reason)}</td><td>${esc(row.amount)}</td></tr>`).join("");
    html = shell("Wallet", `<p id="balance">${esc(data.balance)}</p><table>${rows}</table>`);
  } else if (current === "/player/deposit") {
    html = shell("Deposit", `<p>Send ETB to Telebirr <strong>0999999138</strong>, then enter the receipt reference.</p><form data-action="deposit"><label>Amount<input name="amount" value="100"></label><label>Transaction reference<input name="client_reference" autocomplete="off"></label><button>Verify deposit</button></form><p id="balance"></p>`);
  } else if (current === "/player/withdraw") {
    html = shell("Withdraw", `<form data-action="withdraw"><label>Amount<input name="amount" value="25"></label><button>Request withdrawal</button></form><p id="balance"></p>`);
  } else if (current === "/player/history") {
    const data = await api("/api/player/history");
    const deposits = data.deposits.map((row) => `<li>${esc(row.amount)} ${esc(row.reference)}</li>`).join("");
    const withdrawals = data.withdrawals.map((row) => `<li>${esc(row.amount)} ${esc(row.status)}</li>`).join("");
    html = shell("History", `<h2>Deposits</h2><ul>${deposits}</ul><h2>Withdrawals</h2><ul>${withdrawals}</ul>`);
  } else if (current === "/player/notifications") {
    const data = await api("/api/player/notifications");
    const items = data.items.map((row) => `<li>${esc(row.title)} — ${esc(row.body)}</li>`).join("");
    html = shell("Notifications", `<button id="mark-read">Mark read</button><ul>${items}</ul>`);
  } else if (current === "/player/profile") {
    const data = await api("/api/player/profile");
    html = shell("Profile", `<form data-action="profile"><label>Email<input name="email" value="${esc(data.email)}"></label><button>Save</button></form><p><button id="logout" type="button">Log out</button></p>`);
  } else {
    html = shell("Superwin", `<p>This page is not on the player board.</p>`);
  }
  if (drawVersion !== drawing) return;
  view.innerHTML = html;
  if (current === "/player/games/multi-hot-5" && sessionStorage.getItem(TOKEN_KEY)) {
    activeGame = mountMultiHot5(document.getElementById("multi-hot-5-root"));
  }
  connectLive();
}

document.getElementById("view").addEventListener("submit", async (event) => {
  const form = event.target.closest("form");
  if (!form) return;
  event.preventDefault();
  const body = Object.fromEntries(new FormData(form).entries());
  const error = document.getElementById("error");
  try {
    if (form.dataset.action === "catalog-search") {
      catalogFilter.q = String(body.q || "").trim();
      catalogFilter.provider = String(body.provider || "");
      catalogFilter.page = 1;
      await draw();
      return;
    }
    if (form.dataset.action === "login") {
      const data = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ ...body, portal: "player" }) });
      sessionStorage.setItem(TOKEN_KEY, data.token);
      location.href = "/player";
      return;
    }
    if (form.dataset.action === "register") {
      await api("/api/auth/register", { method: "POST", body: JSON.stringify(body) });
      location.href = "/player/login";
      return;
    }
    if (form.dataset.action === "deposit") {
      const data = await api("/api/player/deposit", { method: "POST", body: JSON.stringify({ amount: body.amount, client_reference: body.client_reference, channel: body.client_reference ? "telebirr" : "local" }) });
      document.getElementById("balance").textContent = data.balance;
    }
    if (form.dataset.action === "withdraw") {
      const data = await api("/api/player/withdraw", { method: "POST", body: JSON.stringify({ amount: body.amount }) });
      document.getElementById("balance").textContent = data.balance + " " + data.status;
    }
    if (form.dataset.action === "profile") {
      await api("/api/player/profile", { method: "POST", body: JSON.stringify({ email: body.email }) });
    }
    await refreshWho();
  } catch (err) {
    error.textContent = err.message;
  }
});

document.getElementById("view").addEventListener("click", async (event) => {
  const error = document.getElementById("error");
  try {
    const bet = event.target.closest("[data-bet]");
    if (bet) {
      const stake = document.getElementById("stake").value;
      const data = await api("/api/player/sports/bets", { method: "POST", body: JSON.stringify({ event_id: Number(bet.dataset.bet), selection: bet.dataset.selection, stake }) });
      error.textContent = "Bet accepted. Balance " + data.balance;
      await refreshWho();
    }
    const demo = event.target.closest("[data-demo]");
    if (demo && !demo.disabled) {
      demo.disabled = true;
      const oldLabel = demo.textContent;
      demo.textContent = "Opening demo…";
      let popup = null;
      try {
        const mobile = demo.dataset.mobile === "1" || Boolean(window.matchMedia?.("(max-width: 700px)").matches);
        if (mobile) {
          popup = window.open("about:blank", "_blank");
          if (!popup) throw new Error("Oggolow pop-ups si demo-gu tab cusub ugu furmo.");
          popup.opener = null;
        }
        const data = await api("/api/v1/slotegrator/launch-demo", { method: "POST", body: JSON.stringify({ game_uuid: demo.dataset.demo, device: mobile ? "mobile" : "desktop", language: "en" }) });
        const url = new URL(data.url);
        if (url.protocol !== "https:" || url.username || url.password) throw new Error("Demo URL-ga lama aqoonsan.");
        if (popup) {
          popup.location.href = url.href;
          error.textContent = "Demo-ga wuxuu ku furmay tab cusub.";
        } else {
          location.href = url.href;
        }
      } catch (err) {
        popup?.close();
        throw err;
      } finally {
        demo.disabled = false;
        demo.textContent = oldLabel;
      }
      return;
    }
    const catalogPage = event.target.closest("[data-catalog-page]");
    if (catalogPage && !catalogPage.disabled) {
      catalogFilter.page = Math.max(1, Number(catalogPage.dataset.catalogPage) || 1);
      await draw();
      return;
    }
    if (event.target.id === "catalog-refresh") {
      await draw();
      return;
    }
    if (event.target.id === "mark-read") {
      await api("/api/player/notifications/read", { method: "POST" });
      await draw();
    }
    if (event.target.id === "logout") {
      sessionStorage.removeItem(TOKEN_KEY);
      location.href = "/player/login";
    }
  } catch (err) {
    const currentError = document.getElementById("error");
    if (currentError) currentError.textContent = err.message;
  }
});

draw().then(refreshWho).catch((err) => {
  document.getElementById("view").innerHTML = shell("Superwin", `<p class="error">${esc(err.message)}</p>`);
});
