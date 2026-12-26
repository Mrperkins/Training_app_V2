/**
 * client/src/pages/join-invite.tsx
 *
 * Page: Join Invite. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery, useMutation } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation, useParams } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { friendlyError } from "@/lib/errors";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { Briefcase, Users, CheckCircle2, AlertCircle } from "lucide-react";
import { C, Label, Dots, tint } from "@/lib/volt";

function extractTokenFromPath(path: string): string | undefined {
  const match = path.match(/\/join\/([^/]+)/);
  return match?.[1];
}

interface InviteData {
  invite: {
    token: string;
    coachUserId: string;
    expiresAt: string;
    usedAt: string | null;
  };
  coachProfile: {
    businessName: string | null;
    bio: string | null;
  } | null;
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

const ghostCta: React.CSSProperties = {
  background: "transparent",
  color: C.t3,
  border: `1px solid ${C.seam}`,
  borderRadius: 8,
  padding: "11px 18px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  fontSize: 14,
  width: "100%",
  cursor: "pointer",
};

export default function JoinInvite() {
  const [location, setLocation] = useLocation();
  const params = useParams<{ token: string }>();
  const token = params.token ?? extractTokenFromPath(location);
  const { toast } = useToast();
  const { user } = useAuth();

  const { data, isLoading, error } = useQuery<InviteData>({
    queryKey: ["/api/coach/invite", token],
    queryFn: async () => {
      const res = await fetch(`/api/coach/invite/${token}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Invalid invite");
      }
      return res.json();
    },
    retry: false,
  });

  const acceptMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/coach/invite/${token}/accept`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to accept invite");
      }
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "You've joined your coach's roster!" });
      setLocation("/");
    },
    onError: (e: Error) => toast({ title: e.message || "Failed to accept invite", variant: "destructive" }),
  });


  if (isLoading) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ width: "100%", maxWidth: 360, display: "flex", flexDirection: "column", gap: 16 }}>
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "var(--font-sans)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ width: "100%", maxWidth: 360, background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12, padding: 32, textAlign: "center" }}>
          <AlertCircle style={{ width: 48, height: 48, color: C.crimson, margin: "0 auto 16px", strokeWidth: 1.6 }} />
          <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 20, color: C.t1, marginBottom: 8, textTransform: "uppercase" }}>Invite Not Valid</h2>
          <p style={{ fontSize: 14, color: C.t3, marginBottom: 16 }}>
            {(error ? friendlyError(error) : "") || "This invite link is invalid, expired, or has already been used."}
          </p>
          <button style={voltCta} onClick={() => setLocation("/")} data-testid="button-go-home">Go to App</button>
        </div>
      </div>
    );
  }

  const coachName = data.coachProfile?.businessName || "Your Coach";

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, fontFamily: "var(--font-sans)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 360, display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{
            width: 64, height: 64, borderRadius: 14,
            background: tint(C.orchid, 14), border: `1px solid ${tint(C.orchid, 28)}`,
            display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px",
          }}>
            <Briefcase style={{ width: 28, height: 28, color: C.orchid, strokeWidth: 1.6 }} />
          </div>
          <Label color={C.orchid} style={{ marginBottom: 8 }}>Coach Invite</Label>
          <h1 style={{
            fontFamily: "var(--font-display)", fontWeight: 700,
            fontSize: 26, letterSpacing: "-0.01em", color: C.t1,
            textTransform: "uppercase",
          }} data-testid="text-invite-coach-name">
            {coachName}
          </h1>
          <p style={{ fontSize: 13, color: C.t3, marginTop: 6 }}>has invited you to their coaching roster</p>
        </div>

        <div style={{
          background: C.ink2, border: `1px solid ${C.seam}`,
          borderLeft: `3px solid ${C.orchid}`,
          borderRadius: 12, padding: 20,
          display: "flex", flexDirection: "column", gap: 16,
        }}>
          {data.coachProfile?.bio && (
            <p style={{ fontSize: 13, color: C.t3, textAlign: "center", fontStyle: "italic" }}>"{data.coachProfile.bio}"</p>
          )}

          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <Users style={{ width: 16, height: 16, color: C.orchid, marginTop: 2, flexShrink: 0, strokeWidth: 1.6 }} />
            <div style={{ fontSize: 14, color: C.t2, lineHeight: 1.55 }}>
              <p>If you join, <span style={{ fontWeight: 700, color: C.t1 }}>{coachName}</span> can see and use:</p>
              <ul style={{ margin: "8px 0", paddingLeft: 18, listStyle: "disc" }} data-testid="list-invite-sharing">
                <li>your workouts, programs and progress</li>
                <li>your weight, body measurements and food log</li>
                <li>your check-ins, sleep, pain reports and other health details you record</li>
              </ul>
              <p>They can change your program and targets. You can leave your coach at any time in Settings.</p>
            </div>
          </div>

          {!user ? (
            <button
              style={voltCta}
              onClick={() => {
                const returnTo = `/join/${token}`;
                try { localStorage.setItem("aithos_return_to", returnTo); } catch {}
                window.location.href = "/login-choice";
              }}
              data-testid="button-login-to-accept"
            >
              Sign In to Accept
            </button>
          ) : acceptMutation.isSuccess ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "8px 0", color: C.emerald }} data-testid="text-invite-accepted">
              <CheckCircle2 style={{ width: 18, height: 18, strokeWidth: 1.6 }} />
              <span style={{ fontWeight: 600, fontSize: 13 }}>Joined! Redirecting...</span>
            </div>
          ) : (
            <button style={voltCta} disabled={acceptMutation.isPending} onClick={() => acceptMutation.mutate()} data-testid="button-accept-invite">
              {acceptMutation.isPending ? <Dots color="#000" /> : `Join ${coachName}`}
            </button>
          )}

          <p style={{ fontSize: 10, color: C.t5, textAlign: "center", letterSpacing: "0.06em", textTransform: "uppercase" }}>
            Expires {new Date(data.invite.expiresAt).toLocaleDateString()}
          </p>
        </div>

        <button style={ghostCta} onClick={() => setLocation("/")} data-testid="button-decline">
          Not now
        </button>
      </div>
    </div>
  );
}
