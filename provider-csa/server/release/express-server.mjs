// wallet-window.mjs
var WALLET_WAIT_MS = 60 * 60 * 1e3;
function walletServer(server) {
  server.requestTimeout = 1e4;
  server.headersTimeout = 1e4;
  server.keepAliveTimeout = 5e3;
  server.setTimeout(WALLET_WAIT_MS);
  return server;
}

// provider-delivery.mjs
import { createHash as createHash2 } from "node:crypto";

// contract.mjs
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
var MAX_BODY_BYTES = 64 * 1024;
var CALLBACK_PATH = "/api/csa/wallet";
var CsaWalletError = class extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
};
var fail = (code, status) => {
  throw new CsaWalletError(code, status);
};
var string = (value, max = 256) => typeof value === "string" && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
function validateMessage(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !["balance", "debit", "credit"].includes(value.type)) fail("INVALID_CALLBACK");
  if (typeof value.player_id !== "string" || !/^[A-Za-z0-9_.@-]{1,64}$/.test(value.player_id) || value.currency !== "ETB") fail("INVALID_PLAYER_OR_CURRENCY");
  const message = { type: value.type, player_id: value.player_id, currency: "ETB" };
  if (value.type === "balance") return Object.freeze(message);
  if (!string(value.transaction_id) || !Number.isSafeInteger(value.amount) || value.amount < 0 || value.rollback !== void 0 && typeof value.rollback !== "boolean") fail("INVALID_MOVEMENT");
  Object.assign(message, { transaction_id: value.transaction_id, amount: value.amount, rollback: value.rollback ?? false });
  for (const key of ["reason", "round_id", "game_id"]) {
    if (value[key] !== void 0 && value[key] !== null && !(key === "reason" && value[key] === "") && !string(value[key], key === "reason" ? 1024 : 256)) fail("INVALID_MOVEMENT_METADATA");
    message[key] = value[key] ?? null;
  }
  return Object.freeze(message);
}
function constantEqual(left, right) {
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
function verifySignature(headers, rawBody, { keyId, secret, now = Date.now } = {}) {
  if (typeof keyId !== "string" || !keyId || typeof secret !== "string" || !secret) return false;
  const suppliedKey = headers.get("X-CSA-Key-Id") ?? "", timestamp = headers.get("X-CSA-Timestamp") ?? "", signature = headers.get("X-CSA-Signature") ?? "";
  if (!constantEqual(suppliedKey, keyId) || !/^\d{1,12}$/.test(timestamp) || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(now() / 1e3 - seconds) > 60) return false;
  const expected = createHmac("sha256", secret).update(timestamp + ".").update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}
async function readBody(request, limit = MAX_BODY_BYTES) {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) fail("BODY_TOO_LARGE", 413);
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader(), chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      bytes += item.value.byteLength;
      if (bytes > limit) {
        await reader.cancel().catch(() => {
        });
        fail("BODY_TOO_LARGE", 413);
      }
      chunks.push(Buffer.from(item.value));
    }
    return Buffer.concat(chunks, bytes);
  } finally {
    reader.releaseLock();
  }
}
var response = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", "x-content-type-options": "nosniff" }
});

// route-contract.mjs
var OFFICIAL_CALLBACK_ACTIONS = Object.freeze({
  "/api/wallet/callback/debit": "debit",
  "/api/wallet/callback/credit": "credit",
  "/api/wallet/callback/rollback": "rollback",
  "/api/wallet/callback/cancel": "rollback"
});
var OFFICIAL_CLIENT_PATHS = Object.freeze(["/api/wallet/balance", "/api/wallet/status"]);
var officialCallback = (path) => Object.hasOwn(OFFICIAL_CALLBACK_ACTIONS, path);

