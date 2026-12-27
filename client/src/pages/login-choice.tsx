/**
 * client/src/pages/login-choice.tsx
 *
 * Page: Login Choice. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 *
 * Visuals mirror the dark cinematic AITHŌS landing (client/src/pages/
 * landing-aithos.tsx): a self-contained near-black palette + Hanken Grotesk /
 * IBM Plex Mono typography, kept independent of the app's runtime skin so the
 * auth flow always matches the marketing surface. Behaviour is unchanged.
 */

import { track } from "@/lib/monitor";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useTenant, PoweredBy } from "@/lib/tenant";

// Hide "Continue with Google" when the server has no Google credentials.
// Also hidden on a coach's own domain: Google only accepts sign-in callbacks
// on hosts registered with it, which custom domains aren't.
function useGoogleEnabled(): boolean {
  const { onCoachHost } = useTenant();
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/auth/providers").then(r => (r.ok ? r.json() : null)).then(d => { if (alive) setOn(!!d?.google); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return on && !onCoachHost;
}
import { Dumbbell, Briefcase, Eye, EyeOff, Loader2 } from "lucide-react";

import { MIN_AGE } from "@shared/signup";

const NEEDS_AGREE = `Tick the box to confirm you're at least ${MIN_AGE} and agree to the terms.`;

type Mode = "choose" | "login" | "register";
type Intent = "athlete" | "coach";

// ─── Local dark tokens (mirror of landing-aithos.tsx) ───────────────
export const C = {
  bg:    "#06060A",
  surf:  "#101117",
  surf2: "#16171E",
  surf3: "#1D1F27",
  line:  "rgba(255,255,255,0.085)",
  line2: "rgba(255,255,255,0.045)",
  hair:  "rgba(255,255,255,0.15)",
  t1:    "#F4F5F7",
  t2:    "#9A9EA7",
  t3:    "#8C8F95",
  t4:    "#86888D",
  green: "#82C79A",
  red:   "#D06F66",
};
export const FF = {
  sans: '"Hanken Grotesk", -apple-system, system-ui, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
};

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  );
}

// AITHŌS wordmark — matches the landing nav (Hanken 800, letterspaced caps).
function Wordmark() {
  const { tenant } = useTenant();
  if (tenant) {
    return (
      <a href="/" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 10 }} data-testid="link-tenant-wordmark">
        {tenant.logoUrl && <img src={tenant.logoUrl} alt="" style={{ height: 28, width: "auto", borderRadius: 6 }} />}
        <span style={{ fontFamily: FF.sans, fontWeight: 700, fontSize: 19, color: C.t1, letterSpacing: "0.02em" }}>{tenant.appName}</span>
      </a>
    );
  }
  return (
    <a href="/" style={{ textDecoration: "none", display: "inline-flex", alignItems: "baseline" }}>
      <span style={{
        fontFamily: FF.sans, fontWeight: 800, fontSize: 21, color: C.t1,
        letterSpacing: "0.14em", textTransform: "uppercase",
      }}>AITHŌS</span>
    </a>
  );
}

export const inputStyle: CSSProperties = {
  width: "100%", boxSizing: "border-box",
  background: C.surf, border: `1px solid ${C.line}`,
  borderRadius: 4, padding: "12px 14px",
  color: C.t1, fontSize: 14, outline: "none",
  fontFamily: FF.sans, transition: "border-color 0.15s",
};

export const labelStyle: CSSProperties = {
  fontFamily: FF.mono, fontSize: 11, fontWeight: 500, color: C.t3,
  letterSpacing: "0.14em", textTransform: "uppercase",
  display: "block", marginBottom: 8,
};

// Primary (solid porcelain) / secondary (ghost) button style, per landing.
function btnStyle(variant: "solid" | "ghost", extra: CSSProperties = {}): CSSProperties {
  const base: CSSProperties = {
    fontFamily: FF.sans, fontSize: 12.5, fontWeight: 600, letterSpacing: "0.16em",
    textTransform: "uppercase", cursor: "pointer", border: "1px solid",
    transition: "all .2s ease", display: "flex", alignItems: "center",
    justifyContent: "center", gap: 10,
  };
  const v = variant === "solid"
    ? { background: C.t1, color: C.bg, borderColor: C.t1 }
    : { background: "transparent", color: C.t1, borderColor: C.hair };
  return { ...base, ...v, ...extra };
}

