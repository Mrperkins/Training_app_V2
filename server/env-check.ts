// Boot-time environment validation.
//
// The app intentionally degrades to preview/no-op mode when an optional
// integration's keys are absent. That's great for dev, but in production a
// silently-degraded integration (no emails, no SMS, no push) is a latent
// incident. This logs a clear configured/DEGRADED line per integration at
// boot, and in production emits a single consolidated WARN listing anything
// running degraded — so it's visible in logs/alerts without crashing the app.

interface IntegrationCheck {
  name: string;
  envVars: string[];
  /** All listed vars must be present to count as configured. */
}

const INTEGRATIONS: IntegrationCheck[] = [
  { name: "Database", envVars: ["DATABASE_URL"] },
  { name: "Stripe (billing)", envVars: ["STRIPE_SECRET_KEY"] },
  { name: "Resend (email)", envVars: ["RESEND_API_KEY"] },
  { name: "Twilio (SMS)", envVars: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN"] },
  { name: "Web Push (VAPID)", envVars: ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"] },
  { name: "Anthropic (AI)", envVars: ["ANTHROPIC_API_KEY"] },
  // The in-workout coach, post-workout debrief, AI program builder and the
  // photo/video analysers run on OpenAI — without it half the team is silent.
  { name: "OpenAI (AI)", envVars: ["OPENAI_API_KEY"] },
  { name: "Google sign-in", envVars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] },
  { name: "Telehealth partner", envVars: ["TELEHEALTH_PARTNER_URL"] },
];

function isConfigured(c: IntegrationCheck, env: NodeJS.ProcessEnv = process.env): boolean {
  return c.envVars.every((v) => !!env[v]);
}

/** Pure status snapshot — testable without touching the real environment. */
export function integrationStatus(env: NodeJS.ProcessEnv = process.env): Array<{ name: string; configured: boolean }> {
  return INTEGRATIONS.map((c) => ({ name: c.name, configured: isConfigured(c, env) }));
}

export function logEnvStatus(log: (msg: string) => void = console.log): void {
  const isProd = process.env.NODE_ENV === "production";
  const degraded: string[] = [];
  for (const s of integrationStatus()) {
    log(`[env] ${s.configured ? "✓ configured" : "○ degraded "} — ${s.name}`);
    if (!s.configured) degraded.push(s.name);
  }
  if (degraded.length && isProd) {
    // One consolidated, grep-able warning for prod monitoring.
    console.warn(`[env] WARNING: ${degraded.length} integration(s) running in DEGRADED mode in production: ${degraded.join(", ")}. Features depending on them will silently no-op.`);
  }
}