// official-contract.mjs
var text = (v, max = 256) => typeof v === "string" && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
function officialMovement(value, expected) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("INVALID_CALLBACK");
  const allowed = ["action", "userId", "currency", "amount", "transactionId", "roundId", "originalTransactionId", "gameId", "reason"];
  if (Object.keys(value).some((k) => !allowed.includes(k))) fail("UNKNOWN_CALLBACK_FIELD");
  const action = value.action === "cancel" ? "rollback" : value.action;
  if (action !== expected) fail("CALLBACK_ACTION_MISMATCH");
  if (!Number.isSafeInteger(value.amount) || value.amount <= 0) fail("INVALID_AMOUNT");
  if (!text(value.roundId) || !text(value.transactionId)) fail("TRANSACTION_AND_ROUND_REQUIRED");
  if (action === "rollback" && (!text(value.originalTransactionId) || value.originalTransactionId === value.transactionId)) fail("ORIGINAL_TRANSACTION_REQUIRED");
  if (action !== "rollback" && value.originalTransactionId !== void 0) fail("UNEXPECTED_ORIGINAL_TRANSACTION");
  const normalized = validateMessage({ type: action === "rollback" ? "debit" : action, player_id: value.userId, currency: value.currency, amount: value.amount, transaction_id: value.transactionId, round_id: value.roundId, game_id: value.gameId, reason: value.reason, rollback: action === "rollback" });
  return { message: action === "rollback" ? { ...normalized, type: "rollback" } : normalized, options: { strict: true, ...action === "rollback" ? { originalTransactionId: value.originalTransactionId } : {} } };
}

// provider-audit.mjs
var auditSQL = `
 WITH receipts AS MATERIALIZED (
  SELECT user_id,movement_type,amount_minor,transfer_id,balance_before,balance_after
  FROM sw_csa.transactions
  WHERE account_id=$1 AND currency='ETB' AND movement_type=$2
    AND result_status='OK' AND rollback=false AND amount_minor>0
    AND created_at>=now()-interval '24 hours' AND created_at<=now()
  ORDER BY created_at DESC LIMIT 5000
 ), checked AS (
  SELECT x.*, CASE WHEN movement_type='credit' THEN amount_minor ELSE -amount_minor END AS delta,
     t.amount AS posted, t.sender,t.recipient,t.kind
  FROM receipts x LEFT JOIN sw_rebuild.transfers t ON t.id=x.transfer_id
 )
 SELECT count(*)::int AS checked,
  count(*) FILTER (WHERE posted IS DISTINCT FROM amount_minor
   OR kind IS DISTINCT FROM CASE WHEN delta>0 THEN 'win' ELSE 'bet' END
   OR sender IS DISTINCT FROM CASE WHEN delta>0 THEN 'house' ELSE user_id END
   OR recipient IS DISTINCT FROM CASE WHEN delta>0 THEN user_id ELSE 'house' END
   OR (balance_before IS NOT NULL AND balance_after-balance_before<>delta)
   OR NOT EXISTS (SELECT 1 FROM sw_rebuild.ledger l
     WHERE l.transfer_id=x.transfer_id AND l.wallet_id=x.user_id AND l.delta=x.delta)
   OR NOT EXISTS (SELECT 1 FROM sw_rebuild.ledger l
     WHERE l.transfer_id=x.transfer_id AND l.wallet_id='house' AND l.delta=-x.delta)
  )::int AS inconsistent
 FROM checked x`;