export function PasswordInput({
  value,
  onChange,
  placeholder,
  id,
  testId,
  autoComplete = "current-password",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  id?: string;
  testId?: string;
  autoComplete?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "Password"}
        data-testid={testId}
        autoComplete={autoComplete}
        style={{ ...inputStyle, padding: "12px 44px 12px 14px" }}
        onFocus={(e) => (e.currentTarget.style.borderColor = C.hair)}
        onBlur={(e) => (e.currentTarget.style.borderColor = C.line)}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        style={{
          position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
          background: "none", border: "none", cursor: "pointer", color: C.t3, padding: 0,
          display: "flex", alignItems: "center",
        }}
        tabIndex={-1}
        aria-label={show ? "Hide password" : "Show password"}
        data-testid="button-toggle-password"
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

// Shared dark chrome (nav + footer) so every view matches the landing.
export function Shell({ back, children }: { back: ReactNode; children: ReactNode }) {
  const { tenant } = useTenant();
  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.t1, fontFamily: FF.sans, display: "flex", flexDirection: "column" }}>
      <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 24px", borderBottom: `1px solid ${C.line}` }}>
        <Wordmark />
        {back}
      </nav>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 16px" }}>
        {children}
      </div>

      <footer style={{ borderTop: `1px solid ${C.line}`, padding: "22px 16px", textAlign: "center" }}>
        <p style={{ fontFamily: FF.mono, fontSize: 11, color: C.t4, letterSpacing: "0.04em" }}>
          &copy; {new Date().getFullYear()} {tenant ? tenant.appName : "Aithōs Performance Systems Inc."}{" "}
          <a href="/privacy" style={{ color: C.t3, textDecoration: "none" }}>Privacy</a>
          {" · "}
          <a href="/terms" style={{ color: C.t3, textDecoration: "none" }}>Terms</a>
        </p>
        <PoweredBy style={{ marginTop: 8 }} />
      </footer>
    </div>
  );
}

const backLinkStyle: CSSProperties = {
  background: "none", border: "none", cursor: "pointer",
  fontFamily: FF.mono, fontSize: 11, color: C.t3, letterSpacing: "0.16em",
  textTransform: "uppercase", fontWeight: 500, textDecoration: "none",
};

/**
 * Shown after signing in to a deleted account. Inside its 30 days it offers
 * to restore it; after them (the erasure may not have run yet) it says it
 * can't be restored and offers nothing.
 */
