/**
 * server/static.ts
 *
 * Production static-asset middleware. Mounted in place of the Vite dev middleware when `NODE_ENV=production`.
 */

import express, { type Express } from "express";
import fs from "fs";
import path from "path";
export function serveStatic(app: Express) {
  const distPath = path.resolve(__dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  // Files under /assets carry a content hash in their name, so a browser can
  // keep them for good. Everything else keeps its name between versions and is
  // checked again after an hour; sw.js on every visit, or an old one lingers.
  app.use("/assets", express.static(path.join(distPath, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
  // A file from an earlier version: a plain 404, never the app's HTML.
  app.use("/assets", (_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(404).type("text/plain").end("Not found"); });
  // index: false so "/" goes through the branding step below too.
  app.use(express.static(distPath, {
    index: false,
    maxAge: "1h",
    setHeaders: (res, file) => { if (/(sw\.js|\.html)$/.test(file)) res.setHeader("Cache-Control", "no-cache"); },
  }));

  // Fall through to index.html, branded for a coach's white-label host.
  const indexHtml = fs.readFileSync(path.resolve(distPath, "index.html"), "utf-8");
  app.use("/{*path}", async (req, res) => {
    const { brandIndexHtml } = await import("./white-label");
    res.status(200).set({ "Content-Type": "text/html", "Cache-Control": "no-cache" }).end(await brandIndexHtml(indexHtml, req));
  });
}
