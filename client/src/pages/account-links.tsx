/**
 * Signed-out pages for the links in account emails: forgot password, choose a
 * new password, confirm an email. The token sits after the "#" so it never
 * reaches a server log; it is removed from the address bar once read.
 */
import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { passwordProblem } from "@shared/password";
import { C, FF, PasswordInput, Shell, inputStyle, labelStyle } from "@/pages/login-choice";

const button = (solid: boolean, busy = false): CSSProperties => ({
  width: "100%", minHeight: 48, borderRadius: 4, fontFamily: FF.sans, fontSize: 14, fontWeight: 700, cursor: "pointer",
  background: solid ? C.t1 : "transparent", color: solid ? C.bg : C.t1, border: solid ? "none" : `1px solid ${C.line}`, opacity: busy ? 0.6 : 1,
});

function Panel({ title, text, children, testId }: { title: string; text?: string; children?: ReactNode; testId: string }) {
  return (
    <Shell back={null}>
      <div data-testid={testId} style={{ width: "100%", maxWidth: 420, display: "grid", gap: 16 }}>
        <h1 style={{ fontFamily: FF.sans, fontWeight: 800, fontSize: 28, lineHeight: 1.1, color: C.t1, margin: 0 }}>{title}</h1>
        {text && <p style={{ fontFamily: FF.sans, fontSize: 15, lineHeight: 1.55, color: C.t2, margin: 0 }}>{text}</p>}
        {children}
      </div>
    </Shell>
  );
}

const Problem = ({ text }: { text: string | null }) => text
  ? <p role="alert" data-testid="text-account-link-error" style={{ fontFamily: FF.sans, fontSize: 14, lineHeight: 1.5, color: "#ff9c94", margin: 0 }}>{text}</p> : null;

const go = (href: string) => () => { window.location.href = href; };

async function post(url: string, body: unknown): Promise<{ ok: boolean; status: number; message: string }> {
  try {
    const r = await fetch(url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, message: j.message ?? "Something went wrong. Try again." };
  } catch {
    return { ok: false, status: 0, message: "Network error. Check your connection and try again." };
  }
}

function useHashToken(): string {
  const [token] = useState(() => window.location.hash.slice(1));
  useEffect(() => { if (token) window.history.replaceState(null, "", window.location.pathname); }, [token]);
  return token;
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setState("busy"); setError(null);
    const r = await post("/api/auth/forgot-password", { email });
    if (r.ok) setState("sent"); else { setState("idle"); setError(r.message); }
  }
  if (state === "sent") {
    return (
      <Panel testId="panel-forgot-sent" title="Check your email" text={`If ${email} has an account, a link to choose a new password is on its way. It works for one hour. Look in spam if it isn't there in a few minutes.`}>
        <button onClick={go("/login-choice")} style={button(false)}>Back to sign in</button>
      </Panel>
    );
  }
  return (
    <Panel testId="panel-forgot-password" title="Forgot your password?" text="Enter the email you signed up with and we'll send you a link to choose a new one.">
      <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
        <div>
          <label htmlFor="reset-email" style={labelStyle}>Email</label>
          <input id="reset-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-forgot-email" style={inputStyle} />
        </div>
        <Problem text={error} />
        <button type="submit" disabled={state === "busy"} data-testid="button-send-reset" style={button(true, state === "busy")}>{state === "busy" ? "Sending…" : "Send the link"}</button>
        <button type="button" onClick={go("/login-choice")} style={button(false)}>Back to sign in</button>
      </form>
    </Panel>
  );
}

export function ResetPassword() {
  const token = useHashToken();
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "expired">(token ? "idle" : "expired");
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const weak = passwordProblem(password);
    if (weak) { setError(weak); return; }
    setState("busy"); setError(null);
    const r = await post("/api/auth/reset-password", { token, password });
    if (r.ok) setState("done");
    else if (r.status === 410) setState("expired");
    else { setState("idle"); setError(r.message); }
  }
  if (state === "done") {
    return (
      <Panel testId="panel-reset-done" title="Password changed" text="Every device was signed out. Sign in with your new password.">
        <button onClick={go("/login-choice")} data-testid="button-reset-sign-in" style={button(true)}>Sign in</button>
      </Panel>
    );
  }
  if (state === "expired") {
    return (
      <Panel testId="panel-reset-expired" title="This link no longer works" text="Reset links work once, for an hour. Ask for a new one.">
        <button onClick={go("/forgot-password")} style={button(true)}>Send a new link</button>
      </Panel>
    );
  }
  return (
    <Panel testId="panel-reset-password" title="Choose a new password">
      <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
        <div>
          <label htmlFor="new-password" style={labelStyle}>New password</label>
          <PasswordInput id="new-password" value={password} onChange={setPassword} placeholder="At least 8 characters" testId="input-new-password" autoComplete="new-password" />
        </div>
        <Problem text={error} />
        <button type="submit" disabled={state === "busy"} data-testid="button-save-password" style={button(true, state === "busy")}>{state === "busy" ? "Saving…" : "Save password"}</button>
      </form>
    </Panel>
  );
}

export function ConfirmEmail() {
  const token = useHashToken();
  const [state, setState] = useState<"busy" | "done" | "error">("busy");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!token) { setState("error"); setError("This link isn't complete. Open it again from the email."); return; }
    void post("/api/auth/confirm-email", { token }).then((r) => { if (r.ok) setState("done"); else { setState("error"); setError(r.message); } });
  }, [token]);
  return state === "busy" ? <Panel testId="panel-confirm-busy" title="Confirming your email…" /> : (
    <Panel testId={`panel-confirm-${state}`} title={state === "done" ? "Email confirmed" : "This link didn't work"} text={state === "done" ? "You can use it to get back in if you ever forget your password." : `${error} You can send a new one from Settings.`}>
      <button onClick={go("/")} data-testid="button-confirm-continue" style={button(true)}>Continue</button>
    </Panel>
  );
}