async function auditProviderReceipts(createPool, account, log = (event) => console.info(JSON.stringify(event))) {
  let pool, c;
  try {
    pool = createPool();
    c = await pool.connect();
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await c.query("SET LOCAL statement_timeout='2000ms'; SET LOCAL lock_timeout='150ms'; SET LOCAL jit=off");
    const result = { event: "csa_receipt_audit", maxPerKind: 5e3, hours: 24 };
    for (const kind of ["credit", "debit"]) result[kind] = (await c.query(auditSQL, [account, kind])).rows[0];
    const guards = await c.query(`SELECT count(*)::int AS n FROM pg_catalog.pg_trigger
    WHERE tgrelid IN ('sw_csa.transactions'::regclass,'sw_csa.ledger_entries'::regclass,'sw_rebuild.ledger'::regclass)
    AND tgname='csa_immutable_financial_record' AND tgenabled IN ('O','A')
    AND tgfoid=to_regprocedure('sw_csa.immutable_financial_record()') AND (tgtype & 58)=58`);
    result.immutableGuards = guards.rows[0].n;
    await c.query("COMMIT");
    log(result);
  } catch (e) {
    if (c) await c.query("ROLLBACK").catch(() => {
    });
    log({ event: "csa_receipt_audit_unavailable", code: /^[A-Z0-9]{5}$/.test(e.code) ? e.code : "UNKNOWN" });
  } finally {
    c?.release();
    if (pool) await pool.end().catch(() => {
    });
  }
}

// provider-delivery.mjs
import pg from "pg";
var deliveryHeaders = /* @__PURE__ */ new Set(["content-length", "x-csa-timestamp", "x-csa-signature", "cf-ray", "x-railway-request-id", "traceparent", "tracestate"]);
function parseCallback(raw) {
  let text2, payload;
  try {
    text2 = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    payload = JSON.parse(text2);
  } catch {
    fail("INVALID_JSON");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) fail("INVALID_CALLBACK");
  let depth = 0, amountLiteral;
  const fields = /* @__PURE__ */ new Set();
  for (let i = 0; i < text2.length; i++) {
    const c = text2[i];
    if (c === "{" || c === "[") {
      depth++;
      continue;
    }
    if (c === "}" || c === "]") {
      depth--;
      continue;
    }
    if (c !== '"') continue;
    const start = i++;
    while (i < text2.length && text2[i] !== '"') {
      if (text2[i] === "\\") i++;
      i++;
    }
    if (depth !== 1) continue;
    let j = i + 1;
    while (j < text2.length && /\s/.test(text2[j])) j++;
    if (text2[j] !== ":") continue;
    const key = JSON.parse(text2.slice(start, i + 1));
    if (fields.has(key)) fail("AMBIGUOUS_CALLBACK_FIELD");
    fields.add(key);
    if (key === "amount") amountLiteral = /^\s*(-?)(\d+)(?:\.(\d+))?(?:[Ee]([+-]?\d+))?\s*[,}]/.exec(text2.slice(j + 1));
  }
  if (!fields.has("amount")) return payload;
  if (!amountLiteral || !Number.isSafeInteger(payload.amount) || payload.amount < 0) fail("INVALID_AMOUNT");
  const [, sign, whole, fraction = "", exponent = "0"] = amountLiteral;
  const digits = (whole + fraction).replace(/^0+/, "");
  if (!digits) return payload;
  const significant = digits.replace(/0+$/, "");
  const power = Number(exponent) - fraction.length + digits.length - significant.length;
  if (sign || power < 0 || power > 15 || significant + "0".repeat(power) !== String(payload.amount)) fail("INVALID_AMOUNT");
  return payload;
}
function movementIdentity(request, payload) {
  const context = [request.url, [...request.headers].filter(([key]) => !deliveryHeaders.has(key))];
  const identity = Object.fromEntries(Object.keys(payload).filter((key) => key !== "timestamp").sort().map((key) => [key, payload[key]]));
  return createHash2("sha256").update(JSON.stringify(context)).update("\0").update(JSON.stringify(identity)).digest("hex");
}
async function captureResponse(response2) {
  return { body: response2.body ? new Uint8Array(await response2.arrayBuffer()) : null, status: response2.status, statusText: response2.statusText, headers: response2.headers };
}
function providerDelivery(application, env = process.env) {
  const active = /* @__PURE__ */ new Map();
  if (env === process.env && env.CSA_KEY_ID && env.DATABASE_URL) {
    const createPool = () => new pg.Pool({ connectionString: env.DATABASE_URL, max: 1, connectionTimeoutMillis: 1500, idleTimeoutMillis: 1e3 });
    setTimeout(() => void auditProviderReceipts(createPool, env.CSA_KEY_ID), 2e4).unref();
  }
  return async (request) => {
    const path = new URL(request.url).pathname, strict = officialCallback(path);
    const poll = path === "/api/csa/settlement-status" && !!application.creditInbox;
    if (poll && request.method !== "POST") return response({ status: "UNVERIFIED" }, 405);
    if (path !== CALLBACK_PATH && !strict && !poll) return application.fetch(request);
    const refuse = (error, status) => poll ? response({ status: "UNVERIFIED" }, status) : strict ? response({ status: "ERROR", error }, status) : response({ status: "ERROR" });
    if (request.method !== "POST") return refuse("METHOD_NOT_ALLOWED", 405);
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) return refuse("JSON_REQUIRED", 400);
    let payload, raw, debit;
    try {
      raw = await readBody(request);
      if (!verifySignature(request.headers, raw, { keyId: env.CSA_KEY_ID, secret: env.CSA_SECRET })) fail("INVALID_SIGNATURE", 401);
      payload = parseCallback(raw);
      if (!strict && !poll) {
        const message = validateMessage(payload);
        if (message.type === "debit") debit = message;
      } else if (application.creditInbox && path === "/api/wallet/callback/debit") {
        debit = officialMovement(payload, "debit").message;
      }
    } catch (error) {
      return error instanceof CsaWalletError ? refuse(error.code, error.status) : refuse("WALLET_UNAVAILABLE", 503);
    }
    if (application.creditInbox && (poll || path === "/api/wallet/callback/credit" || !strict && payload.type === "credit" && !payload.rollback && payload.amount > 0)) {
      return application.creditInbox.accept(request, payload, raw, { poll, strict });
    }
    const deliver = () => {
      const work2 = application.fetch(new Request(request, { body: new Uint8Array(raw) }));
      if (debit) application.creditInbox?.trackDebit(debit, work2);
      return work2;
    };
    if (strict || payload.type === "balance") return deliver();
    const key = movementIdentity(request, payload);
    let work = active.get(key);
    if (!work) {
      if (active.size >= 4096) return deliver();
      work = Promise.resolve().then(deliver).then(captureResponse);
      active.set(key, work);
      const clear = () => active.delete(key);
      work.then(clear, clear);
    }
    const reply = await work;
    return new Response(reply.body, reply);
  };
}