function RestoreAccount({ purgeAt, onCancel }: { purgeAt: string; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(() => Date.parse(purgeAt) <= Date.now());
  const day = new Date(purgeAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  async function restore() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/auth/restore", { method: "POST", credentials: "include" });
      if (res.ok) { window.location.href = "/api/post-login"; return; }
      if (res.status === 410) { setExpired(true); setBusy(false); return; }
      setError((await res.json().catch(() => ({}))).message ?? "Couldn't restore your account. Try again.");
    } catch { setError("Network error. Please try again."); }
    setBusy(false);
  }
  const button: CSSProperties = { width: "100%", minHeight: 48, borderRadius: 4, fontFamily: FF.sans, fontSize: 14, fontWeight: 700, cursor: "pointer" };
  if (expired) {
    return (
      <div data-testid="panel-account-expired" style={{ width: "100%", maxWidth: 420, display: "grid", gap: 16 }}>
        <h1 style={{ fontFamily: FF.sans, fontWeight: 800, fontSize: 28, color: C.t1, margin: 0, lineHeight: 1.1 }}>This account can't be restored</h1>
        <p style={{ fontFamily: FF.sans, fontSize: 15, lineHeight: 1.55, color: C.t2, margin: 0 }}>
          You deleted it, and the 30 days to restore it ended on {day}. Everything in it is being erased.
        </p>
        <button onClick={onCancel} data-testid="button-expired-home" style={{ ...button, background: C.t1, color: C.bg, border: "none" }}>
          Go to the home page
        </button>
      </div>
    );
  }
  return (
    <div data-testid="panel-restore-account" style={{ width: "100%", maxWidth: 420, display: "grid", gap: 16 }}>
      <h1 style={{ fontFamily: FF.sans, fontWeight: 800, fontSize: 28, color: C.t1, margin: 0, lineHeight: 1.1 }}>You deleted this account</h1>
      <p style={{ fontFamily: FF.sans, fontSize: 15, lineHeight: 1.55, color: C.t2, margin: 0 }}>
        Everything in it will be erased on {day}. Restore it before then and your training history comes back as you left it.
      </p>
      {error && <p role="alert" style={{ fontFamily: FF.sans, fontSize: 14, color: "#ff8a8a", margin: 0 }}>{error}</p>}
      <button onClick={restore} disabled={busy} data-testid="button-restore-account" style={{ ...button, background: C.t1, color: C.bg, border: "none", opacity: busy ? 0.6 : 1 }}>
        {busy ? "Restoring…" : "Restore my account"}
      </button>
      <button onClick={onCancel} data-testid="button-keep-deleted" style={{ ...button, background: "transparent", color: C.t1, border: `1px solid ${C.line}` }}>
        Leave it deleted
      </button>
    </div>
  );
}

