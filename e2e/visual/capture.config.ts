/**
 * Before/after screen capture (not a gate): runs `p2-screens.capture.ts`
 * against whichever build E2E_BASE_URL points at, writing PNGs and a
 * measurements file to E2E_EVIDENCE. Used to close P2 (2026-12-14): the
 * pre-P2 build (`618ad70`) and current `main` were captured with the same
 * seeded athlete. Never point it at production.
 */
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:5055";
if (/aithos\.fit/.test(baseURL)) throw new Error("captures must not run against production");
const launchOptions = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {};

export default defineConfig({
  testDir: ".",
  testMatch: /\.capture\.ts$/,
  outputDir: "../../test-results/capture",
  timeout: 240_000,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL, extraHTTPHeaders: { "X-Forwarded-Proto": "https" }, launchOptions },
  projects: [{ name: "mobile-390", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, launchOptions } }],
});
