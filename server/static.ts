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

  // index: false so "/" goes through the branding step below too.
  app.use(express.static(distPath, { index: false }));

  // Fall through to index.html, branded for a coach's white-label host.
  const indexHtml = fs.readFileSync(path.resolve(distPath, "index.html"), "utf-8");
  app.use("/{*path}", async (req, res) => {
    const { brandIndexHtml } = await import("./white-label");
    res.status(200).set({ "Content-Type": "text/html" }).end(await brandIndexHtml(indexHtml, req));
  });
}
