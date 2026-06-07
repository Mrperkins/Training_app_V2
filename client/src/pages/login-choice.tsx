/**
 * client/src/pages/login-choice.tsx
 *
 * Page: Login Choice. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState } from "react";
import { Dumbbell, Briefcase, Eye, EyeOff, Loader2 } from "lucide-react";
import { C, Ic, tint } from "@/lib/volt";

type Mode = "choose" | "login" | "register";
type Intent = "athlete" | "coach";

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

function VoltLogo() {
  return (
    <a href="/" style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{
        width: 32, height: 32, borderRadius: 8, background: C.volt,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <Ic n="bolt" sz={16} col={C.ink} />
      </div>
      <span style={{
        fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
        fontSize: 20, letterSpacing: "0.12em", color: C.t1,
      }}>Aithos.Fit</span>
    </a>
  );
}

function PasswordInput({
  value,
  onChange,
  placeholder,
  id,
  testId,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  id?: string;
  testId?: string;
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
        autoComplete="current-password"
        style={{
          width: "100%", boxSizing: "border-box",
          background: C.ink2, border: `1px solid ${C.seam}`,
          borderRadius: 10, padding: "12px 44px 12px 14px",
          color: C.t1, fontSize: 14, outline: "none",
        }}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        style={{
          position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
          background: "none", border: "none", cursor: "pointer", color: C.t4, padding: 0,
          display: "flex", alignItems: "center",
        }}
        tabIndex={-1}
        data-testid="button-toggle-password"
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", boxSizing: "border-box",
  background: C.ink2, border: `1px solid ${C.seam}`,
  borderRadius: 10, padding: "12px 14px",
  color: C.t1, fontSize: 14, outline: "none",
};

const labelStyle: React.CSSProperties = {
  fontSize: 12, fontWeight: 600, color: C.t3,
  letterSpacing: "0.05em", textTransform: "uppercase",
  display: "block", marginBottom: 6,
};

function AuthForm({
  mode,
  onSwitchMode,
}: {
  mode: "login" | "register";
  onSwitchMode: (m: "login" | "register") => void;
}) {
  const isRegister = mode === "register";

  const [intent, setIntent] = useState<Intent>("athlete");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const body: Record<string, string> = { email, password };
      if (isRegister) {
        if (firstName) body.firstName = firstName;
        if (lastName) body.lastName = lastName;
        body.intent = intent;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? "Something went wrong. Please try again.");
        return;
      }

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
          <div>
            <label style={labelStyle}>I am a...</label>
            <div style={{ display: "flex", gap: 10 }}>
              {([
                { value: "athlete" as Intent, icon: Dumbbell, label: "Athlete" },
                { value: "coach" as Intent, icon: Briefcase, label: "Coach" },
              ] as const).map(({ value, icon: Icon, label }) => (
                <button
                  key={value}
                  type="button"
                  data-testid={`button-intent-${value}`}
                  onClick={() => setIntent(value)}
                  style={{
                    flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
                    gap: 8, padding: "10px 16px", borderRadius: 10, cursor: "pointer",
                    border: `1.5px solid ${intent === value ? C.volt : C.seam}`,
                    background: intent === value ? tint(C.volt, 10) : C.ink2,
                    color: intent === value ? C.volt : C.t3,
                    fontSize: 13, fontWeight: 600, transition: "all 0.15s",
                  }}
                >
                  <Icon size={15} strokeWidth={1.75} />
                  {label}
                </button>
              ))}
            </div>
          </div>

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
        />
      </div>

      {error && (
        <div
          data-testid="text-auth-error"
          style={{
            background: tint("#ef4444", 10),
            border: `1px solid ${tint("#ef4444", 28)}`,
            borderRadius: 8, padding: "10px 14px",
            color: "#f87171", fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        data-testid="button-submit-auth"
        style={{
          width: "100%", padding: "13px 0",
          background: loading ? tint(C.volt, 60) : C.volt,
          color: "#000", borderRadius: 10, border: "none",
          fontSize: 14, fontWeight: 700, letterSpacing: "0.06em",
          textTransform: "uppercase", cursor: loading ? "not-allowed" : "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          transition: "background 0.15s",
        }}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {isRegister ? "Create account" : "Sign in"}
      </button>

      <div style={{ textAlign: "center", fontSize: 13, color: C.t3 }}>
        {isRegister ? (
          <>
            Already have an account?{" "}
            <button
              type="button"
              onClick={() => onSwitchMode("login")}
              data-testid="link-switch-to-login"
              style={{ background: "none", border: "none", color: C.volt, cursor: "pointer", fontWeight: 600, fontSize: 13 }}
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
              style={{ background: "none", border: "none", color: C.volt, cursor: "pointer", fontWeight: 600, fontSize: 13 }}
            >
              Sign up
            </button>
          </>
        )}
      </div>

      <a
        href={`/api/auth/google${isRegister ? `?intent=${intent}` : ""}`}
        data-testid="link-google-auth"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
          padding: "12px 0", borderRadius: 10,
          border: `1px solid ${C.seam}`, background: C.ink2,
          color: C.t2, fontSize: 13, fontWeight: 600, textDecoration: "none",
          transition: "border-color 0.15s",
        }}
      >
        <GoogleIcon />
        Continue with Google
      </a>

      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ flex: 1, height: 1, background: C.seam }} />
        <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.08em" }}>or</span>
        <div style={{ flex: 1, height: 1, background: C.seam }} />
      </div>

      <a
        href="/api/login"
        data-testid="link-replit-auth"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
          padding: "12px 0", borderRadius: 10,
          border: `1px solid ${C.seam}`, background: C.ink2,
          color: C.t2, fontSize: 13, fontWeight: 600, textDecoration: "none",
          transition: "border-color 0.15s",
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 8v4l3 3" />
        </svg>
        Continue with Replit
      </a>
    </form>
  );
}

export default function LoginChoice() {
  const params = new URLSearchParams(window.location.search);
  const pickRole = params.get("pick") === "role";

  const [mode, setMode] = useState<Mode>("choose");

  if (pickRole) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif", display: "flex", flexDirection: "column" }}>
        <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: `1px solid ${C.seam}` }}>
          <VoltLogo />
        </nav>

        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 16px" }}>
          <div style={{ width: "100%", maxWidth: 480 }}>
            <div style={{ textAlign: "center", marginBottom: 40 }}>
              <h1 style={{
                fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
                fontSize: 32, letterSpacing: "-0.01em", color: C.t1, marginBottom: 8,
                textTransform: "uppercase",
              }}>
                How will you use Aithos.Fit?
              </h1>
              <p style={{ color: C.t3, fontSize: 14 }}>
                Choose your role to get the right experience.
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
                  accent: C.volt,
                },
                {
                  href: "/api/auth/pick-role?role=coach",
                  testid: "link-pick-coach",
                  icon: Briefcase,
                  title: "I'm a Coach",
                  description: "Manage clients, assign programs, view AI reports.",
                  accent: C.orchid,
                },
              ].map((opt) => (
                <a
                  key={opt.testid}
                  href={opt.href}
                  data-testid={opt.testid}
                  style={{
                    display: "flex", alignItems: "center", gap: 16,
                    background: C.ink2, border: `1px solid ${C.seam}`,
                    borderLeft: `3px solid ${opt.accent}`,
                    borderRadius: 14, padding: "20px 22px",
                    textDecoration: "none", color: C.t1,
                    transition: "border-color 0.15s",
                  }}
                  className="hover-elevate"
                >
                  <div style={{
                    width: 46, height: 46, borderRadius: 12, flexShrink: 0,
                    background: tint(opt.accent, 12),
                    border: `1px solid ${tint(opt.accent, 28)}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <opt.icon style={{ width: 20, height: 20, strokeWidth: 1.6, color: opt.accent }} />
                  </div>
                  <div>
                    <div style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 18, textTransform: "uppercase", letterSpacing: "0.01em" }}>{opt.title}</div>
                    <div style={{ fontSize: 13, color: C.t3, marginTop: 3 }}>{opt.description}</div>
                  </div>
                  <div style={{ marginLeft: "auto", color: C.t4 }}>›</div>
                </a>
              ))}
            </div>
          </div>
        </div>

        <footer style={{ borderTop: `1px solid ${C.seam}`, padding: "20px 16px", textAlign: "center" }}>
          <p style={{ fontSize: 12, color: C.t5 }}>
            &copy; {new Date().getFullYear()} Aithos.Fit. All rights reserved.{" "}
            <a href="/privacy" style={{ color: C.t4 }}>Privacy</a>
            {" · "}
            <a href="/terms" style={{ color: C.t4 }}>Terms</a>
          </p>
        </footer>
      </div>
    );
  }

  if (mode === "login" || mode === "register") {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif", display: "flex", flexDirection: "column" }}>
        <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: `1px solid ${C.seam}` }}>
          <VoltLogo />
          <button
            onClick={() => setMode("choose")}
            data-testid="button-back-to-choose"
            style={{
              background: "none", border: "none", cursor: "pointer",
              fontSize: 12, color: C.t3, letterSpacing: "0.08em",
              textTransform: "uppercase", fontWeight: 600,
            }}
          >
            Back
          </button>
        </nav>

        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 16px" }}>
          <div style={{ width: "100%", maxWidth: 420 }}>
            <div style={{ textAlign: "center", marginBottom: 32 }}>
              <h1 style={{
                fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
                fontSize: 28, letterSpacing: "-0.01em", color: C.t1,
                textTransform: "uppercase", marginBottom: 6,
              }}>
                {mode === "login" ? "Welcome back" : "Create your account"}
              </h1>
              <p style={{ color: C.t3, fontSize: 14 }}>
                {mode === "login"
                  ? "Sign in to continue to Aithos.Fit."
                  : "Start your training journey today."}
              </p>
            </div>
            <AuthForm mode={mode} onSwitchMode={setMode} />
          </div>
        </div>

        <footer style={{ borderTop: `1px solid ${C.seam}`, padding: "20px 16px", textAlign: "center" }}>
          <p style={{ fontSize: 12, color: C.t5 }}>
            &copy; {new Date().getFullYear()} Aithos.Fit. All rights reserved.{" "}
            <a href="/privacy" style={{ color: C.t4 }}>Privacy</a>
            {" · "}
            <a href="/terms" style={{ color: C.t4 }}>Terms</a>
          </p>
        </footer>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif", display: "flex", flexDirection: "column" }}>
      <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: `1px solid ${C.seam}` }}>
        <VoltLogo />
        <a href="/" style={{ fontSize: 12, color: C.t3, letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>
          Back
        </a>
      </nav>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 16px" }}>
        <div style={{ width: "100%", maxWidth: 520 }}>
          <div style={{ textAlign: "center", marginBottom: 40 }}>
            <h1 style={{
              fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
              fontSize: 32, letterSpacing: "-0.01em", color: C.t1, marginBottom: 8,
              textTransform: "uppercase",
            }}>
              Get started with Aithos.Fit
            </h1>
            <p style={{ color: C.t3, fontSize: 14 }}>
              Train smarter with AI-powered coaching.
            </p>
          </div>

          <div style={{ display: "flex", gap: 12, marginBottom: 24 }}>
            <button
              data-testid="button-mode-register"
              onClick={() => setMode("register")}
              style={{
                flex: 1, padding: "14px 0",
                background: C.volt, color: "#000",
                border: "none", borderRadius: 12,
                fontSize: 14, fontWeight: 700, letterSpacing: "0.06em",
                textTransform: "uppercase", cursor: "pointer",
              }}
            >
              Create account
            </button>
            <button
              data-testid="button-mode-login"
              onClick={() => setMode("login")}
              style={{
                flex: 1, padding: "14px 0",
                background: C.ink2, color: C.t1,
                border: `1px solid ${C.seam}`, borderRadius: 12,
                fontSize: 14, fontWeight: 700, letterSpacing: "0.06em",
                textTransform: "uppercase", cursor: "pointer",
              }}
            >
              Sign in
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
            <div style={{ flex: 1, height: 1, background: C.seam }} />
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.08em" }}>or sign in with</span>
            <div style={{ flex: 1, height: 1, background: C.seam }} />
          </div>

          <a
            href="/api/auth/google"
            data-testid="link-google-auth-choose"
            style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
              padding: "13px 0", borderRadius: 12, marginBottom: 12,
              border: `1px solid ${C.seam}`, background: C.ink2,
              color: C.t2, fontSize: 13, fontWeight: 600, textDecoration: "none",
              transition: "border-color 0.15s",
            }}
          >
            <GoogleIcon />
            Continue with Google
          </a>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {[
              {
                href: "/api/login?intent=athlete",
                testid: "link-login-athlete",
                icon: Dumbbell,
                title: "I'm an Athlete",
                description: "Track workouts, follow programs, get AI coaching.",
                accent: C.volt,
              },
              {
                href: "/api/login?intent=coach",
                testid: "link-login-coach",
                icon: Briefcase,
                title: "I'm a Coach",
                description: "Manage clients, assign programs, view AI reports.",
                accent: C.orchid,
              },
            ].map((opt) => (
              <a
                key={opt.testid}
                href={opt.href}
                data-testid={opt.testid}
                style={{
                  display: "flex", alignItems: "center", gap: 14,
                  background: C.ink2, border: `1px solid ${C.seam}`,
                  borderLeft: `3px solid ${opt.accent}`,
                  borderRadius: 12, padding: "16px 18px",
                  textDecoration: "none", color: C.t1,
                }}
                className="hover-elevate"
              >
                <div style={{
                  width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                  background: tint(opt.accent, 12),
                  border: `1px solid ${tint(opt.accent, 28)}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <opt.icon style={{ width: 18, height: 18, strokeWidth: 1.6, color: opt.accent }} />
                </div>
                <div>
                  <div style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 16, textTransform: "uppercase", letterSpacing: "0.01em" }}>{opt.title}</div>
                  <div style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>{opt.description}</div>
                </div>
                <div style={{ marginLeft: "auto" }}>
                  <span style={{ fontSize: 10, color: C.t4, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" }}>Replit</span>
                </div>
              </a>
            ))}
          </div>
        </div>
      </div>

      <footer style={{ borderTop: `1px solid ${C.seam}`, padding: "20px 16px", textAlign: "center" }}>
        <p style={{ fontSize: 12, color: C.t5 }}>
          &copy; {new Date().getFullYear()} Aithos.Fit. All rights reserved.{" "}
          <a href="/privacy" style={{ color: C.t4 }}>Privacy</a>
          {" · "}
          <a href="/terms" style={{ color: C.t4 }}>Terms</a>
        </p>
      </footer>
    </div>
  );
}