function AuthForm({
  mode,
  onSwitchMode,
  onDeleted,
}: {
  mode: "login" | "register";
  onSwitchMode: (m: "login" | "register") => void;
  onDeleted: (purgeAt: string) => void;
}) {
  const isRegister = mode === "register";
  const googleEnabled = useGoogleEnabled();
  // A coach's app signs up their athletes only.
  const { tenant } = useTenant();

  const [intent, setIntent] = useState<Intent>(() => new URLSearchParams(window.location.search).get("role") === "coach" ? "coach" : "athlete");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);

  useEffect(() => { if (isRegister) track("signup_open"); }, [isRegister]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (isRegister && !agreed) { setError(NEEDS_AGREE); return; }
    setLoading(true);

    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const body: Record<string, string | boolean> = { email, password };
      if (isRegister) {
        if (firstName) body.firstName = firstName;
        if (lastName) body.lastName = lastName;
        body.intent = tenant ? "athlete" : intent;
        body.acceptedTerms = true;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.code === "ACCOUNT_DELETED" && data.purgeAt) { onDeleted(data.purgeAt); return; }
        setError(data.message ?? "Something went wrong. Please try again.");
        return;
      }

      if (isRegister) track("signup_done");
      // Session is now established — let the server handle role assignment + redirect
      window.location.href = "/api/post-login";
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {isRegister && (
        <>
          {!tenant && (
          <div>
            <label style={labelStyle}>I am a...</label>
            <div style={{ display: "flex", gap: 10 }}>
              {([
                { value: "athlete" as Intent, icon: Dumbbell, label: "Athlete" },
                { value: "coach" as Intent, icon: Briefcase, label: "Coach" },
              ] as const).map(({ value, icon: Icon, label }) => {
                const active = intent === value;
                return (
                  <button
                    key={value}
                    type="button"
                    data-testid={`button-intent-${value}`}
                    onClick={() => setIntent(value)}
                    style={{
                      flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
                      gap: 8, padding: "11px 16px", borderRadius: 4, cursor: "pointer",
                      border: `1px solid ${active ? C.hair : C.line}`,
                      background: active ? C.surf2 : C.surf,
                      color: active ? C.t1 : C.t3,
                      fontFamily: FF.sans, fontSize: 13, fontWeight: 600, transition: "all 0.15s",
                    }}
                  >
                    <Icon size={15} strokeWidth={1.75} />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label htmlFor="firstName" style={labelStyle}>First name</label>
              <input
                id="firstName"
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Alex"
                autoComplete="given-name"
                data-testid="input-first-name"
                style={inputStyle}
                onFocus={(e) => (e.currentTarget.style.borderColor = C.hair)}
                onBlur={(e) => (e.currentTarget.style.borderColor = C.line)}
              />
            </div>
            <div>
              <label htmlFor="lastName" style={labelStyle}>Last name</label>
              <input
                id="lastName"
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Smith"
                autoComplete="family-name"
                data-testid="input-last-name"
                style={inputStyle}
                onFocus={(e) => (e.currentTarget.style.borderColor = C.hair)}
                onBlur={(e) => (e.currentTarget.style.borderColor = C.line)}
              />
            </div>
          </div>
        </>
      )}

      <div>
        <label htmlFor="email" style={labelStyle}>Email</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
          required
          data-testid="input-email"
          style={inputStyle}
          onFocus={(e) => (e.currentTarget.style.borderColor = C.hair)}
          onBlur={(e) => (e.currentTarget.style.borderColor = C.line)}
        />
      </div>

      <div>
        <label htmlFor="password" style={labelStyle}>Password</label>
        <PasswordInput
          id="password"
          value={password}
          onChange={setPassword}
          placeholder={isRegister ? "At least 8 characters" : "Your password"}
          testId="input-password"
          autoComplete={isRegister ? "new-password" : "current-password"}
        />
        {!isRegister && (
          <div style={{ marginTop: 10, textAlign: "right" }}>
            <a href="/forgot-password" data-testid="link-forgot-password" style={{ color: C.t2, fontSize: 13, fontFamily: FF.sans }}>Forgot your password?</a>
          </div>
        )}
      </div>

      {isRegister && (
        <label style={{ display: "flex", gap: 12, alignItems: "flex-start", cursor: "pointer", minHeight: 44, fontFamily: FF.sans, fontSize: 14, lineHeight: 1.5, color: C.t2 }}>
          <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setError(null); }} data-testid="checkbox-terms"
            style={{ width: 20, height: 20, marginTop: 1, flexShrink: 0, accentColor: C.t1 }} />
          <span>
            I&apos;m at least {MIN_AGE} and agree to the{" "}
            <a href="/terms" target="_blank" rel="noopener" style={{ color: C.t1 }}>Terms</a> and{" "}
            <a href="/privacy" target="_blank" rel="noopener" style={{ color: C.t1 }}>Privacy Policy</a>.
          </span>
        </label>
      )}

      {error && (
        <div
          role="alert"
          data-testid="text-auth-error"
          style={{
            background: "rgba(208,111,102,0.10)",
            border: "1px solid rgba(208,111,102,0.30)",
            borderRadius: 4, padding: "10px 14px",
            color: C.red, fontSize: 13, fontFamily: FF.sans,
          }}
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        data-testid="button-submit-auth"
        style={btnStyle("solid", {
          width: "100%", padding: "14px 0", borderRadius: 4,
          opacity: loading ? 0.6 : 1, cursor: loading ? "not-allowed" : "pointer",
        })}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {isRegister ? "Create account" : "Sign in"}
      </button>

      <div style={{ textAlign: "center", fontSize: 13, color: C.t3, fontFamily: FF.sans }}>
        {isRegister ? (
          <>
            Already have an account?{" "}
            <button
              type="button"
              onClick={() => onSwitchMode("login")}
              data-testid="link-switch-to-login"
              style={{ background: "none", border: "none", color: C.t1, cursor: "pointer", fontWeight: 600, fontSize: 13, fontFamily: FF.sans }}
            >
              Sign in
            </button>
          </>
        ) : (
          <>
            Don&apos;t have an account?{" "}
            <button
              type="button"
              onClick={() => onSwitchMode("register")}
              data-testid="link-switch-to-register"
              style={{ background: "none", border: "none", color: C.t1, cursor: "pointer", fontWeight: 600, fontSize: 13, fontFamily: FF.sans }}
            >
              Sign up
            </button>
          </>
        )}
      </div>

      {googleEnabled && (
      <a
        href={`/api/auth/google${isRegister ? `?intent=${intent}&terms=1` : ""}`}
        onClick={(e) => { if (isRegister && !agreed) { e.preventDefault(); setError(NEEDS_AGREE); } }}
        data-testid="link-google-auth"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
          padding: "12px 0", borderRadius: 4,
          border: `1px solid ${C.line}`, background: C.surf,
          color: C.t2, fontSize: 13, fontWeight: 600, textDecoration: "none",
          fontFamily: FF.sans, transition: "border-color 0.15s",
        }}
        onMouseEnter={(e) => (e.currentTarget.style.borderColor = C.hair)}
        onMouseLeave={(e) => (e.currentTarget.style.borderColor = C.line)}
      >
        <GoogleIcon />
        Continue with Google
      </a>
      )}

    </form>
  );
}

export default function LoginChoice() {
  const googleEnabled = useGoogleEnabled();
  const { tenant } = useTenant();
  const params = new URLSearchParams(window.location.search);
  const pickRole = params.get("pick") === "role";

  const [mode, setMode] = useState<Mode>(params.get("role") === "coach" ? "register" : "choose");

  const [purgeAt, setPurgeAt] = useState<string | null>(params.get("deleted"));

  if (purgeAt && !Number.isNaN(Date.parse(purgeAt))) {
    return (
      <Shell back={null}>
        <RestoreAccount purgeAt={purgeAt} onCancel={() => { window.location.href = "/"; }} />
      </Shell>
    );
  }

  if (pickRole) {
    return (
      <Shell back={null}>
        <div style={{ width: "100%", maxWidth: 480 }}>
          <div style={{ textAlign: "center", marginBottom: 40 }}>
            <h1 style={{
              fontFamily: FF.sans, fontWeight: 800,
              fontSize: 32, letterSpacing: "-0.022em", color: C.t1, margin: "0 0 10px",
              textTransform: "uppercase", lineHeight: 1.02,
            }}>
              How will you use Aithōs?
            </h1>
            <p style={{ color: C.t2, fontSize: 15, fontFamily: FF.sans, margin: 0 }}>
              Choose your role to get the right experience.
            </p>
            <p style={{ color: C.t2, fontSize: 13, lineHeight: 1.5, fontFamily: FF.sans, margin: "14px 0 0" }}>
              By choosing, you confirm you&apos;re at least {MIN_AGE} and agree to the{" "}
              <a href="/terms" target="_blank" rel="noopener" style={{ color: C.t1 }}>Terms</a> and{" "}
              <a href="/privacy" target="_blank" rel="noopener" style={{ color: C.t1 }}>Privacy Policy</a>.
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {[
              {
                href: "/api/auth/pick-role?role=athlete",
                testid: "link-pick-athlete",
                icon: Dumbbell,
                title: "I'm an Athlete",
                description: "Track workouts, follow programs, get AI coaching.",
                accent: C.t1,
              },
              {
                href: "/api/auth/pick-role?role=coach",
                testid: "link-pick-coach",
                icon: Briefcase,
                title: "I'm a Coach",
                description: "Manage clients, assign programs, view AI reports.",
                accent: C.green,
              },
            ].map((opt) => (
              <a
                key={opt.testid}
                href={opt.href}
                data-testid={opt.testid}
                style={{
                  display: "flex", alignItems: "center", gap: 16,
                  background: C.surf, border: `1px solid ${C.line}`,
                  borderLeft: `2px solid ${opt.accent}`,
                  borderRadius: 4, padding: "20px 22px",
                  textDecoration: "none", color: C.t1,
                  transition: "border-color 0.15s, background 0.15s",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = C.surf2; e.currentTarget.style.borderColor = C.hair; e.currentTarget.style.borderLeftColor = opt.accent; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = C.surf; e.currentTarget.style.borderColor = C.line; e.currentTarget.style.borderLeftColor = opt.accent; }}
              >
                <div style={{
                  width: 46, height: 46, borderRadius: 4, flexShrink: 0,
                  background: C.surf2, border: `1px solid ${C.line}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <opt.icon style={{ width: 20, height: 20, strokeWidth: 1.6, color: opt.accent }} />
                </div>
                <div>
                  <div style={{ fontFamily: FF.sans, fontWeight: 700, fontSize: 17, textTransform: "uppercase", letterSpacing: "0.01em" }}>{opt.title}</div>
                  <div style={{ fontSize: 13, color: C.t3, marginTop: 3, fontFamily: FF.sans }}>{opt.description}</div>
                </div>
                <div style={{ marginLeft: "auto", color: C.t4, fontFamily: FF.mono }}>›</div>
              </a>
            ))}
          </div>
        </div>
      </Shell>
    );
  }

  if (mode === "login" || mode === "register") {
    return (
      <Shell
        back={
          <button
            onClick={() => setMode("choose")}
            data-testid="button-back-to-choose"
            style={backLinkStyle}
          >
            Back
          </button>
        }
      >
        <div style={{ width: "100%", maxWidth: 420 }}>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <h1 style={{
              fontFamily: FF.sans, fontWeight: 800,
              fontSize: 28, letterSpacing: "-0.022em", color: C.t1,
              textTransform: "uppercase", margin: "0 0 8px", lineHeight: 1.03,
            }}>
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h1>
            <p style={{ color: C.t2, fontSize: 15, fontFamily: FF.sans, margin: 0 }}>
              {mode === "login"
                ? `Sign in to continue to ${tenant ? tenant.appName : "Aithōs"}.`
                : tenant ? `Join ${tenant.appName}.` : "Start your training journey today."}
            </p>
          </div>
          <AuthForm onDeleted={setPurgeAt} mode={mode} onSwitchMode={setMode} />
        </div>
      </Shell>
    );
  }

  return (
    <Shell
      back={
        <a href="/" style={backLinkStyle}>Back</a>
      }
    >
      <div style={{ width: "100%", maxWidth: 460 }}>
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <h1 style={{
            fontFamily: FF.sans, fontWeight: 800,
            fontSize: 34, letterSpacing: "-0.022em", color: C.t1, margin: "0 0 12px",
            textTransform: "uppercase", lineHeight: 1.0,
          }}>
            {tenant ? `Join ${tenant.appName}` : "Get started with Aithōs"}
          </h1>
          <p style={{ color: C.t2, fontSize: 15, fontFamily: FF.sans, margin: 0 }}>
            {tenant?.tagline || "Train smarter with AI-powered coaching."}
          </p>
        </div>

        <div style={{ display: "flex", gap: 12, marginBottom: 24 }}>
          <button
            data-testid="button-mode-register"
            onClick={() => setMode("register")}
            style={btnStyle("solid", { flex: 1, padding: "15px 0", borderRadius: 4 })}
          >
            Create account
          </button>
          <button
            data-testid="button-mode-login"
            onClick={() => setMode("login")}
            style={btnStyle("ghost", { flex: 1, padding: "15px 0", borderRadius: 4 })}
          >
            Sign in
          </button>
        </div>

        {googleEnabled && (<>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
          <div style={{ flex: 1, height: 1, background: C.line }} />
          <span style={{ fontFamily: FF.mono, fontSize: 11, color: C.t3, textTransform: "uppercase", letterSpacing: "0.2em" }}>or sign in with</span>
          <div style={{ flex: 1, height: 1, background: C.line }} />
        </div>

        <a
          href="/api/auth/google"
          data-testid="link-google-auth-choose"
          style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
            padding: "14px 0", borderRadius: 4,
            border: `1px solid ${C.line}`, background: C.surf,
            color: C.t2, fontSize: 13, fontWeight: 600, textDecoration: "none",
            fontFamily: FF.sans, transition: "border-color 0.15s",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.borderColor = C.hair)}
          onMouseLeave={(e) => (e.currentTarget.style.borderColor = C.line)}
        >
          <GoogleIcon />
          Continue with Google
        </a>
        </>)}
      </div>
    </Shell>
  );
}
