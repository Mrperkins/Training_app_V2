import { defineConfig, mergeConfig } from "vite";
import path from "node:path";
import fs from "node:fs";
import normal from "./vite.config";

const base = process.env.PAGES_BASE || "/Training_app_V2/";
const publicDir = path.resolve(import.meta.dirname, "client/public");
const assetNames = fs.readdirSync(publicDir, { withFileTypes: true })
  .filter(e => !["sw.js", "manifest.json"].includes(e.name))
  .map(e => e.name + (e.isDirectory() ? "/" : ""));
export default defineConfig(mergeConfig(normal, {
  base,
  plugins: [{
    name: "preview-public-asset-paths",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      if (!/\/(client\/src|shared)\//.test(id) || !/\.(tsx?|jsx?|css)$/.test(id)) return;
      return code.replace(/(["'`(])\/(?!\/)/g, (match, prefix, offset) => {
        const rest = code.slice(offset + match.length);
        return assetNames.some(n => rest.startsWith(n) && (n.endsWith("/") || /["'`?#)]/.test(rest[n.length] || "")))
          ? prefix + base : match;
      });
    },
  }],
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/preview"),
    emptyOutDir: true,
    rollupOptions: { input: path.resolve(import.meta.dirname, "client/preview.html") },
  },
}));
