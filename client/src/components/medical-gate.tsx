/**
 * What an athlete sees instead of a workout while her health screen (PAR-Q+)
 * is flagged and nobody has cleared it. The server refuses to start a workout
 * in that state too (server/training-clearance.ts); this explains why and what
 * to do next.
 */
import { useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, Ic } from "@/lib/volt";

type AssessmentRow = { assessmentType: string; hasDisqualifier: boolean; acknowledgedByCoach: boolean };

/** True once we know the screen is flagged and uncleared (never while loading or offline). */
export function useClearancePending(): boolean {
  const { data } = useQuery<AssessmentRow[]>({ queryKey: ["/api/assessments"] });
  const parq = (data ?? []).find((a) => a.assessmentType === "parq_plus");
  return !!parq?.hasDisqualifier && !parq.acknowledgedByCoach;
}

const btn = (primary: boolean, disabled = false) => ({
  width: "100%", minHeight: 48, borderRadius: 12, fontSize: 15, fontWeight: 600, cursor: disabled ? "default" : "pointer",
  background: primary ? C.volt : "transparent", color: primary ? "#000" : C.t1,
  border: primary ? "none" : `1px solid ${C.seam}`, opacity: disabled ? 0.45 : 1,
} as const);

export function MedicalClearanceCard() {
  const [, go] = useLocation();
  const { toast } = useToast();
  const [confirmed, setConfirmed] = useState(false);
  const { data: coach, isLoading } = useQuery<{ rel: unknown } | null>({ queryKey: ["/api/me/coach"] });
  const clear = useMutation({
    mutationFn: () => apiRequest("POST", "/api/assessments/parq_plus/self-clearance", { doctorCleared: true }),
    onSuccess: () => {
      for (const k of ["/api/assessments", "/api/daily-synthesis", "/api/dashboard"]) queryClient.invalidateQueries({ queryKey: [k] });
      toast({ title: "Clearance recorded", description: "Workouts are open again. Stop if any symptom comes back." });
    },
    onError: () => toast({ title: "Couldn't save that", description: "Check your connection and try again.", variant: "destructive" }),
  });

  return (
    <section data-testid="card-medical-clearance" style={{ maxWidth: 480, margin: "0 auto", padding: "28px 20px", display: "grid", gap: 16 }}>
      <Ic n="alert-triangle" sz={28} col={C.crimson} />
      <h1 style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.2, color: C.t1 }}>See a doctor before you train</h1>
      <p style={{ fontSize: 15, lineHeight: 1.55, color: C.t2 }}>
        You answered yes to a question on your health screen that a doctor should check first. Workouts are paused until you're cleared.
      </p>
      <p style={{ fontSize: 15, lineHeight: 1.55, color: C.t1 }} data-testid="text-emergency">
        If you have chest pain, trouble breathing or feel faint right now, call 911 or your local emergency number.
      </p>
      {isLoading ? null : coach ? (
        <>
          <p style={{ fontSize: 14, lineHeight: 1.55, color: C.t2 }}>Your coach has been told. Once you've seen a doctor, they can open workouts for you.</p>
          <button style={btn(true)} onClick={() => go("/messages")} data-testid="button-clearance-message-coach">Message your coach</button>
        </>
      ) : (
        <>
          <label style={{ display: "flex", gap: 12, alignItems: "flex-start", fontSize: 14, lineHeight: 1.5, color: C.t1, cursor: "pointer", minHeight: 44 }}>
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}
              data-testid="checkbox-doctor-cleared" style={{ width: 22, height: 22, marginTop: 1, flexShrink: 0 }} />
            A doctor knows about what I reported and has cleared me to exercise.
          </label>
          <button style={btn(true, !confirmed || clear.isPending)} disabled={!confirmed || clear.isPending} onClick={() => clear.mutate()} data-testid="button-self-clear">
            {clear.isPending ? "Saving…" : "I'm cleared to train"}
          </button>
        </>
      )}
      <button style={btn(false)} onClick={() => go("/")} data-testid="button-clearance-home">Back to Today</button>
    </section>
  );
}

/** Wraps the screens that start a workout. A finished session's summary stays open. */
export function MedicalGate({ children }: { children: ReactNode }) {
  const pending = useClearancePending();
  const summary = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("summary");
  return pending && !summary ? <MedicalClearanceCard /> : <>{children}</>;
}
