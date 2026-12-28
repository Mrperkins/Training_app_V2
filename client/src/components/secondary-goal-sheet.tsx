/**
 * The secondary-goal sheet: her Profile (P3, 2026-12-24) and her coach's
 * client view (P3, 2026-12-28) share it, so the two offer the same choices
 * and say the same thing about each (`secondaryGoalOptions`,
 * `secondaryGoalSummary`, `secondaryGoalCalorieNote`).
 *
 *   - athlete: posts `{ secondaryGoal }` to /api/profile (only that field:
 *     echoing the cached profile could put back a stale pathway or main goal
 *     set on another device).
 *   - coach: PATCHes /api/coach/clients/:id/secondary-goal. The athlete's
 *     Profile then says "Set by your coach" and she gets a notification.
 *
 * Neither is offered on a clinical pathway or on top of return to activity;
 * the caller doesn't render the button then, and the coach route refuses.
 */
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetFooter } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, tint } from "@/lib/volt";
import { GOAL_SUB_TYPE_META, goalSubTypeOf } from "@/lib/goal-projection";
import {
  GOAL_PROFILES, goalOfProfile, secondaryGoalOf, secondaryGoalOptions, secondaryGoalSummary, secondaryGoalCalorieNote,
  type TrainingGoalKey,
} from "@shared/training-goals";

export type SecondaryGoalProfile = {
  trainingGoal?: string | null; secondaryGoal?: string | null; goalType?: string | null; goalSubType?: string | null;
  pathway?: string | null; daysPerWeek?: number | null;
};

export type SecondaryGoalSetter =
  | { kind: "athlete" }
  | { kind: "coach"; clientId: string; name: string };

/** The radix sheet opens from a plain button, so give focus back to it on close. */
function returnFocusTo(testId: string) {
  return (e: Event) => {
    const el = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    if (el) { e.preventDefault(); el.focus(); }
  };
}

