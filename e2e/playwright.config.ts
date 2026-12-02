/**
 * Browser E2E against the REAL backend (Express + PostgreSQL), not the
 * static preview. Point E2E_BASE_URL at a server started with an isolated
 * test database — see e2e/README.md. Never run against production.
 */
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:5055";
if (/aithos\.fit/.test(baseURL)) throw new Error("E2E must not run against production");

const launchOptions = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] }
  : {};

export default defineConfig({
  testDir: ".",
  outputDir: "../test-results/e2e",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    // The production session cookie is `secure`; the app trusts one proxy
    // hop, so this lets a plain-http local server issue it.
    extraHTTPHeaders: { "X-Forwarded-Proto": "https" },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions,
  },
  projects: [
    { name: "mobile-390", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, launchOptions } },
  ],
});
