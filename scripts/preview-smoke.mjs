#!/usr/bin/env node
/**
 * Smoke test for the static GitHub Pages preview: open every route in
 * client/src/App.tsx as athlete, coach and affiliate, and fail if any of them
 * lands on the error screen ("Something went wrong").
 *
 * The preview answers /api/* from fixtures (client/src/preview/api.ts). When a
 * fixture drifts from the real response shape (e.g. `/api/buddies` returned
 * `[]` instead of `{ buddies, … }`), whole screens crash for anyone looking at
 * the preview. This catches that before it is deployed.
 *
 * Usage: node scripts/preview-smoke.mjs [distDir=dist/preview] [base=/Training_app_V2/]
 *        CHROME_PATH=/usr/bin/google-chrome to use an installed Chrome.
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { chromium } from "@playwright/test";

const dist = process.argv[2] ?? "dist/preview";
const base = process.argv[3] ?? "/Training_app_V2/";
const ROLES = ["athlete", "coach", "affiliate"];
const WAIT_MS = Number(process.env.PREVIEW_SMOKE_WAIT_MS ?? 1300);

const app = await readFile("client/src/App.tsx", "utf8");
const routes = [...new Set([...app.matchAll(/path="([^"]+)"/g)].map(m => m[1]))]
  .filter(r => r.startsWith("/"))
  .map(r => r.replace(/:(token|slug)\??/g, "demo").replace(/:[A-Za-z]+\??/g, "1"));
if (routes.length < 20) throw new Error(`only ${routes.length} routes found in App.tsx; the route pattern changed`);

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (!path.startsWith(base)) { res.writeHead(404).end(); return; }
  let file = normalize(join(dist, path.slice(base.length)));
  if (!file.startsWith(normalize(dist))) { res.writeHead(403).end(); return; }
  try { if ((await stat(file)).isDirectory()) file = join(file, "index.html"); } catch { file = join(dist, "index.html"); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {});
const failures = [];
await Promise.all(ROLES.map(async role => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(r => sessionStorage.setItem("aithos-pages-preview-v1:role", r), role);
  // The preview is offline by design; don't wait on fonts or third parties.
  await ctx.route(url => !url.href.startsWith(origin), r => r.abort());
  const page = await ctx.newPage();
  let n = 0;
  for (const route of routes) {
    n++;
    // A query string forces a full reload: a hash-only change keeps the error screen from the previous route.
    await page.goto(`${origin}${base}?r=${n}#${route}`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForTimeout(WAIT_MS);
    const crash = page.getByText("Something went wrong").first();
    if (await crash.isVisible().catch(() => false)) {
      const text = await page.locator("body").innerText().catch(() => "");
      const detail = text.split("\n").map(s => s.trim()).find(l => /undefined|null|not a function|not an object|Cannot read|not iterable/i.test(l)) ?? "";
      failures.push({ role, route, detail });
    }
  }
  await ctx.close();
}));
await browser.close();
server.close();

const checked = routes.length * ROLES.length;
if (failures.length) {
  console.error(`Preview smoke: ${failures.length} of ${checked} role × route views crashed:`);
  for (const f of failures) console.error(`  ${f.role.padEnd(9)} ${f.route.padEnd(32)} ${f.detail}`);
  process.exit(1);
}
console.log(`Preview smoke: ${checked} role × route views (${routes.length} routes × ${ROLES.join("/")}) rendered without the error screen.`);
