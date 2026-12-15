/**
 * client/src/pages/micro-session.tsx
 *
 * Page: Quick Workout (routes /quick-workout, /micro, /micro-session).
 *
 * Pick where you are (saved space, your profile kit, bodyweight, or scan a
 * new space), how long you have, a focus and a goal — get a workout in a
 * second from the catalog generator (no AI, no credits), or have the Head
 * Coach build it with full team context. Preview it, swap anything, then
 * run it with a set logger and a rest timer that follows you between
 * exercises. Finishing early is allowed; whatever you logged is saved.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useLocation, useSearch } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { isAiLimitError } from "@/lib/ai-limit";
import { C, Ic, tint } from "@/lib/volt";
import { EquipmentScanner, ScanIcon } from "@/components/equipment-scanner";
import { EQUIPMENT_INFO, isEquipmentToken, tokensFromLabels, type EquipmentToken } from "@shared/equipment";
import {
  FOCUS_LABELS, GOAL_LABELS, QUICK_DURATIONS, QUICK_FOCUSES, QUICK_GOALS,
  quickAlternatives, quickExerciseFor, quickGoalFor, isToleranceBased,
  type QuickFocus, type QuickGoal, type QuickPlan, type QuickExercise, type QuickWorkoutInput,
} from "@shared/quick-workout";
import { CATALOG_BY_NAME } from "@shared/catalog/exercises";
import { GOAL_PROFILES, goalOfProfile } from "@shared/training-goals";
import type { EquipmentEnvironment, MicroSession, UserProfile } from "@shared/schema";

interface SetState { weight: string; reps: string; completed: boolean }
type Phase = "setup" | "preview" | "run" | "done";

// v2: `goal` is null unless she picked a chip. v1 stored the pathway-derived
// default as if she had chosen it, so its goal is not carried over.
const PREFS_KEY = "aithos-quick-workout-v2";
const PREFS_KEY_V1 = "aithos-quick-workout-v1";
interface Prefs { minutes: number; focus: QuickFocus; goal: QuickGoal | null; space: string }
function readPrefs(): Partial<Prefs> {
  try {
    const v2 = localStorage.getItem(PREFS_KEY);
    if (v2) return JSON.parse(v2);
    const { goal: _ignored, ...v1 } = JSON.parse(localStorage.getItem(PREFS_KEY_V1) || "{}");
    return v1;
  } catch { return {}; }
}
function writePrefs(p: Prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private mode */ }
}

const FOCUS_ICON: Record<QuickFocus, string> = {
  full: "person", upper: "trend", lower: "activity", push: "arrow", pull: "back",
  core: "scale", conditioning: "fire", mobility: "refresh",
};


function errText(e: unknown, fallback: string): string {
  if (!(e instanceof Error)) return fallback;
  const m = e.message.replace(/^\d+:\s*/, "");
  try { return JSON.parse(m).message ?? fallback; } catch { return m || fallback; }
}

