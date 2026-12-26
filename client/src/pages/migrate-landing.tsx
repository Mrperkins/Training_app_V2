/**
 * client/src/pages/migrate-landing.tsx
 *
 * Page: Migrate Landing. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { friendlyError } from "@/lib/errors";
import { useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Briefcase, AlertCircle, CheckCircle2 } from "lucide-react";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";

interface MigratePayload {
  ok: boolean;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  goal: string | null;
  coach: { businessName: string | null; logoUrl: string | null };
  expiresAt: string;
}

const voltCta: React.CSSProperties = {
  background: C.volt,
  color: C.ink,
  border: "none",
  borderRadius: 8,
  padding: "14px 22px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  fontSize: 15,
  width: "100%",
  cursor: "pointer",
};

export default function MigrateLanding() {
  const [, setLocation] = useLocation();
  const params = useParams<{ token: string }>();
  const token = params.token;
  const { toast } = useToast();

  const { data, isLoading, error } = useQuery<MigratePayload>({
    queryKey: ["/api/migrate", token],
    queryFn: async () => {
      const res = await fetch(`/api/migrate/${token}`);
      if (!res.ok) throw new Error((await res.json()).message || "Invalid link");
      return res.json();
    },
    retry: false,
    enabled: !!token,
  });

  const activate = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/migrate/${token}/activate`)).json(),
    onSuccess: (d: { redirectTo?: string }) => {
      toast({ title: "You're in!", description: "Welcome to Aithōs." });
      window.location.href = d.redirectTo || "/";
    },
    onError: (e: Error) => toast({ title: "Activation failed", description: e.message, variant: "destructive" }),
  });

  useEffect(() => {
    if (data && !activate.isPending && !activate.isSuccess && !activate.isError) {
      activate.mutate();
    }
  }, [data]);

  if (isLoading) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ width: "100%", maxWidth: 360 }}>
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "var(--font-sans)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ width: "100%", maxWidth: 360, background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12, padding: 32, textAlign: "center" }}>
          <AlertCircle style={{ width: 48, height: 48, color: C.crimson, margin: "0 auto 16px", strokeWidth: 1.6 }} />
          <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 20, color: C.t1, marginBottom: 8, textTransform: "uppercase" }}>Link not valid</h2>
          <p style={{ fontSize: 14, color: C.t3, marginBottom: 16 }} data-testid="text-magic-error">
            {(error ? friendlyError(error) : "") || "This activation link is invalid, used, or expired."}
          </p>
          <button style={voltCta} onClick={() => setLocation("/")} data-testid="button-magic-go-home">Go to App</button>
        </div>
      </div>
    );
  }

  const coachName = data.coach.businessName || "Your coach";
  const greeting = data.firstName ? `Hi ${data.firstName}!` : "Welcome!";

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "var(--font-sans)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 360, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{
            width: 64, height: 64, borderRadius: 14,
            background: tint(C.volt, 14), border: `1px solid ${tint(C.volt, 28)}`,
            display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px",
            overflow: "hidden",
          }}>
            {data.coach.logoUrl ? (
              <img src={data.coach.logoUrl} alt={coachName} style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />
            ) : (
              <Briefcase style={{ width: 28, height: 28, color: C.volt, strokeWidth: 1.6 }} />
            )}
          </div>
          <Label color={C.volt} style={{ marginBottom: 8 }}>Activation</Label>
          <h1 style={{
            fontFamily: "var(--font-display)", fontWeight: 700,
            fontSize: 26, letterSpacing: "-0.01em", color: C.t1,
            textTransform: "uppercase",
          }} data-testid="text-magic-greeting">{greeting}</h1>
          <p style={{ fontSize: 13, color: C.t3, marginTop: 6 }}>
            <span style={{ fontWeight: 700, color: C.t1 }}>{coachName}</span> moved your training to Aithōs.
          </p>
        </div>

        <div style={{
          background: C.ink2, border: `1px solid ${C.seam}`,
          borderLeft: `3px solid ${C.volt}`,
          borderRadius: 12, padding: 20,
          display: "flex", flexDirection: "column", gap: 16,
        }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <Ic n="bolt" sz={16} col={C.volt} sx={{ marginTop: 2, flexShrink: 0 }} />
            <p style={{ fontSize: 13, color: C.t2, lineHeight: 1.55 }}>
              Activate to keep your program, recovery, and coaching context in one place. Your coach can adapt your plan automatically.
            </p>
          </div>

          {activate.isSuccess ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "8px 0", color: C.emerald }} data-testid="text-magic-activated">
              <CheckCircle2 style={{ width: 18, height: 18, strokeWidth: 1.6 }} />
              <span style={{ fontWeight: 600, fontSize: 13 }}>Activated! Redirecting...</span>
            </div>
          ) : activate.isError ? (
            <button
              style={voltCta}
              onClick={() => activate.mutate()}
              data-testid="button-magic-retry"
            >
              Try again
            </button>
          ) : (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: "8px 0", color: C.t3 }} data-testid="text-magic-pending">
              <Dots />
              <span style={{ fontSize: 13 }}>Activating your account...</span>
            </div>
          )}
          <p style={{ fontSize: 10, color: C.t5, textAlign: "center", letterSpacing: "0.06em", textTransform: "uppercase" }}>
            Link expires {new Date(data.expiresAt).toLocaleString()}
          </p>
        </div>
      </div>
    </div>
  );
}