// express-server.ts
import express from "express";
import { createServer } from "node:http";
function createWalletExpressServer(application, env = process.env) {
  const deliver = providerDelivery(application, env);
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", false);
  app.use(express.raw({ type: () => true, limit: 64 * 1024, inflate: false }));
  app.use(async (req, res, next) => {
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) if (value !== void 0) headers.set(name, Array.isArray(value) ? value.join(",") : value);
      const init = { method: req.method, headers };
      if (!["GET", "HEAD"].includes(req.method)) init.body = new Uint8Array(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)).buffer;
      const result = await deliver(new Request(new URL(req.originalUrl, "http://wallet.internal"), init));
      res.status(result.status);
      for (const [name, value] of result.headers) res.setHeader(name, value);
      if (req.method === "HEAD") res.end();
      else res.end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      next(error);
    }
  });
  app.use((error, req, res, _next) => {
    if (res.headersSent) {
      res.end();
      return;
    }
    const legacy = req.path === "/api/csa/wallet", status = error.type === "entity.too.large" ? 413 : error.status === 415 ? 415 : 503;
    res.status(legacy ? 200 : status).set("Cache-Control", "private, no-store").json(legacy ? { status: "ERROR" } : { status: "ERROR", error: status === 413 ? "BODY_TOO_LARGE" : status === 415 ? "CONTENT_ENCODING_NOT_SUPPORTED" : "WALLET_UNAVAILABLE" });
  });
  return walletServer(createServer(app));
}
export {
  createWalletExpressServer
};