export function SecondaryGoalSheet({ open, onOpenChange, profile, who, returnFocusTestId }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  profile: SecondaryGoalProfile;
  who: SecondaryGoalSetter;
  returnFocusTestId: string;
}) {
  const { toast } = useToast();
  const primary = goalOfProfile(profile);
  const current = secondaryGoalOf(profile);
  const options = secondaryGoalOptions(primary);
  const choices: Array<TrainingGoalKey | "none"> = ["none", ...options];
  const [picked, setPicked] = useState<TrainingGoalKey | "none">(current ?? "none");
  useEffect(() => { if (open) setPicked(current ?? "none"); }, [open, current]);
  const days = profile.daysPerWeek ?? 3;
  // Calories come from her calorie goal, which this sheet doesn't change. A
  // secondary goal that eats the other way says so (2026-12-25).
  const calorieGoal = profile.goalType ? GOAL_SUB_TYPE_META[goalSubTypeOf(profile)].label : null;
  const unchanged = picked === (current ?? "none");
  const coach = who.kind === "coach" ? who : null;
  const main = GOAL_PROFILES[primary].label;

  const save = useMutation({
    mutationFn: async (secondaryGoal: TrainingGoalKey | null) => coach
      ? (await apiRequest("PATCH", `/api/coach/clients/${coach.clientId}/secondary-goal`, { secondaryGoal })).json()
      : (await apiRequest("POST", "/api/profile", { secondaryGoal })).json(),
    onSuccess: (_saved: unknown, secondaryGoal) => {
      if (coach) queryClient.invalidateQueries({ queryKey: ["/api/coach/clients", coach.clientId] });
      else queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      onOpenChange(false);
      const forWhom = coach ? ` for ${coach.name}` : "";
      toast(secondaryGoal
        ? { title: `Secondary goal set${forWhom}`, description: [`${GOAL_PROFILES[secondaryGoal].label}.`, secondaryGoalSummary(primary, secondaryGoal, days), secondaryGoalCalorieNote(primary, secondaryGoal, calorieGoal), coach ? `${coach.name} gets a notification.` : null].filter(Boolean).join(" ") }
        : { title: `Secondary goal removed${forWhom}`, description: `Everything follows ${main.toLowerCase()}.` });
    },
    onError: (err: Error) => toast({ title: coach ? "Could not change the secondary goal" : "Could not change your secondary goal", description: err.message, variant: "destructive" }),
  });

  const description = coach
    ? `${main} stays ${coach.name}'s main goal. A secondary goal gets a smaller dose in programs the AI builds, and the AI coach keeps it in mind. The recommended plan and Quick Workout follow the main goal. ${coach.name} sees that you set it and can change it.`
    : `${main} stays your main goal. A secondary goal gets a smaller dose in programs the AI builds for you, and your AI coach keeps it in mind. Your recommended plan and Quick Workout follow your main goal.`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88vh] overflow-y-auto" style={{ background: "var(--ink)", borderTop: `2px solid var(--volt)` }} data-testid="sheet-secondary-goal" onCloseAutoFocus={returnFocusTo(returnFocusTestId)}>
        <SheetHeader>
          <SheetTitle style={{ color: "var(--t1)", fontFamily: "var(--font-display)", fontSize: 16, letterSpacing: 0.5 }}>
            {coach ? `${coach.name}'s secondary goal` : "Secondary goal"}
          </SheetTitle>
        </SheetHeader>
        <SheetDescription style={{ color: C.t3, fontSize: 12, lineHeight: 1.5, marginTop: 8, fontFamily: "var(--font-sans)" }}>
          {description}
        </SheetDescription>
        <div
          role="radiogroup"
          aria-label="Secondary goal"
          style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}
          onKeyDown={(e) => {
            const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const i = choices.indexOf(picked);
            const next = choices[(Math.max(i, 0) + step + choices.length) % choices.length];
            setPicked(next);
            (e.currentTarget.querySelector(`[data-testid="button-secondary-goal-${next}"]`) as HTMLElement | null)?.focus();
          }}
        >
          {choices.map((key) => {
            const isPicked = picked === key;
            const label = key === "none" ? "None" : GOAL_PROFILES[key].label;
            const note = key === "none" ? `Everything follows ${main.toLowerCase()}.` : secondaryGoalSummary(primary, key, days);
            const calorieNote = key === "none" ? null : secondaryGoalCalorieNote(primary, key, calorieGoal);
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={isPicked}
                tabIndex={isPicked ? 0 : -1}
                onClick={() => setPicked(key)}
                data-testid={`button-secondary-goal-${key}`}
                style={{
                  textAlign: "left", padding: "10px 12px", minHeight: 44, cursor: "pointer",
                  background: isPicked ? tint(C.volt, 10) : C.ink2,
                  border: `1px solid ${isPicked ? C.volt : C.seam}`,
                  fontFamily: "var(--font-sans)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: C.t1, fontSize: 13, fontWeight: 700 }}>{label}</span>
                  {key === (current ?? "none") && (
                    <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", padding: "2px 6px", color: C.t3, border: `1px solid ${C.seam}` }}>Current</span>
                  )}
                </div>
                <div style={{ color: C.t3, fontSize: 11, marginTop: 2 }}>{note}</div>
                {calorieNote && (
                  <div data-testid={`text-secondary-goal-calories-${key}`} style={{ color: C.t2, fontSize: 11, marginTop: 4, lineHeight: 1.45 }}>{calorieNote}</div>
                )}
              </button>
            );
          })}
        </div>
        <SheetFooter className="sticky -bottom-6" style={{ background: "var(--ink)", paddingBottom: 24, marginBottom: -24 }}>
          <button
            type="button"
            onClick={() => save.mutate(picked === "none" ? null : picked)}
            disabled={save.isPending || unchanged}
            data-testid="button-save-secondary-goal"
            style={{
              width: "100%", marginTop: 12, padding: "12px 16px", minHeight: 44,
              background: C.volt, color: C.void, border: "none", cursor: unchanged ? "default" : "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
              fontFamily: "var(--font-sans)", opacity: save.isPending || unchanged ? 0.5 : 1,
            }}
          >
            {save.isPending ? "Saving..." : unchanged ? "Pick a secondary goal" : picked === "none" ? "Remove secondary goal" : `Add ${GOAL_PROFILES[picked].label.toLowerCase()}`}
          </button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