export default function QuickWorkoutPage() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { toast } = useToast();
  const weightUnit = useUnits().weightUnit ?? "lb";
  const { data: profile } = useQuery<UserProfile | null>({ queryKey: ["/api/profile"] });

  const saved = useMemo(readPrefs, []);
  const [phase, setPhase] = useState<Phase>("setup");
  const [minutes, setMinutes] = useState<number>(saved.minutes ?? 30);
  const [focus, setFocus] = useState<QuickFocus>(saved.focus ?? "full");
  const [goal, setGoal] = useState<QuickGoal | null>(saved.goal ?? null);
  const [space, setSpace] = useState<string>(saved.space ?? "profile");
  const [adHoc, setAdHoc] = useState<EquipmentToken[] | null>(null);
  const [scanner, setScanner] = useState<null | "choose" | "list">(null);

  const [session, setSession] = useState<MicroSession | null>(null);
  const [plan, setPlan] = useState<QuickPlan | null>(null);
  const [swapFor, setSwapFor] = useState<number | null>(null);
  const [infoFor, setInfoFor] = useState<number | null>(null);

  const [exIdx, setExIdx] = useState(0);
  const [sets, setSets] = useState<SetState[][]>([]);
  const [rest, setRest] = useState<{ until: number; total: number } | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [result, setResult] = useState<{ minutes: number; sets: number; volume: number; saved: boolean } | null>(null);

  // No chip chosen: her own goal profile builds the session (the server
  // reads the stored profile; this copy labels the chip and re-doses swaps).
  const profileGoal = goalOfProfile(profile);
  const effectiveGoal: QuickGoal = goal ?? quickGoalFor(profileGoal);
  const environments = (profile?.equipmentEnvironments ?? []) as EquipmentEnvironment[];
  const profileTokens = useMemo(() => tokensFromLabels(profile?.equipment), [profile?.equipment]);

  // Open the scanner straight away when arriving from "Scan your space".
  useEffect(() => {
    const q = new URLSearchParams(search);
    if (q.get("scan") === "1") setScanner("choose");
    const f = q.get("focus");
    if (f && (QUICK_FOCUSES as readonly string[]).includes(f)) setFocus(f as QuickFocus);
  }, [search]);

  // Keep the selected space chip visible (a freshly scanned space is
  // appended to the end of a horizontally scrolling row).
  useEffect(() => {
    if (phase !== "setup") return;
    const el = document.querySelector(`[data-testid="chip-space-${CSS.escape(space)}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [space, phase, environments.length]);

  const equipment: EquipmentToken[] = useMemo(() => {
    if (space === "adhoc" && adHoc) return adHoc;
    if (space === "bodyweight") return ["bodyweight", "mat"];
    const env = environments.find(e => e.id === space);
    if (env) return ["bodyweight", ...env.equipment.filter(isEquipmentToken)];
    return profileTokens;
  }, [space, adHoc, environments, profileTokens]);

  const spaces: Array<{ id: string; label: string; tokens: EquipmentToken[] }> = [
    { id: "profile", label: "My equipment", tokens: profileTokens },
    ...environments.map(e => ({ id: e.id, label: e.name, tokens: e.equipment.filter(isEquipmentToken) })),
    ...(adHoc ? [{ id: "adhoc", label: "This session", tokens: adHoc }] : []),
    { id: "bodyweight", label: "Bodyweight only", tokens: ["bodyweight"] as EquipmentToken[] },
  ];

  const genInput = (seed?: number): QuickWorkoutInput => ({
    minutes, focus, goal: effectiveGoal, equipment,
    trainingGoal: goal === null ? profileGoal : null,
    tolerance: isToleranceBased(profileGoal),
    injuries: (profile?.injuries ?? []).filter(i => i !== "None"),
    experience: profile?.experienceTier === "novice" ? "beginner" : (profile?.experienceTier as QuickWorkoutInput["experience"]) ?? null,
    seed,
  });

  const generate = useMutation({
    mutationFn: async (mode: "instant" | "ai") => {
      writePrefs({ minutes, focus, goal, space });
      const res = await apiRequest("POST", "/api/workouts/micro-session", {
        mode, durationMinutes: minutes, focus,
        ...(goal !== null ? { goal, intent: goal } : {}),
        equipment: equipment.filter(t => t !== "bodyweight"),
        seed: Math.floor(Math.random() * 1e9),
      });
      return res.json() as Promise<{ session: MicroSession | null; plan: QuickPlan }>;
    },
    onSuccess: (data) => {
      setSession(data.session);
      setPlan({ ...data.plan, source: data.plan.source ?? "ai" });
      setSwapFor(null); setInfoFor(null);
      setPhase("preview");
      window.scrollTo({ top: 0 });
    },
    onError: (e) => {
      if (isAiLimitError(e)) return;
      toast({ title: "Couldn't build that workout", description: errText(e, "Try again in a moment."), variant: "destructive" });
    },
  });

  const swap = (i: number, name: string) => {
    if (!plan) return;
    const next = quickExerciseFor(name, genInput());
    if (!next) return;
    setPlan({ ...plan, exercises: plan.exercises.map((e, j) => j === i ? next : e) });
    setSwapFor(null);
  };

  const start = () => {
    if (!plan) return;
    setSets(plan.exercises.map(ex => Array.from({ length: ex.sets }, () => ({ weight: "", reps: "", completed: false }))));
    setExIdx(0); setRest(null); setConfirmFinish(false);
    setStartedAt(Date.now());
    setPhase("run");
    window.scrollTo({ top: 0 });
  };

  const totalSets = sets.reduce((s, r) => s + r.length, 0);
  const doneSets = sets.reduce((s, r) => s + r.filter(x => x.completed).length, 0);

  const finish = useMutation({
    mutationFn: async () => {
      const durationSeconds = Math.round((Date.now() - (startedAt ?? Date.now())) / 1000);
      const performed = (plan?.exercises ?? []).map((ex, i) => ({
        name: ex.name,
        sets: (sets[i] ?? []).filter(s => s.completed).map(s => ({
          weight: s.weight ? Number(s.weight) : null, reps: s.reps || ex.reps, rpe: null,
        })),
      }));
      const volume = (plan?.exercises ?? []).reduce((v, _ex, i) => v + (sets[i] ?? [])
        .filter(s => s.completed).reduce((a, s) => a + (Number(s.weight) || 0) * (parseInt(s.reps, 10) || 0), 0), 0);
      const summary = { minutes: Math.max(1, Math.round(durationSeconds / 60)), sets: doneSets, volume: Math.round(volume), saved: false };
      if (!session) return summary;
      await apiRequest("POST", `/api/workouts/micro-session/${session.id}/complete`, { durationSeconds, performed, weightUnit });
      return { ...summary, saved: true };
    },
    onSuccess: (r) => {
      if (r.saved) {
        ["/api/dashboard", "/api/adherence", "/api/workout-history", "/api/me/nsvs", "/api/workout-logs"].forEach(k =>
          queryClient.invalidateQueries({ queryKey: [k] }));
      }
      setResult(r);
      setPhase("done");
      window.scrollTo({ top: 0 });
    },
    onError: () => toast({ title: "Couldn't save the session", description: "Check your connection and tap Finish again.", variant: "destructive" }),
  });

  // ── Setup ─────────────────────────────────────────────────────────────
  if (phase === "setup") {
    const spaceTokens = equipment.filter(t => t !== "bodyweight" && t !== "mat");
    return (
      <Page>
        <Eyebrow>Train now</Eyebrow>
        <h1 style={h1} data-testid="text-page-title">Quick workout</h1>
        <p style={{ color: C.t3, fontSize: 14, lineHeight: 1.5, margin: "6px 0 24px" }}>
          Your time, your kit, your goal — a session built in a second.
        </p>

        <Section title="Where are you training?">
          <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, margin: "0 -18px", padding: "0 18px 4px" }}>
            {spaces.map(sp => (
              <Chip key={sp.id} on={space === sp.id} onClick={() => setSpace(sp.id)} testId={`chip-space-${sp.id}`}>{sp.label}</Chip>
            ))}
            <Chip on={false} onClick={() => setScanner("choose")} testId="chip-space-scan" accent>
              <ScanIcon n="camera" sz={13} col={C.volt} /> Scan a space
            </Chip>
          </div>
          <div style={{ marginTop: 10, background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 14, padding: "12px 14px", display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0, color: C.t2, fontSize: 13, lineHeight: 1.45 }} data-testid="text-space-equipment">
              {spaceTokens.length
                ? spaceTokens.slice(0, 7).map(t => EQUIPMENT_INFO[t].label).join(" · ") + (spaceTokens.length > 7 ? ` · +${spaceTokens.length - 7} more` : "")
                : "Bodyweight only — no equipment needed"}
            </div>
            <button onClick={() => setScanner("list")} data-testid="button-edit-equipment"
              style={{ background: "transparent", border: "none", color: C.volt, fontSize: 12, fontWeight: 600, cursor: "pointer", flexShrink: 0 }}>
              Edit
            </button>
          </div>
        </Section>

        <Section title="How long?">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
            {QUICK_DURATIONS.map(d => (
              <button key={d} onClick={() => setMinutes(d)} aria-pressed={minutes === d} data-testid={`button-duration-${d}`}
                style={{ ...tile(minutes === d), padding: "12px 0", flexDirection: "column", gap: 0 }}>
                <span style={{ fontSize: 18, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{d}</span>
                <span style={{ fontSize: 9, letterSpacing: 1.4, textTransform: "uppercase", opacity: 0.7 }}>min</span>
              </button>
            ))}
          </div>
        </Section>

        <Section title="Focus">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {QUICK_FOCUSES.map(f => (
              <button key={f} onClick={() => setFocus(f)} aria-pressed={focus === f} data-testid={`button-focus-${f}`}
                style={{ ...tile(focus === f), flexDirection: "column", gap: 6, padding: "12px 4px" }}>
                <Ic n={FOCUS_ICON[f]} sz={16} col={focus === f ? C.volt : C.t3} />
                <span style={{ fontSize: 11, fontWeight: 600 }}>{FOCUS_LABELS[f]}</span>
              </button>
            ))}
          </div>
        </Section>

        {focus !== "mobility" && (
          <Section title="Goal">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
              <button onClick={() => setGoal(null)} aria-pressed={goal === null} data-testid="button-goal-profile"
                style={{ ...tile(goal === null), gridColumn: "1 / -1", padding: "12px 10px", fontSize: 13, fontWeight: 600, flexDirection: "column", alignItems: "flex-start", gap: 2, textAlign: "left" }}>
                <span>My goal · {GOAL_PROFILES[profileGoal].label}</span>
                <span style={{ fontSize: 11, fontWeight: 400, color: C.t3 }}>{GOAL_PROFILES[profileGoal].promise}</span>
              </button>
              {QUICK_GOALS.map(g => (
                <button key={g} onClick={() => setGoal(g)} aria-pressed={goal === g} data-testid={`button-goal-${g}`}
                  style={{ ...tile(goal === g), padding: "12px 10px", fontSize: 13, fontWeight: 600 }}>
                  {GOAL_LABELS[g]}
                </button>
              ))}
            </div>
          </Section>
        )}

        <div style={{ position: "sticky", bottom: 0, background: `linear-gradient(to top, ${C.ink} 75%, transparent)`, padding: "18px 0 8px", marginTop: 8 }}>
          <Primary onClick={() => generate.mutate("instant")} disabled={generate.isPending} testId="button-generate">
            {generate.isPending && generate.variables === "instant" ? "Building…" : "Build my workout"}
          </Primary>
          <button onClick={() => generate.mutate("ai")} disabled={generate.isPending} data-testid="button-generate-ai"
            style={{ width: "100%", marginTop: 10, background: "transparent", border: "none", color: C.t3, fontSize: 13, cursor: "pointer", padding: 8, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <Ic n="cpu" sz={13} col={C.t3} />
            {generate.isPending && generate.variables === "ai" ? "Your Head Coach is building it…" : "Have your Head Coach build it instead (AI)"}
          </button>
        </div>

        <EquipmentScanner
          open={scanner !== null}
          startWith={scanner === "list" ? "list" : "choose"}
          initialTokens={scanner === "list" ? equipment : []}
          onClose={() => setScanner(null)}
          onComplete={(r) => {
            setScanner(null);
            if (r.environmentId) setSpace(r.environmentId);
            else { setAdHoc(r.tokens); setSpace("adhoc"); }
            toast({ title: `${r.name} ready`, description: `${r.tokens.filter(t => t !== "bodyweight").length || "No"} equipment items · workouts will use only these.` });
          }}
        />
      </Page>
    );
  }

  // ── Preview ───────────────────────────────────────────────────────────
  if (phase === "preview" && plan) {
    return (
      <Page>
        <BackRow onBack={() => setPhase("setup")} label="Settings" />
        <Eyebrow>{plan.source === "ai" ? "Built by your Head Coach" : "Ready when you are"}</Eyebrow>
        <h1 style={{ ...h1, fontSize: 28 }} data-testid="text-plan-name">{plan.name}</h1>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0 10px" }}>
          <Pill>~{plan.estimatedMinutes ?? minutes} min</Pill>
          <Pill>{plan.exercises.length} exercises</Pill>
          <Pill>{plan.exercises.reduce((s, e) => s + e.sets, 0)} sets</Pill>
          {plan.format === "circuit" && <Pill accent>Circuit</Pill>}
        </div>
        <p style={{ color: C.t3, fontSize: 13, lineHeight: 1.55, margin: "0 0 18px" }} data-testid="text-plan-summary">{plan.summary}</p>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {plan.exercises.map((ex, i) => {
            const cat = CATALOG_BY_NAME.get(ex.name.toLowerCase());
            const alts = swapFor === i ? quickAlternatives(ex.name, { ...genInput(i + 1), exclude: plan.exercises.map(e => e.name) }) : [];
            return (
              <div key={`${ex.name}-${i}`} style={{ background: C.ink2, border: `1px solid ${swapFor === i ? tint(C.volt, 40) : C.seam}`, borderRadius: 14, overflow: "hidden" }} data-testid={`row-plan-exercise-${i}`}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 12px 12px 14px" }}>
                  <span style={{ width: 22, color: C.t4, fontSize: 12, fontVariantNumeric: "tabular-nums" }}>{String(i + 1).padStart(2, "0")}</span>
                  <button onClick={() => setInfoFor(infoFor === i ? null : i)} style={{ flex: 1, minWidth: 0, textAlign: "left", background: "transparent", border: "none", padding: 0, cursor: cat?.instructions ? "pointer" : "default" }}>
                    <div style={{ color: C.t1, fontSize: 15, fontWeight: 500 }}>{ex.name}</div>
                    <div style={{ color: C.t3, fontSize: 12, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                      {ex.sets} × {ex.reps}{ex.restSeconds ? ` · ${ex.restSeconds}s rest` : ""}
                    </div>
                  </button>
                  <button onClick={() => setSwapFor(swapFor === i ? null : i)} aria-label={`Swap ${ex.name}`} data-testid={`button-swap-${i}`}
                    style={{ ...ghostIcon, borderColor: swapFor === i ? C.volt : C.seam }}>
                    <Ic n="refresh" sz={14} col={swapFor === i ? C.volt : C.t3} />
                  </button>
                </div>
                {infoFor === i && cat?.instructions && (
                  <div style={{ padding: "0 14px 14px 48px", color: C.t3, fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-line" }}>{cat.instructions}</div>
                )}
                {swapFor === i && (
                  <div style={{ padding: "0 12px 12px 48px", display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {alts.length ? alts.map(a => (
                      <button key={a} onClick={() => swap(i, a)} data-testid={`button-swap-option-${a.replace(/\W+/g, "-").toLowerCase()}`}
                        style={{ padding: "7px 11px", borderRadius: 999, border: `1px solid ${C.seamB}`, background: "transparent", color: C.t2, fontSize: 12, cursor: "pointer" }}>
                        {a}
                      </button>
                    )) : <span style={{ color: C.t4, fontSize: 12 }}>No other options with this equipment.</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div style={{ position: "sticky", bottom: 0, background: `linear-gradient(to top, ${C.ink} 75%, transparent)`, padding: "18px 0 8px", marginTop: 8, display: "flex", gap: 8 }}>
          <button onClick={() => generate.mutate(plan.source === "ai" ? "ai" : "instant")} disabled={generate.isPending} data-testid="button-shuffle"
            style={{ ...secondaryBtn, flex: "0 0 auto", padding: "15px 18px" }}>
            <Ic n="refresh" sz={15} col={C.t2} />{generate.isPending ? "…" : "Shuffle"}
          </button>
          <div style={{ flex: 1 }}>
            <Primary onClick={start} testId="button-start-workout">Start workout</Primary>
          </div>
        </div>
      </Page>
    );
  }

  // ── Run ───────────────────────────────────────────────────────────────
  if (phase === "run" && plan) {
    const ex = plan.exercises[exIdx];
    const rows = sets[exIdx] ?? [];
    const nextOpen = rows.findIndex(s => !s.completed);
    const cat = CATALOG_BY_NAME.get(ex.name.toLowerCase());
    const updateSet = (si: number, patch: Partial<SetState>) =>
      setSets(prev => prev.map((r, i) => i !== exIdx ? r : r.map((s, j) => j !== si ? s : { ...s, ...patch })));
    const logSet = (si: number) => {
      updateSet(si, { completed: true, reps: rows[si].reps || (/^\d+$/.test(ex.reps) ? ex.reps : rows[si].reps) });
      const isLastOfExercise = rows.filter((s, j) => j !== si && !s.completed).length === 0;
      if (ex.restSeconds > 0 && !(isLastOfExercise && exIdx === plan.exercises.length - 1)) {
        setRest({ until: Date.now() + ex.restSeconds * 1000, total: ex.restSeconds });
      }
      if (isLastOfExercise && exIdx < plan.exercises.length - 1) setTimeout(() => setExIdx(i => i + 1), 350);
    };
    return (
      <Page>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            <div style={{ height: 4, borderRadius: 4, background: C.ink3, overflow: "hidden" }}>
              <div style={{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%`, height: "100%", background: C.volt, transition: "width .4s" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, color: C.t4, fontSize: 11, fontVariantNumeric: "tabular-nums" }}>
              <span>{plan.name}</span><span data-testid="text-sets-progress">{doneSets}/{totalSets} sets</span>
            </div>
          </div>
        </div>

        {/* Exercise strip */}
        <div style={{ display: "flex", gap: 6, overflowX: "auto", margin: "0 -18px 16px", padding: "0 18px" }}>
          {plan.exercises.map((e, i) => {
            const complete = (sets[i] ?? []).every(s => s.completed);
            return (
              <button key={i} onClick={() => setExIdx(i)} data-testid={`button-goto-exercise-${i}`}
                style={{ flexShrink: 0, padding: "7px 11px", borderRadius: 999, fontSize: 12, cursor: "pointer",
                  border: `1px solid ${i === exIdx ? C.volt : C.seam}`, background: i === exIdx ? tint(C.volt, 14) : "transparent",
                  color: complete ? C.emerald : i === exIdx ? C.t1 : C.t3, display: "inline-flex", alignItems: "center", gap: 5 }}>
                {complete && <Ic n="check" sz={11} col={C.emerald} />}{i + 1}. {e.name}
              </button>
            );
          })}
        </div>

        {rest && <RestBar rest={rest} onDone={() => setRest(null)} onAdd={() => setRest(r => r ? { until: r.until + 15000, total: r.total + 15 } : r)} />}

        <Eyebrow>Exercise {exIdx + 1} of {plan.exercises.length}</Eyebrow>
        <h2 style={{ ...h1, fontSize: 28, margin: "4px 0 4px" }} data-testid={`text-current-exercise-${exIdx}`}>{ex.name}</h2>
        <div style={{ color: C.t3, fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
          Target {ex.sets} × {ex.reps}{ex.restSeconds ? ` · rest ${ex.restSeconds}s` : ""}
        </div>
        {ex.notes && <div style={{ color: C.t4, fontSize: 12, marginTop: 6, lineHeight: 1.5 }}>{ex.notes}</div>}
        {cat?.instructions && (
          <details style={{ marginTop: 8 }}>
            <summary style={{ color: C.volt, fontSize: 12, cursor: "pointer" }}>How to do it</summary>
            <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-line", marginTop: 6 }}>{cat.instructions}</div>
          </details>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 18 }}>
          {rows.map((s, si) => {
            const active = si === nextOpen;
            return (
              <div key={si} data-testid={`row-set-${exIdx}-${si}`}
                style={{ display: "flex", alignItems: "center", gap: 8, padding: 10, borderRadius: 14,
                  background: s.completed ? tint(C.emerald, 10) : C.ink2,
                  border: `1px solid ${s.completed ? tint(C.emerald, 35) : active ? tint(C.volt, 45) : C.seam}` }}>
                <span style={{ width: 28, textAlign: "center", color: s.completed ? C.emerald : C.t3, fontSize: 13, fontWeight: 700 }}>{si + 1}</span>
                <input type="number" inputMode="decimal" placeholder={weightUnit} value={s.weight}
                  onChange={e => updateSet(si, { weight: e.target.value })} data-testid={`input-weight-${exIdx}-${si}`}
                  style={numInput} aria-label={`Set ${si + 1} weight`} />
                <input inputMode="numeric" placeholder={ex.reps.length > 8 ? "reps" : ex.reps} value={s.reps}
                  onChange={e => updateSet(si, { reps: e.target.value })} data-testid={`input-reps-${exIdx}-${si}`}
                  style={numInput} aria-label={`Set ${si + 1} reps`} />
                <button onClick={() => s.completed ? updateSet(si, { completed: false }) : logSet(si)} data-testid={`button-log-set-${exIdx}-${si}`}
                  aria-label={s.completed ? `Undo set ${si + 1}` : `Log set ${si + 1}`}
                  style={{ width: 46, height: 42, borderRadius: 12, border: "none", cursor: "pointer", flexShrink: 0,
                    background: s.completed ? C.emerald : active ? C.volt : C.ink4, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  <Ic n="check" sz={18} col={s.completed || active ? "#0b0b0d" : C.t3} />
                </button>
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button onClick={() => setExIdx(i => Math.max(0, i - 1))} disabled={exIdx === 0} style={{ ...secondaryBtn, flex: 1, opacity: exIdx === 0 ? 0.4 : 1 }} data-testid="button-prev-exercise">
            <Ic n="chevL" sz={14} col={C.t2} /> Previous
          </button>
          <button onClick={() => setExIdx(i => Math.min(plan.exercises.length - 1, i + 1))} disabled={exIdx >= plan.exercises.length - 1}
            style={{ ...secondaryBtn, flex: 1, opacity: exIdx >= plan.exercises.length - 1 ? 0.4 : 1 }} data-testid="button-next-exercise">
            Next <Ic n="chevR" sz={14} col={C.t2} />
          </button>
        </div>

        <div style={{ marginTop: 22 }}>
          {confirmFinish && doneSets < totalSets ? (
            <div style={{ background: C.ink2, border: `1px solid ${C.seamB}`, borderRadius: 14, padding: 14 }} data-testid="card-confirm-finish">
              <div style={{ color: C.t1, fontSize: 14, fontWeight: 600 }}>Finish early?</div>
              <div style={{ color: C.t3, fontSize: 12, margin: "4px 0 12px" }}>{doneSets} of {totalSets} sets done. Everything you logged is saved.</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setConfirmFinish(false)} style={{ ...secondaryBtn, flex: 1 }}>Keep going</button>
                <div style={{ flex: 1 }}><Primary onClick={() => finish.mutate()} disabled={finish.isPending} testId="button-confirm-finish">{finish.isPending ? "Saving…" : "Finish"}</Primary></div>
              </div>
            </div>
          ) : (
            <Primary onClick={() => (doneSets < totalSets ? setConfirmFinish(true) : finish.mutate())} disabled={finish.isPending} testId="button-finish">
              {finish.isPending ? "Saving…" : doneSets === totalSets ? "Finish workout" : `Finish (${doneSets}/${totalSets})`}
            </Primary>
          )}
          <button onClick={() => setPhase("preview")} style={{ width: "100%", marginTop: 8, background: "transparent", border: "none", color: C.t4, fontSize: 12, padding: 8, cursor: "pointer" }} data-testid="button-back-to-plan">
            Back to plan
          </button>
        </div>
      </Page>
    );
  }

  // ── Done ──────────────────────────────────────────────────────────────
  if (phase === "done" && result) {
    return (
      <Page>
        <div style={{ textAlign: "center", paddingTop: 30 }}>
          <div style={{ width: 64, height: 64, borderRadius: 999, margin: "0 auto 18px", background: tint(C.emerald, 15), border: `1px solid ${tint(C.emerald, 40)}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Ic n="check" sz={28} col={C.emerald} />
          </div>
          <Eyebrow>Session complete</Eyebrow>
          <h1 style={{ ...h1, fontSize: 30 }} data-testid="text-done-title">Nice work.</h1>
          <p style={{ color: C.t3, fontSize: 13, margin: "6px 0 22px" }}>
            {result.saved ? "Logged to your history — it counts toward your streak." : "Done. We couldn't sync this one to your history."}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 24 }}>
            <Stat label="Minutes" value={String(result.minutes)} />
            <Stat label="Sets" value={String(result.sets)} />
            <Stat label={`Volume (${weightUnit})`} value={result.volume ? result.volume.toLocaleString() : "—"} />
          </div>
          <Primary onClick={() => setLocation("/train")} testId="button-done-train">Back to Train</Primary>
          <button onClick={() => { setPhase("setup"); setPlan(null); setSession(null); setResult(null); }}
            style={{ width: "100%", marginTop: 10, background: "transparent", border: "none", color: C.t3, fontSize: 13, padding: 8, cursor: "pointer" }} data-testid="button-done-another">
            Build another
          </button>
        </div>
      </Page>
    );
  }

  return null;
}

// ─── UI bits ───────────────────────────────────────────────────────────
const h1: CSSProperties = { color: C.t1, fontSize: 34, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.05, margin: "6px 0 0" };
const numInput: CSSProperties = {
  flex: 1, minWidth: 0, height: 42, borderRadius: 10, border: `1px solid ${C.seamB}`, background: C.ink,
  color: C.t1, fontSize: 16, fontWeight: 600, textAlign: "center", fontVariantNumeric: "tabular-nums",
};
const ghostIcon: CSSProperties = {
  width: 34, height: 34, borderRadius: 10, border: `1px solid ${C.seam}`, background: "transparent",
  display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0,
};
const secondaryBtn: CSSProperties = {
  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "13px 14px",
  borderRadius: 14, border: `1px solid ${C.seamB}`, background: C.ink2, color: C.t2, fontSize: 14, fontWeight: 500, cursor: "pointer",
};
function tile(on: boolean): CSSProperties {
  return {
    display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 12, cursor: "pointer",
    border: `1px solid ${on ? C.volt : C.seam}`, background: on ? tint(C.volt, 13) : C.ink2, color: on ? C.t1 : C.t3,
    transition: "border-color .15s, background .15s",
  };
}

function Page({ children }: { children: ReactNode }) {
  return <div style={{ maxWidth: 560, margin: "0 auto", padding: "18px 18px 110px" }}>{children}</div>;
}
function Eyebrow({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 10, letterSpacing: 2.6, textTransform: "uppercase", color: C.volt, fontWeight: 700 }}>{children}</div>;
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: C.t3, marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  );
}
function Chip({ children, on, onClick, testId, accent }: { children: ReactNode; on: boolean; onClick: () => void; testId?: string; accent?: boolean }) {
  return (
    <button onClick={onClick} aria-pressed={on} data-testid={testId}
      style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 999, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap",
        border: `1px ${accent ? "dashed" : "solid"} ${on || accent ? C.volt : C.seamB}`, background: on ? tint(C.volt, 15) : "transparent",
        color: on ? C.t1 : accent ? C.volt : C.t2, fontWeight: on ? 600 : 500 }}>
      {children}
    </button>
  );
}
function Pill({ children, accent }: { children: ReactNode; accent?: boolean }) {
  return <span style={{ padding: "5px 10px", borderRadius: 999, fontSize: 11, border: `1px solid ${accent ? tint(C.volt, 45) : C.seamB}`, color: accent ? C.volt : C.t2, fontVariantNumeric: "tabular-nums" }}>{children}</span>;
}
function Primary({ children, onClick, disabled, testId }: { children: ReactNode; onClick: () => void; disabled?: boolean; testId?: string }) {
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId}
      style={{ width: "100%", padding: "16px", borderRadius: 14, border: "none", background: C.volt, color: "#0b0b0d", fontSize: 15, fontWeight: 700, letterSpacing: 0.2, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.6 : 1 }}>
      {children}
    </button>
  );
}
function BackRow({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <button onClick={onBack} data-testid="button-back-settings"
      style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: "none", color: C.t3, fontSize: 13, padding: "0 0 14px", cursor: "pointer" }}>
      <Ic n="chevL" sz={14} col={C.t3} />{label}
    </button>
  );
}
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 14, padding: "14px 8px" }}>
      <div style={{ color: C.t1, fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      <div style={{ color: C.t4, fontSize: 9, letterSpacing: 1.6, textTransform: "uppercase", marginTop: 4 }}>{label}</div>
    </div>
  );
}

function RestBar({ rest, onDone, onAdd }: { rest: { until: number; total: number }; onDone: () => void; onAdd: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((rest.until - now) / 1000));
  useEffect(() => {
    if (left === 0) {
      try { navigator.vibrate?.(200); } catch { /* unsupported */ }
      onDone();
    }
  }, [left, onDone]);
  const pct = Math.min(100, (left / Math.max(1, rest.total)) * 100);
  return (
    <div data-testid="card-rest-timer" style={{ position: "sticky", top: 8, zIndex: 5, marginBottom: 16, background: C.ink2, border: `1px solid ${tint(C.amber, 40)}`, borderRadius: 14, padding: "10px 12px", display: "flex", alignItems: "center", gap: 12, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, bottom: 0, height: 2, width: `${pct}%`, background: C.amber, transition: "width .25s linear" }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 9, letterSpacing: 2, textTransform: "uppercase", color: C.amber, fontWeight: 700 }}>Rest</div>
        <div style={{ color: C.t1, fontSize: 24, fontWeight: 700, fontVariantNumeric: "tabular-nums" }} data-testid="text-rest-remaining">
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </div>
      </div>
      <button onClick={onAdd} style={{ ...secondaryBtn, padding: "8px 10px", fontSize: 12 }} data-testid="button-rest-add">+15s</button>
      <button onClick={onDone} style={{ ...secondaryBtn, padding: "8px 12px", fontSize: 12 }} data-testid="button-skip-rest">Skip</button>
    </div>
  );
}

export type { QuickExercise };
