// express-server.ts
import express from "express";
import { createServer } from "node:http";
function createWalletExpressServer(application) {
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
      const result = await application.fetch(new Request(new URL(req.originalUrl, "http://wallet.internal"), init));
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
  const server = createServer(app);
  server.requestTimeout = 1e4;
  server.headersTimeout = 8e3;
  server.keepAliveTimeout = 5e3;
  return server;
}
export {
  createWalletExpressServer
};
