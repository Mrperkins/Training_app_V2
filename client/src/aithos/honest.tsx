/* eslint-disable */
// @ts-nocheck
// Shared athlete screens for every Aithōs skin (atlas / ember / clinic).
//
// The skins supply tokens, fonts, header, tab bar and screen frame (a "kit");
// this module supplies the five screens once, so all skins show identical,
// truthful content: real data or an honest empty state — never prototype
// values — and native logging sheets instead of detours to legacy pages.
import { friendlyError } from "@/lib/errors";
import { WEARABLES_ENABLED } from "@shared/features";
import { useClearancePending } from "@/components/medical-gate";
import { WeeklyCheckinCard } from "@/components/weekly-checkin-card";
import { PlanLockCard, usePlanLocked } from "@/components/plan-lock";
import { useTenant } from "@/lib/tenant";
import { brandAccents } from "@shared/white-label";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Icon } from "./runtime";
import { useAithosData } from "./data";
import { asDate } from "@/lib/dates";
import { GOAL_PROFILES, goalOfProfile } from "@shared/training-goals";
import { GOAL_TEMPLATES } from "@shared/catalog/recommend";
import { useCapabilities, AI_ONLY_PATHS } from "@/lib/capabilities";
import { TrainWithTodayCard } from "@/pages/train-with";
import { BuddiesTodayStrip } from "@/pages/buddies";

const KitCtx = createContext(null);
const useKit = () => useContext(KitCtx);

export function Skinned({ kit, mode, children }) {
  const { tenant } = useTenant();
  const brand = tenant?.brandColorHex ?? null;
  const T = useMemo(() => {
    const t = kit.tokens(mode);
    return brand ? { ...t, ...brandAccents(brand, t.bg) } : t;
  }, [kit, mode, brand]);
  return <KitCtx.Provider value={{ K: kit, T, mode }}>{children}</KitCtx.Provider>;
}

// ── Primitives ─────────────────────────────────────────────────────
function Panel({ children, pad = 18, style, onClick, testId }) {
  const { K, T } = useKit();
  return (
    <div onClick={onClick} data-testid={testId} style={{
      background: T.surface, borderRadius: K.radius, border: `1px solid ${T.line}`,
      padding: pad, ...(onClick ? { cursor: "pointer" } : null), ...style,
    }}>{children}</div>
  );
}
function Label({ children, style }) {
  const { K, T } = useKit();
  return <div style={{ fontFamily: K.labelFont, fontSize: K.labelSize, letterSpacing: K.labelLS,
    color: T.t3, textTransform: "uppercase", fontWeight: 500, ...style }}>{children}</div>;
}
function Num({ children, size = 24, color, style }) {
  const { K, T } = useKit();
  return <span style={{ fontFamily: K.numFont, fontSize: size, fontWeight: 500, color: color || T.t1,
    letterSpacing: "-0.02em", lineHeight: 1, fontVariantNumeric: "tabular-nums", ...style }}>{children}</span>;
}
function Body({ children, size = 13, color, style, testId }: { children?: any; size?: number; color?: string; style?: any; testId?: string }) {
  const { K, T } = useKit();
  return <div data-testid={testId} style={{ fontFamily: K.font.body, fontSize: size, color: color || T.t2, lineHeight: 1.5, ...style }}>{children}</div>;
}
function Metric({ label, value, unit, note }) {
  const { K, T } = useKit();
  return (
    <div>
      <Label>{label}</Label>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginTop: 6 }}>
        <Num size={22}>{value}</Num>
        {unit && <span style={{ fontFamily: K.font.mono, fontSize: 11, color: T.t3 }}>{unit}</span>}
      </div>
      {note ? <div style={{ fontFamily: K.font.mono, fontSize: 10, color: T.t3, marginTop: 4 }}>{note}</div> : null}
    </div>
  );
}
function Btn({ children, onClick, primary, disabled, style, testId }) {
  const { K, T } = useKit();
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId} style={{
      padding: "12px 16px", borderRadius: Math.min(K.radius, 12), cursor: disabled ? "default" : "pointer",
      fontFamily: K.font.body, fontSize: 13, fontWeight: 500, opacity: disabled ? 0.5 : 1,
      background: primary ? T.t1 : "transparent", color: primary ? T.bg : T.t1,
      border: primary ? "none" : `1px solid ${T.line}`, ...style,
    }}>{children}</button>
  );
}
// Actions pointing at a feature the coach switched off for their app are hidden.
function teamRosterLine(hasFeature) {
  const r = ["Head Coach", ...(hasFeature("nutrition") ? ["Nutritionist"] : []), ...(hasFeature("recovery") ? ["Recovery Coach", "Rehab Coach"] : [])];
  return `Your ${r.length > 1 ? `${r.slice(0, -1).join(", ")} and ${r[r.length - 1]}` : r[0]}`;
}

function noProgramCopy(tenant, canBuild, where) {
  if (tenant && !canBuild) return `${tenant.appName} sets up your program. It shows up here as soon as it's assigned — or browse the programs available to you.`;
  const who = tenant ? tenant.appName : "Aithōs";
  return where === "home"
    ? `Pick a program or let ${who} build one around your goal, and today's session appears here.`
    : `Choose a program or have ${who} build one from your goal, equipment and schedule.`;
}

function useVisibleActions(actions) {
  const { isEnabled } = useTenant();
  const caps = useCapabilities();
  return actions.filter((a) => !a.to || (isEnabled(a.to) && (caps.ai || !AI_ONLY_PATHS.includes(a.to))));
}

function Empty({ title, body, actions: allActions = [], testId }) {
  const actions = useVisibleActions(allActions);
  const { T } = useKit();
  return (
    <Panel testId={testId}>
      <div style={{ color: T.t1, fontSize: 15, fontWeight: 500 }}>{title}</div>
      <Body style={{ marginTop: 6 }}>{body}</Body>
      {actions.length > 0 && (
        <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
          {actions.map((a, i) => <Btn key={a.label} primary={i === 0} onClick={a.onClick}>{a.label}</Btn>)}
        </div>
      )}
    </Panel>
  );
}

// Onboarding picks a program for the athlete (user_profiles.recommended_program_id)
// but never started it, so Today opened on "No program running". Offer it
// as a one-tap start; fall back to the generic empty state otherwise.
function NoProgram({ testId, body, go }) {
  const { K, T } = useKit();
  const { data: profile } = useQuery<any>({ queryKey: ["/api/profile"] });
  const { data: programs } = useQuery<any[]>({ queryKey: ["/api/programs"] });
  const caps = useCapabilities();
  const { isEnabled } = useTenant();
  // Mirrors useVisibleActions for the "Build with AI" action, so the copy
  // never mentions building when that button is hidden.
  const canBuildWithAi = caps.ai && isEnabled("/ai-program");
  const goal = profile ? goalOfProfile(profile) : null;
  // Return to activity is never offered a catalog template, even one stored
  // before 2026-12-18 or by a route that switched pathway without re-picking.
  const rec = goal !== "return_to_activity" && profile?.recommendedProgramId ? programs?.find((p) => p.id === profile.recommendedProgramId) : null;
  // Name the goal only when the stored template really is one of its picks
  // (older rows were ranked by the calorie bucket).
  const pickedForGoal = !!(goal && rec && GOAL_TEMPLATES[goal].includes(rec.type));
  const start = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/user-programs", { programId: rec.id, currentWeek: 1, currentDay: 1, isActive: true })).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/active-program"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user-programs"] });
    },
  });
  if (!rec) {
    // Return to activity gets no template (none in the catalog is written
    // for it; shared/catalog/recommend.ts) — say so instead of leaving her
    // to wonder why nothing was picked.
    const clinical = ["rehab", "postpartum", "intrapartum"].includes(profile?.pathway);
    const build = canBuildWithAi ? (clinical ? "Build one around your pathway's limits, or browse" : "Build one around your limits, or browse") : "Browse";
    const rtaBody = "No ready-made program is written for a return to activity, so none is picked for you. "
      + (clinical ? `${build} programs: each one lists the exercises that conflict with your pathway.` : `${build} programs yourself.`);
    return <Empty testId={testId} title="No program running" body={goal === "return_to_activity" ? rtaBody : body}
      actions={[{ label: "Build with AI", to: "/ai-program", onClick: () => go("/ai-program") }, { label: "Browse programs", to: "/programs", onClick: () => go("/programs") }]} />;
  }
  const meta = [rec.daysPerWeek ? `${rec.daysPerWeek} days a week` : null, rec.totalWeeks ? `${rec.totalWeeks} weeks` : null].filter(Boolean).join(" · ");
  return (
    <Panel testId={`${testId}-recommended`}>
      <Label>Recommended for you</Label>
      <div style={{ color: T.t1, fontSize: 20, fontWeight: 500, marginTop: 6, ...(K.titleStyle || {}) }}>{rec.name}</div>
      {meta && <Body size={12} style={{ marginTop: 4 }}>{meta}</Body>}
      <Body style={{ marginTop: 8 }} testId={`${testId}-recommended-why`}>{pickedForGoal ? `Picked for ${GOAL_PROFILES[goal].label.toLowerCase()}, your schedule and your equipment.` : "Picked from your answers during setup."} Start it now and your first session is ready today.</Body>
      {start.isError && <Body size={12} style={{ marginTop: 8, color: T.t2 }}>Couldn't start it. Try again.</Body>}
      <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        <Btn primary style={{ flex: 1 }} disabled={start.isPending} onClick={() => start.mutate()} testId="button-start-recommended">
          {start.isPending ? "Starting…" : "Start this plan"}
        </Btn>
        <Btn onClick={() => go("/programs")}>See others</Btn>
      </div>
    </Panel>
  );
}
function Line({ data, h = 80, w = 320, color }) {
  const { T } = useKit();
  if (!data || data.length < 2) return null;
  const min = Math.min(...data), max = Math.max(...data);
  const pad = (max - min) * 0.15 || 1;
  const lo = min - pad, hi = max + pad;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - ((v - lo) / (hi - lo)) * h]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const c = color || T.accent;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: "block" }}>
      {[0.25, 0.5, 0.75].map(p => <line key={p} x1="0" x2={w} y1={h * p} y2={h * p} stroke={T.line} />)}
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={c} opacity="0.1" />
      <path d={d} stroke={c} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="3" fill={c} />
    </svg>
  );
}
function Ring({ value, size = 104, stroke = 6, label }) {
  const { K, T } = useKit();
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(value / 100, 1));
  return (
    <div style={{ position: "relative", width: size, height: size, flex: `0 0 ${size}px` }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={T.line} strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={T.accent} strokeWidth={stroke} fill="none"
          strokeDasharray={`${pct * c} ${c}`} strokeLinecap="round" />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <Num size={size * 0.32}>{Math.round(value)}</Num>
        {label && <span style={{ fontFamily: K.font.mono, fontSize: 9, color: T.t3, textTransform: "uppercase", letterSpacing: "0.14em", marginTop: 4 }}>{label}</span>}
      </div>
    </div>
  );
}
function Bar({ pct, color }) {
  const { T } = useKit();
  return (
    <div style={{ height: 5, borderRadius: 3, background: T.chip, overflow: "hidden" }}>
      <div style={{ width: `${Math.max(0, Math.min(pct, 100))}%`, height: "100%", background: color || T.accent, borderRadius: 3 }} />
    </div>
  );
}
function WeekStrip({ done }) {
  const { K, T } = useKit();
  const names = ["M", "T", "W", "T", "F", "S", "S"];
  const todayIdx = (new Date().getDay() + 6) % 7;
  return (
    <div style={{ display: "flex", gap: 8 }}>
      {names.map((n, i) => (
        <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <div style={{ width: "100%", height: 36, borderRadius: 6, background: done[i] ? T.accent : T.chip,
            outline: i === todayIdx ? `1px solid ${T.t3}` : "none", outlineOffset: 1 }} />
          <span style={{ fontFamily: K.font.mono, fontSize: 9, color: i === todayIdx ? T.t1 : T.t3 }}>{n}</span>
        </div>
      ))}
    </div>
  );
}

// ── Bottom sheet + fields ──────────────────────────────────────────
function Sheet({ open, onClose, title, children }) {
  const { K, T } = useKit();
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 80 }} data-testid="aithos-sheet">
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "88dvh", overflow: "auto",
        background: T.bg, borderTop: `1px solid ${T.line}`, borderRadius: `${K.radius + 6}px ${K.radius + 6}px 0 0`,
        padding: "18px 20px max(24px, env(safe-area-inset-bottom))", color: T.t1, fontFamily: K.font.body }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ fontSize: 17, fontWeight: 500 }}>{title}</div>
          <button onClick={onClose} aria-label="Close" style={{ background: "transparent", border: "none", color: T.t2, fontSize: 22, cursor: "pointer", lineHeight: 1 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Field({ label, value, onChange, type = "text", placeholder, testId, inputMode }) {
  const { K, T } = useKit();
  return (
    <label style={{ display: "block" }}>
      <Label style={{ marginBottom: 6 }}>{label}</Label>
      <input value={value} onChange={e => onChange(e.target.value)} type={type} inputMode={inputMode}
        placeholder={placeholder} data-testid={testId}
        style={{ width: "100%", boxSizing: "border-box", padding: "11px 12px", borderRadius: 10, fontSize: 15,
          background: T.surface, color: T.t1, border: `1px solid ${T.line}`, fontFamily: K.font.body, outline: "none" }} />
    </label>
  );
}
function Chips({ options, value, onChange }) {
  const { K, T } = useKit();
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {options.map(o => {
        const on = o.value === value;
        return <button key={o.value} onClick={() => onChange(o.value)} style={{
          padding: "7px 12px", borderRadius: 99, fontFamily: K.font.body, fontSize: 12, cursor: "pointer",
          background: on ? T.t1 : "transparent", color: on ? T.bg : T.t2, border: `1px solid ${on ? T.t1 : T.line}`,
        }}>{o.label}</button>;
      })}
    </div>
  );
}

// ── Log meal (food search + manual) ────────────────────────────────
const MEAL_TYPES = [
  { value: "breakfast", label: "Breakfast" }, { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" }, { value: "snack", label: "Snack" },
];
function defaultMealType() {
  const h = new Date().getHours();
  return h < 10 ? "breakfast" : h < 15 ? "lunch" : h < 20 ? "dinner" : "snack";
}
function LogMealSheet({ open, onClose }) {
  const D = useAithosData();
  const { K, T } = useKit();
  const [tab, setTab] = useState("search");
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [mealType, setMealType] = useState(defaultMealType());
  const [picked, setPicked] = useState(null);
  const [grams, setGrams] = useState("100");
  const [f, setF] = useState({ name: "", kcal: "", p: "", c: "", fat: "" });
  const [err, setErr] = useState("");
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { if (open) { setTab("search"); setErr(""); setPicked(null); setQ(""); setF({ name: "", kcal: "", p: "", c: "", fat: "" }); } }, [open]);
  const { data: found, isFetching } = useQuery({
    queryKey: ["/api/foods/search", dq],
    queryFn: async () => {
      const r = await fetch(`/api/foods/search?q=${encodeURIComponent(dq)}`, { credentials: "include" });
      if (!r.ok) throw new Error("search failed");
      return (await r.json()).results ?? [];
    },
    enabled: open && tab === "search" && dq.length >= 2, staleTime: 5 * 60_000, retry: false,
  });
  const g = Math.max(0, Number(grams) || 0);
  const scale = (v) => Math.round(((v ?? 0) * g) / 100 * 10) / 10;
  const submit = async (m) => {
    setErr("");
    try { await D.logMeal({ mealType, ...m }); onClose(); }
    catch (e) { setErr(friendlyError(e)); }
  };
  const num = (s) => (s === "" ? 0 : Number(s));
  const manualOk = f.name.trim() && f.kcal !== "" && [f.kcal, f.p, f.c, f.fat].every(v => v === "" || (Number(v) >= 0 && Number.isFinite(Number(v))));
  return (
    <Sheet open={open} onClose={onClose} title="Log a meal">
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Chips options={MEAL_TYPES} value={mealType} onChange={setMealType} />
        <Chips options={[{ value: "search", label: "Search foods" }, { value: "manual", label: "Enter manually" }]} value={tab} onChange={setTab} />
        {tab === "search" ? (
          picked ? (
            <>
              <div>
                <div style={{ fontSize: 15, fontWeight: 500 }}>{picked.name}</div>
                {picked.brand ? <Body size={12}>{picked.brand}</Body> : null}
              </div>
              <Field label="Amount (g)" value={grams} onChange={setGrams} inputMode="decimal" testId="input-meal-grams" />
              <Body size={13} color={T.t1}>
                {Math.round(scale(picked.per100g.calories))} kcal · P {scale(picked.per100g.proteinG)} · C {scale(picked.per100g.carbsG)} · F {scale(picked.per100g.fatG)}
              </Body>
              <div style={{ display: "flex", gap: 8 }}>
                <Btn onClick={() => setPicked(null)}>Back</Btn>
                <Btn primary disabled={!g || D.logMealPending} testId="button-save-meal" style={{ flex: 1 }}
                  onClick={() => submit({ foodName: picked.name, calories: Math.round(scale(picked.per100g.calories)),
                    proteinG: scale(picked.per100g.proteinG), carbsG: scale(picked.per100g.carbsG), fatG: scale(picked.per100g.fatG),
                    source: "food_db" })}>Add to today</Btn>
              </div>
            </>
          ) : (
            <>
              <Field label="Food" value={q} onChange={setQ} placeholder="e.g. chicken breast, oats" testId="input-food-search" />
              {dq.length < 2 ? <Body size={12}>Type at least two letters to search.</Body>
                : isFetching ? <Body size={12}>Searching…</Body>
                : (found ?? []).length === 0 ? (
                  <Body size={12}>No matches. <span onClick={() => { setTab("manual"); setF(x => ({ ...x, name: q })); }} style={{ color: T.accent, cursor: "pointer" }}>Enter it manually</span>.</Body>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {found.map((r, i) => (
                      <div key={i} onClick={() => { setPicked(r); setGrams(String(Math.round(r.servingG || 100))); }}
                        style={{ padding: "11px 0", borderBottom: `1px solid ${T.line2}`, cursor: "pointer" }}>
                        <div style={{ fontSize: 14, color: T.t1 }}>{r.name}</div>
                        <Body size={11}>{Math.round(r.per100g?.calories ?? 0)} kcal / 100 g{r.brand ? ` · ${r.brand}` : ""}</Body>
                      </div>
                    ))}
                  </div>
                )}
            </>
          )
        ) : (
          <>
            <Field label="Name" value={f.name} onChange={v => setF({ ...f, name: v })} testId="input-meal-name" />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Calories" value={f.kcal} onChange={v => setF({ ...f, kcal: v })} inputMode="numeric" testId="input-meal-kcal" />
              <Field label="Protein (g)" value={f.p} onChange={v => setF({ ...f, p: v })} inputMode="decimal" />
              <Field label="Carbs (g)" value={f.c} onChange={v => setF({ ...f, c: v })} inputMode="decimal" />
              <Field label="Fat (g)" value={f.fat} onChange={v => setF({ ...f, fat: v })} inputMode="decimal" />
            </div>
            <Btn primary disabled={!manualOk || D.logMealPending} testId="button-save-meal"
              onClick={() => submit({ foodName: f.name.trim(), calories: Math.round(num(f.kcal)), proteinG: num(f.p), carbsG: num(f.c), fatG: num(f.fat) })}>
              Add to today
            </Btn>
          </>
        )}
        {err && <Body size={12} color={T.alert}>{err}</Body>}
      </div>
    </Sheet>
  );
}

// ── Add supplement (catalog + custom) ──────────────────────────────
function AddSupplementSheet({ open, onClose }) {
  const D = useAithosData();
  const { T } = useKit();
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [err, setErr] = useState("");
  const { data: catalog } = useQuery({
    queryKey: ["/api/supplements/catalog"], enabled: open, staleTime: 10 * 60_000, retry: false,
    queryFn: async () => { const r = await fetch("/api/supplements/catalog", { credentials: "include" }); if (!r.ok) throw new Error(); return r.json(); },
  });
  const have = new Set(D.supplements.map(s => (s.name || "").toLowerCase()));
  const add = async (p) => { setErr(""); try { await D.addSupplement(p); setName(""); setDose(""); onClose(); } catch (e) { setErr(friendlyError(e) || "Couldn't add that."); } };
  return (
    <Sheet open={open} onClose={onClose} title="Add a supplement">
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {(catalog ?? []).length > 0 && (
          <div>
            <Label style={{ marginBottom: 6 }}>From the evidence catalog</Label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {catalog.filter(c => !have.has((c.name || "").toLowerCase())).slice(0, 24).map(c => (
                <button key={c.key} onClick={() => add({ name: c.name, catalogKey: c.key })} disabled={D.addSupplementPending}
                  style={{ padding: "7px 12px", borderRadius: 99, border: `1px solid ${T.line}`, background: "transparent", color: T.t1, fontSize: 12, cursor: "pointer" }}>
                  + {c.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <Label>Or add your own</Label>
        <Field label="Name" value={name} onChange={setName} testId="input-supplement-name" />
        <Field label="Dose" value={dose} onChange={setDose} placeholder="e.g. 5 g daily" testId="input-supplement-dose" />
        <Btn primary disabled={!name.trim() || D.addSupplementPending} onClick={() => add({ name: name.trim(), dose: dose.trim() })} testId="button-save-supplement">Add supplement</Btn>
        {err && <Body size={12} color={T.alert}>{err}</Body>}
      </div>
    </Sheet>
  );
}

// ───────────────────────────────────────────────────────────────────
// SCREENS
// ───────────────────────────────────────────────────────────────────
const NO_TARGETS_NOTE = "You don't have personal targets yet. Add your height, weight and goal and I'll set them. Until then, log what you eat so the whole team can see it.";

// The coaching team speaking on a screen: each line is attributed to the
// specialist who owns it, all drawn from the same daily team plan.
function TeamVoice({ title = "Your team today", lines, actions: allActions = [], testId }) {
  const actions = useVisibleActions(allActions);
  const { K, T } = useKit();
  const shown = lines.filter(l => l && l.text);
  return (
    <Panel testId={testId}>
      <Label>{title}</Label>
      <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
        {shown.map(l => (
          <div key={l.role}>
            <div style={{ fontFamily: K.font.mono, fontSize: 10, letterSpacing: "0.12em", textTransform: "uppercase", color: T.accent }}>{l.role}</div>
            <Body size={13} color={T.t1} style={{ marginTop: 3 }}>{l.text}</Body>
          </div>
        ))}
      </div>
      {actions.length > 0 && (
        <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
          {actions.map((a, i) => <Btn key={a.label} primary={i === 0} onClick={a.onClick} testId={a.testId}>{a.label}</Btn>)}
        </div>
      )}
    </Panel>
  );
}

function Frame({ active, kicker, title, sub, children }) {
  const { K, T } = useKit();
  const { Screen, Header } = K;
  return (
    <Screen T={T} active={active}>
      {/* Phone-first column; on tablets/desktop it stays a readable width
          instead of stretching every card across the screen. */}
      <div style={{ width: "100%", maxWidth: 620, margin: "0 auto" }}>
        <Header T={T} kicker={kicker} title={title} sub={sub} />
        <div style={{ padding: "0 22px", display: "flex", flexDirection: "column", gap: 12 }}>
          {children}
          <div style={{ height: 12 }} />
        </div>
      </div>
    </Screen>
  );
}
const kcal = (n) => Math.round(n).toLocaleString("en-US");

// The plan for today, as the one card that answers "what do I do now?":
// the directive in plain words, what the session costs in time, what the
// Daily Synthesis changed and why, and — when it would change the plan —
// the 30-second check-in. On a rest directive the recovery session replaces
// the lift (the server's forced-rest gate refuses the workout anyway).
const DIRECTIVE_COPY = {
  full: { label: "Full session", tone: "pos" },
  reduce: { label: "Lighter today", tone: "warn" },
  deload: { label: "Deload", tone: "warn" },
  rest: { label: "Rest day", tone: "alert" },
};
function DirectiveChip({ directive }) {
  const { K, T } = useKit();
  const d = DIRECTIVE_COPY[directive];
  if (!d) return null;
  const color = d.tone === "pos" ? T.pos : d.tone === "alert" ? T.alert : (T.warn || T.accent);
  return (
    <span data-testid="chip-today-directive" style={{
      display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 99,
      border: `1px solid ${color}`, color, fontFamily: K.font.mono, fontSize: 10, letterSpacing: "0.12em",
      textTransform: "uppercase", whiteSpace: "nowrap",
    }}>
      <span aria-hidden style={{ width: 6, height: 6, borderRadius: 99, background: color }} />
      {d.label}
    </span>
  );
}
function TodayPlan({ wk, go }) {
  const D = useAithosData();
  const { K, T } = useKit();
  const directive = D.directive;
  const adj = wk.adjustment;
  const rest = directive === "rest";
  const recoverySession = D.synthesis?.recovery?.session ?? [];
  const meta = [
    wk.block,
    `${wk.exercises.length} exercise${wk.exercises.length === 1 ? "" : "s"}`,
    wk.totalSets ? `${wk.totalSets} sets` : null,
    wk.duration ? `~${wk.duration} min` : null,
  ].filter(Boolean).join(" · ");
  const why = adj?.reason || D.synthesis?.training?.note;
  if (useClearancePending()) {
    return (
      <Panel pad={20} testId="card-today-session">
        <Label>Today's plan</Label>
        <div style={{ fontSize: 22, fontWeight: 500, color: T.t1, marginTop: 8, lineHeight: 1.2, ...(K.titleStyle || {}) }}>See a doctor before you train</div>
        <Body size={13} style={{ marginTop: 6 }}>Your health screen flagged something that needs checking. Workouts are paused until you're cleared.</Body>
        <Btn primary style={{ marginTop: 16, width: "100%" }} onClick={() => go("/workout")} testId="button-clearance-next">What to do next</Btn>
      </Panel>
    );
  }
  return (
    <Panel pad={20} testId="card-today-session">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Label>Today's plan</Label>
        <DirectiveChip directive={directive} />
      </div>
      <div style={{ fontSize: 22, fontWeight: 500, color: T.t1, marginTop: 8, lineHeight: 1.2, ...(K.titleStyle || {}) }}>
        {rest ? "Recover today" : wk.name}
      </div>
      <Body size={12} style={{ marginTop: 4 }}>
        <span data-testid="text-today-session-meta">{rest ? `${wk.name} moves to your next training day` : meta}</span>
      </Body>

      {!rest && adj && (
        <div data-testid="text-today-adjustment" style={{
          marginTop: 14, padding: "10px 12px", borderRadius: Math.min(K.radius, 10),
          borderLeft: `3px solid ${T.warn || T.accent}`, background: T.chip,
        }}>
          <Body size={13} color={T.t1}>{adj.headline}</Body>
          {why && <Body size={12} style={{ marginTop: 4 }}>Why: {why}</Body>}
        </div>
      )}

      {rest && recoverySession.length > 0 && (
        <div style={{ marginTop: 12 }} data-testid="list-today-recovery">
          {recoverySession.slice(0, 4).map((r, i, arr) => (
            <div key={r.modality} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0",
              borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : "none" }}>
              <span style={{ color: T.t1, fontSize: 13 }}>{r.label}</span>
              {r.durationMin ? <span style={{ fontFamily: K.font.mono, fontSize: 11, color: T.t3 }}>{r.durationMin} min</span> : null}
            </div>
          ))}
        </div>
      )}

      {D.checkedInToday === false && (
        <div data-testid="card-today-checkin" style={{
          marginTop: 14, paddingTop: 14, borderTop: `1px solid ${T.line2}`,
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap",
        }}>
          <div style={{ flex: "1 1 160px", minWidth: 0 }}>
            <div style={{ color: T.t1, fontSize: 14, fontWeight: 500 }}>How are you today?</div>
            <Body size={12}>
              {WEARABLES_ENABLED && D.objectiveReadiness
                ? "Your wearable covers the numbers — 30 seconds on how you feel completes the picture."
                : "30 seconds on sleep, stress and soreness sets today's load."}
            </Body>
          </div>
          <Btn onClick={() => go("/recovery")} testId="button-today-checkin">Check in</Btn>
        </div>
      )}

      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        {rest ? (
          <>
            <Btn onClick={() => go("/train")}>See the plan</Btn>
            <Btn primary style={{ flex: 1 }} onClick={() => go("/recovery/tools")} testId="button-start-recovery">Start recovery</Btn>
          </>
        ) : (
          <>
            <Btn onClick={() => go("/train")}>Preview</Btn>
            <Btn primary style={{ flex: 1 }} onClick={() => go("/workout")} testId="button-begin-session">
              {directive === "deload" ? "Begin deload session" : directive === "reduce" ? "Begin lighter session" : "Begin session"}
            </Btn>
          </>
        )}
      </div>
    </Panel>
  );
}

function FuelSummary({ onLog }) {
  const D = useAithosData();
  const { T } = useKit();
  const pct = D.kcalTarget ? (D.kcalConsumed / D.kcalTarget) * 100 : 0;
  if (usePlanLocked("nutrition")) return <PlanLockCard feature="nutrition" />;
  return (
    <Panel>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <Label>Fuel · today</Label>
        <span onClick={onLog} style={{ color: T.accent, fontSize: 12, cursor: "pointer" }}>+ Log meal</span>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 10 }}>
        <Num size={26}>{kcal(D.kcalConsumed)}</Num>
        <Body size={12}>{D.kcalTarget ? `of ${kcal(D.kcalTarget)} kcal` : "kcal logged"}</Body>
      </div>
      {D.kcalTarget ? <div style={{ marginTop: 10 }}><Bar pct={pct} /></div> : null}
    </Panel>
  );
}

export function HomeScreen() {
  const caps = useCapabilities();
  const D = useAithosData();
  const { K, T } = useKit();
  const [, go] = useLocation();
  const { tenant, hasFeature } = useTenant();
  const [meal, setMeal] = useState(false);
  const wk = D.todayWorkout;
  return (
    <Frame active="home" kicker={D.kickerShort}
      title={D.firstName ? `${D.greeting}, ${D.firstName}.` : `${D.greeting}.`}
      sub={D.live.anyData ? (D.synthesis?.headline ?? undefined) : "Your day fills in as you train, eat and log recovery."}>
      {wk ? (
        <TodayPlan wk={wk} go={go} />
      ) : (
        <>
          <NoProgram testId="empty-session" go={go} body={noProgramCopy(tenant, hasFeature("ai_programs"), "home")} />
          <Btn onClick={() => go("/quick-workout")} testId="button-today-quick-workout">Just train now — quick workout</Btn>
        </>
      )}

      {D.live.recovery ? (
        <Panel pad={20}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            {D.readiness != null && <Ring value={D.readiness} label={D.readinessLabel} />}
            <div style={{ flex: 1, display: "grid", gap: 12 }}>
              {D.hrv !== "—" && <Metric label="HRV" value={D.hrv} unit="ms" note={D.hrvDelta} />}
              {D.rhr !== "—" && <Metric label="Resting HR" value={D.rhr} unit="bpm" />}
              {D.sleep !== "—" && <Metric label="Sleep" value={D.sleep} unit="h" note={D.sleepQuality} />}
            </div>
          </div>
        </Panel>
      ) : wk && D.checkedInToday != null ? null : (
        <Empty testId="empty-recovery" title="Recovery isn't tracked yet"
          body={`Log last night's sleep${WEARABLES_ENABLED ? " or connect a wearable" : " or check in"} and your readiness shows up here. Until then, train as programmed.`}
          actions={[{ label: "Daily check-in", to: "/recovery", onClick: () => go("/recovery") }, { label: "Log sleep", to: "/sleep", onClick: () => go("/sleep") }, ...(WEARABLES_ENABLED ? [{ label: "Connect a wearable", to: "/connections", onClick: () => go("/connections") }] : [])]} />
      )}


      <WeeklyCheckinCard />
      {!tenant && <TrainWithTodayCard />}
      {hasFeature("community") && <BuddiesTodayStrip />}

      {D.live.anyData && D.synthesis ? (
        <TeamVoice testId="card-team-today"
          lines={[
            { role: "Head Coach", text: D.synthesis.training?.note },
            { role: "Nutritionist", text: D.targetsConfigured ? D.synthesis.nutrition?.note : NO_TARGETS_NOTE },
            { role: "Recovery Coach", text: D.synthesis.recovery?.note },
          ]}
          actions={[{ label: "Talk to your team", to: "/aithos-coach", onClick: () => go("/aithos-coach"), testId: "button-talk-team" }]} />
      ) : caps.ai ? (
        <Panel testId="card-team-intro">
          <Label>Your coaching team</Label>
          <Body size={13} color={T.t1} style={{ marginTop: 8 }}>
            {teamRosterLine(hasFeature)} work from one shared plan and one conversation. Tell them your goal and they'll take it from there.
          </Body>
          <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
            <Btn primary onClick={() => go("/aithos-coach")} testId="button-talk-team">Talk to your team</Btn>
            <Btn onClick={() => go("/coach-hub")}>Meet the team</Btn>
          </div>
        </Panel>
      ) : null}

      {D.live.history && (
        <Panel>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <Label>This week</Label>
            <Body size={12}>{D.sessionsThisWeek} session{D.sessionsThisWeek === 1 ? "" : "s"}{D.streak > 1 ? ` · ${D.streak}-week streak` : ""}</Body>
          </div>
          <WeekStrip done={D.weekDone} />
        </Panel>
      )}

      <FuelSummary onLog={() => setMeal(true)} />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Panel onClick={() => go("/coach-hub")} testId="card-today-coach-team">
          <Icon name="sparkle" size={16} color={T.accent} />
          <div style={{ color: T.t1, fontSize: 14, fontWeight: 500, marginTop: 10 }}>Meet your team</div>
          <Body size={12} style={{ marginTop: 2 }}>Who does what, and how they share one plan</Body>
        </Panel>
        <Panel onClick={() => go("/profile?pathway=change")}>
          <Label>Pathway</Label>
          <div style={{ color: T.t1, fontSize: 15, fontWeight: 500, marginTop: 10 }}>{D.pathwayLabel}</div>
          <Body size={11} color={T.accent} style={{ marginTop: 6 }}>Change</Body>
        </Panel>
      </div>
      <LogMealSheet open={meal} onClose={() => setMeal(false)} />
    </Frame>
  );
}

export function RecoveryScreen() {
  const D = useAithosData();
  const { T } = useKit();
  const [, go] = useLocation();
  const rec = D.live.anyData ? D.synthesis?.recovery : null;
  return (
    <Frame active="recovery" kicker={`Recovery · ${D.kickerShort}`} title={D.live.recovery ? `${D.readinessLabel}.` : "Recovery"}
      sub={D.live.recovery ? undefined : "Nothing logged yet."}>
      {!D.live.recovery ? (
        <Empty testId="empty-recovery" title="No recovery data yet"
          body={WEARABLES_ENABLED ? "Readiness, HRV and sleep trends build from what you log. Enter last night's sleep, or connect a wearable to sync automatically." : "Readiness and sleep trends build from what you log. Start with a daily check-in or last night's sleep."}
          actions={[{ label: "Daily check-in", to: "/recovery", onClick: () => go("/recovery") }, { label: "Log sleep", to: "/sleep", onClick: () => go("/sleep") }, ...(WEARABLES_ENABLED ? [{ label: "Connect a wearable", to: "/connections", onClick: () => go("/connections") }] : [])]} />
      ) : (
        <>
          <Panel pad={22}>
            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
              {D.readiness != null && <Ring value={D.readiness} size={124} stroke={7} label="Readiness" />}
              <div style={{ flex: 1, display: "grid", gap: 14 }}>
                {D.hrv !== "—" && <Metric label="HRV" value={D.hrv} unit="ms" note={D.hrvDelta} />}
                {D.rhr !== "—" && <Metric label="Resting HR" value={D.rhr} unit="bpm" />}
                {D.sleep !== "—" && <Metric label="Sleep" value={D.sleep} unit="h" note={D.sleepQuality} />}
              </div>
            </div>
          </Panel>
          {D.live.hrvTrend && (
            <Panel pad={20}>
              <Label>HRV · recent</Label>
              <div style={{ marginTop: 14 }}><Line data={D.hrvTrend} h={84} w={340} /></div>
              {D.hrvTrendLabels.length > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 10, color: T.t3 }}>
                  {D.hrvTrendLabels.map((l, i) => <span key={i}>{l}</span>)}
                </div>
              )}
            </Panel>
          )}
        </>
      )}
      <TeamVoice title="Recovery Coach" testId="card-team-recovery"
        lines={rec?.note ? [{ role: "Today", text: rec.note }] : [{ role: "Today", text: "Tell your Recovery Coach how you slept and how you feel. They share it with the rest of the team." }]}
        actions={[{ label: "Ask your Recovery Coach", to: "/aithos-coach?focus=recovery", onClick: () => go("/aithos-coach?focus=recovery"), testId: "button-ask-recovery" }]} />
      <Panel>
        <Label>Recovery tools</Label>
        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <Btn onClick={() => go("/recovery")}>Daily check-in</Btn>
          <Btn onClick={() => go("/sleep")}>Log sleep</Btn>
          <Btn onClick={() => go("/recovery/tools")} testId="button-recovery-routines">Routines &amp; tools</Btn>
          <Btn onClick={() => go("/pain-report")}>Report pain</Btn>
          <Btn onClick={() => go("/recovery-coach")}>Rehab paths</Btn>
          {WEARABLES_ENABLED && <Btn onClick={() => go("/connections")}>Wearables</Btn>}
        </div>
      </Panel>
    </Frame>
  );
}

// Quick start row on the Train tab: a session right now (any time window,
// any equipment), the space scanner, and the libraries.
function TrainQuickStart({ go }) {
  const { K, T } = useKit();
  const tile = (title, sub, to, testId, primary = false) => (
    <button onClick={() => go(to)} data-testid={testId} style={{
      textAlign: "left", padding: "14px 14px", borderRadius: Math.min(K.radius, 14), cursor: "pointer",
      background: primary ? T.t1 : "transparent", color: primary ? T.bg : T.t1,
      border: primary ? "none" : `1px solid ${T.line}`, fontFamily: K.font.body, display: "flex", flexDirection: "column", gap: 4,
    }}>
      <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
      <span style={{ fontSize: 11, opacity: 0.7, lineHeight: 1.35 }}>{sub}</span>
    </button>
  );
  return (
    <Panel pad={16} testId="card-train-quick-start">
      <Label>Quick start</Label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
        {tile("Quick workout", "10–60 min, built for your kit", "/quick-workout", "button-quick-workout", true)}
        {tile("Scan your space", "Photo your gym → fitted workout", "/quick-workout?scan=1", "button-scan-space")}
        {tile("Programs", "Templates for gym, home & travel", "/programs", "button-browse-programs")}
        {tile("Exercise library", "Every movement, how to do it", "/programs?tab=exercises", "button-exercise-library")}
      </div>
    </Panel>
  );
}

export function TrainScreen() {
  const D = useAithosData();
  const { T, K } = useKit();
  const [, go] = useLocation();
  const { tenant, hasFeature } = useTenant();
  const wk = D.todayWorkout;
  return (
    <Frame active="workout" kicker={D.kickerShort} title="Train" sub={wk ? `${wk.name} · ${wk.block}` : "No program running."}>
      {wk ? (
        <Panel pad={18} testId="card-train-session">
          <Label>Today's session</Label>
          <div style={{ marginTop: 6 }}>
            {wk.exercises.map((ex, i) => (
              <div key={ex.id ?? i} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12,
                padding: "12px 0", borderBottom: i < wk.exercises.length - 1 ? `1px solid ${T.line2}` : "none" }}>
                <div>
                  <div style={{ color: T.t1, fontSize: 14, fontWeight: 500 }}>{ex.name}</div>
                  {ex.muscleGroup ? <Body size={11}>{ex.muscleGroup}</Body> : null}
                </div>
                <span style={{ fontFamily: K.font.mono, fontSize: 12, color: T.t2 }}>{ex.sets}</span>
              </div>
            ))}
          </div>
          <Btn primary style={{ width: "100%", marginTop: 14 }} onClick={() => go("/workout")} testId="button-begin-session">Begin session</Btn>
        </Panel>
      ) : (
        <NoProgram testId="empty-session" go={go} body={noProgramCopy(tenant, hasFeature("ai_programs"), "train")} />
      )}
      <TrainQuickStart go={go} />
      {D.live.history && (
        <Panel>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <Label>This week</Label>
            <Body size={12}>{D.sessionsThisWeek} session{D.sessionsThisWeek === 1 ? "" : "s"}</Body>
          </div>
          <WeekStrip done={D.weekDone} />
        </Panel>
      )}
      {D.recentWorkouts.length > 0 && (
        <Panel>
          <Label>Recent sessions</Label>
          <div style={{ marginTop: 6 }}>
            {D.recentWorkouts.slice(0, 5).map((w, i, arr) => (
              <div key={w.id} style={{ display: "flex", justifyContent: "space-between", padding: "11px 0",
                borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : "none" }}>
                <div>
                  <div style={{ color: T.t1, fontSize: 13, fontWeight: 500 }}>{w.dayLabel || "Workout"}</div>
                  <Body size={11}>{new Date(w.completedAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</Body>
                </div>
                <Body size={11} style={{ textAlign: "right" }}>
                  {[
                    w.duration ? `${w.duration > 600 ? Math.round(w.duration / 60) : w.duration} min` : null,
                    w.volume ? `${kcal(w.volume)} ${D.weightUnit}` : null,
                  ].filter(Boolean).join(" · ")}
                </Body>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {D.live.anyData && D.synthesis?.training?.note && (
        <TeamVoice title="Head Coach" testId="card-team-train"
          lines={[{ role: "Today", text: D.synthesis.training.note }]}
          actions={[{ label: "Ask your Head Coach", to: "/aithos-coach?focus=trainer", onClick: () => go("/aithos-coach?focus=trainer") }, { label: "Form check", to: "/video-coach", onClick: () => go("/video-coach") }]} />
      )}
      {wk && (
        <div style={{ display: "flex", gap: 8 }}>
          <Btn onClick={() => go("/programs")} style={{ flex: 1 }}>Change program</Btn>
          {hasFeature("ai_programs") && <Btn onClick={() => go("/ai-program")} style={{ flex: 1 }}>Build with AI</Btn>}
        </div>
      )}
    </Frame>
  );
}

export function ProgressScreen() {
  const D = useAithosData();
  const { T, K } = useKit();
  const [, go] = useLocation();
  const L = D.live;
  const recordsLocked = usePlanLocked("records");
  const trendsLocked = usePlanLocked("analytics");
  const nothing = !L.history && !L.strength && !L.bodyComp && !L.prs;
  const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
  return (
    <Frame active="progress" kicker={D.kickerShort} title="Progress"
      sub={D.strengthDelta != null ? `Strength ${D.strengthDelta >= 0 ? "up" : "down"} ${Math.abs(D.strengthDelta)}% since ${D.strengthSince}` : undefined}>
      {nothing && (
        <Empty testId="empty-progress" title="Your progress starts with the first session"
          body="Strength trends, personal records and volume build from the workouts you log. Body composition appears once you've logged two check-ins."
          actions={[{ label: "Start a session", onClick: () => go(D.todayWorkout ? "/workout" : "/programs") }, { label: "Log body check-in", to: "/body", onClick: () => go("/body") }]} />
      )}
      {L.history && (
        <Panel>
          <Label>Consistency</Label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginTop: 12 }}>
            <Metric label="Sessions" value={D.totalWorkouts} />
            <Metric label="Streak" value={D.streak} unit="wk" />
            <Metric label="This week" value={D.sessionsThisWeek} />
          </div>
        </Panel>
      )}
      {L.strength && (
        <Panel pad={20}>
          <Label>Strength · est. 1RM, top lift</Label>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 10 }}>
            <Num size={30}>{D.strengthIndex}</Num>
            <span style={{ fontFamily: K.font.mono, fontSize: 11, color: T.t3 }}>{D.weightUnit}</span>
            {D.strengthDelta != null && <span style={{ marginLeft: "auto", fontFamily: K.font.mono, fontSize: 12, color: D.strengthDelta >= 0 ? T.pos : T.alert }}>{sign(D.strengthDelta)}%</span>}
          </div>
          <div style={{ marginTop: 14 }}><Line data={D.strengthTrajectory} h={120} w={340} /></div>
        </Panel>
      )}
      {L.lifts && (
        <Panel>
          <Label>Key lifts · est. 1RM</Label>
          <div style={{ marginTop: 6 }}>
            {D.liftMinis.map((l, i, arr) => (
              <div key={l.key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0",
                borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : "none" }}>
                <div style={{ flex: 1, color: T.t1, fontSize: 13 }}>{l.name}</div>
                {l.data.length >= 2 && <div style={{ width: 80 }}><Line data={l.data} h={28} w={80} /></div>}
                <div style={{ width: 70, textAlign: "right" }}>
                  <Num size={15}>{l.value}</Num>
                  {l.delta && <div style={{ fontFamily: K.font.mono, fontSize: 10, color: T.pos }}>{l.delta}</div>}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {recordsLocked && L.history && <PlanLockCard feature="records" />}
      {trendsLocked && L.history && <PlanLockCard feature="analytics" />}
      {L.prs && (
        <Panel>
          <Label>Personal records</Label>
          <div style={{ marginTop: 6 }}>
            {D.prList.map((p, i, arr) => (
              <div key={p.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "11px 0",
                borderBottom: i < arr.length - 1 ? `1px solid ${T.line2}` : "none" }}>
                <div>
                  <div style={{ color: T.t1, fontSize: 13 }}>{p.name}</div>
                  {p.date ? <Body size={11}>{shortDate(p.date)}</Body> : null}
                </div>
                <div><Num size={16}>{p.value}</Num> <span style={{ fontFamily: K.font.mono, fontSize: 10, color: T.t3 }}>{p.unit}</span></div>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {L.volume && (
        <Panel>
          <Label>Weekly sets by muscle</Label>
          <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
            {D.volumeByMuscle.map(m => (
              <div key={m.name}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                  <span style={{ color: T.t1, fontSize: 12 }}>{m.name}</span>
                  <span style={{ fontFamily: K.font.mono, fontSize: 11, color: T.t3 }}>{m.sets}{m.target ? ` / ${m.target}` : ""}</span>
                </div>
                <Bar pct={m.target ? (m.sets / m.target) * 100 : 100} />
              </div>
            ))}
          </div>
        </Panel>
      )}
      {L.bodyComp && D.bodyComp && (
        <Panel pad={20}>
          <Label>Body composition</Label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginTop: 12 }}>
            {D.bodyCompDelta.weight != null && <Metric label="Weight" value={sign(D.bodyCompDelta.weight)} unit={D.weightUnit} />}
            {D.bodyCompDelta.lean != null && <Metric label="Lean" value={sign(D.bodyCompDelta.lean)} unit={D.weightUnit} />}
            {D.bodyCompDelta.fat != null && <Metric label="Body fat" value={sign(D.bodyCompDelta.fat)} unit="%" />}
          </div>
          <div style={{ marginTop: 14 }}>
            <Line data={D.bodyComp.leanMass.length >= 2 ? D.bodyComp.leanMass : D.bodyComp.weight.length >= 2 ? D.bodyComp.weight : D.bodyComp.bodyFat} h={80} w={340} />
          </div>
        </Panel>
      )}
      {!nothing && !L.bodyComp && (
        <Panel onClick={() => go("/body")}>
          <Label>Body composition</Label>
          <Body style={{ marginTop: 6 }}>Log two check-ins to see weight, lean mass and body-fat trends.</Body>
          <Body size={12} color={T.accent} style={{ marginTop: 8 }}>Log a check-in</Body>
        </Panel>
      )}
    </Frame>
  );
}
function shortDate(iso) {
  const d = asDate(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function NutritionScreen() {
  const D = useAithosData();
  const { T, K } = useKit();
  const [, go] = useLocation();
  const [meal, setMeal] = useState(false);
  const [supp, setSupp] = useState(false);
  const h = D.hydration;
  const last = h.entries[h.entries.length - 1];
  const locked = usePlanLocked("nutrition");
  const liters = (ml) => (ml / 1000).toFixed(2).replace(/\.?0+$/, "") || "0";
  return (
    <Frame active="nutrition" kicker={D.kickerShort} title="Nutrition"
      sub={D.kcalTarget && !locked ? `${kcal(Math.max(D.kcalTarget - D.kcalConsumed, 0))} kcal left today` : undefined}>
      {locked ? <PlanLockCard feature="nutrition" /> : <>
      <Panel pad={20}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <Label>Calories</Label>
          {!D.targetsConfigured && <span onClick={() => go("/profile")} style={{ color: T.accent, fontSize: 12, cursor: "pointer" }}>Set targets</span>}
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 10 }}>
          <Num size={32}>{kcal(D.kcalConsumed)}</Num>
          <Body size={13}>{D.kcalTarget ? `/ ${kcal(D.kcalTarget)} kcal` : "kcal today"}</Body>
        </div>
        {D.kcalTarget ? <div style={{ marginTop: 12 }}><Bar pct={(D.kcalConsumed / D.kcalTarget) * 100} /></div> : null}
        {(D.nutritionShift || D.nutritionDayType) && (
          <div data-testid="text-nutrition-shift" style={{ marginTop: 12 }}><Body size={12}>
            {D.nutritionDayType && <span style={{ color: T.t1, fontWeight: 600 }}>{D.nutritionDayType}. </span>}
            {D.nutritionShift && <>
              <span style={{ color: T.t1, fontWeight: 600 }}>{D.nutritionShift.delta > 0 ? "+" : "−"}{kcal(Math.abs(D.nutritionShift.delta))} kcal today </span>
              (from carbs) — {D.nutritionShift.note || "adjusted by today's plan."}
            </>}
          </Body></div>
        )}
        {D.deficitPaused ? (
          <div data-testid="text-deficit-paused" style={{ marginTop: 12 }}><Body size={12}>
            <span style={{ color: T.t1, fontWeight: 600 }}>Deficit paused. </span>{D.deficitPaused.reason}
          </Body></div>
        ) : D.measuredTdee ? (
          <div data-testid="text-measured-tdee" style={{ marginTop: 12 }}><Body size={12}>
            Target built from your measured expenditure, {kcal(D.measuredTdee)} kcal a day, worked out from your food log and weight trend.
          </Body></div>
        ) : null}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14, marginTop: 18 }}>
          {[["Protein", D.macros.p], ["Carbs", D.macros.c], ["Fat", D.macros.f]].map(([n, m]) => (
            <div key={n}>
              <Label>{n}</Label>
              <div style={{ marginTop: 6 }}><Num size={18}>{m.v}</Num><span style={{ fontFamily: K.font.mono, fontSize: 10, color: T.t3 }}> g{m.t ? ` / ${Math.round(m.t)}` : ""}</span></div>
              {m.t ? <div style={{ marginTop: 6 }}><Bar pct={(m.v / m.t) * 100} /></div> : null}
            </div>
          ))}
        </div>
        {!D.targetsConfigured && <Body size={12} style={{ marginTop: 14 }}>Add your height, weight and goal to get personalised calorie and macro targets.</Body>}
      </Panel>

      <TeamVoice title="Nutritionist" testId="card-team-nutrition"
        lines={[{ role: "Today", text: !D.targetsConfigured ? NO_TARGETS_NOTE : D.live.anyData && D.synthesis?.nutrition?.note ? D.synthesis.nutrition.note + (D.synthesis.hydration?.note ? ` ${D.synthesis.hydration.note}` : "") : "Ask for a meal plan, a shopping list, or what to eat around today's session. Your Nutritionist works from the same plan as your Head Coach." }]}
        actions={[
          { label: "Ask your Nutritionist", to: "/aithos-coach?focus=nutrition", onClick: () => go("/aithos-coach?focus=nutrition"), testId: "button-ask-nutrition" },
          { label: "Meal plan & shopping list", to: "/nutrition/tools?tab=plan", onClick: () => go("/nutrition/tools?tab=plan"), testId: "button-meal-plan" },
          { label: "Snap a meal photo", to: "/nutrition/tools", onClick: () => go("/nutrition/tools") },
        ]} />
      <Panel>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <Label>Meals</Label>
          <span onClick={() => setMeal(true)} data-testid="button-log-meal" style={{ color: T.accent, fontSize: 12, cursor: "pointer" }}>+ Log a meal</span>
        </div>
        {D.meals.length === 0 ? (
          <Body style={{ marginTop: 10 }}>Nothing logged today.</Body>
        ) : (
          <div style={{ marginTop: 6 }}>
            {D.meals.map((m, i) => (
              <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 0",
                borderBottom: i < D.meals.length - 1 ? `1px solid ${T.line2}` : "none" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ color: T.t1, fontSize: 13, fontWeight: 500 }}>{m.name}</div>
                  <Body size={11}>{m.time} · P {m.p} · C {m.c} · F {m.f}</Body>
                </div>
                <Num size={14}>{kcal(m.kcal)}</Num>
                <button onClick={() => D.deleteMeal(m.id)} aria-label={`Remove ${m.name}`}
                  style={{ background: "transparent", border: "none", color: T.t3, fontSize: 18, cursor: "pointer" }}>×</button>
              </div>
            ))}
          </div>
        )}
        <Btn style={{ width: "100%", marginTop: 12 }} onClick={() => setMeal(true)}>Log a meal</Btn>
      </Panel>
      </>}

      <Panel>
        <Label>Hydration</Label>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 10 }}>
          <Num size={24}>{liters(h.totalMl)}</Num>
          <Body size={12}>{h.goalMl ? `/ ${liters(h.goalMl)} L` : "L today"}</Body>
        </div>
        {h.goalMl ? <div style={{ marginTop: 10 }}><Bar pct={(h.totalMl / h.goalMl) * 100} /></div> : null}
        <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
          {[250, 500, 750].map(ml => <Btn key={ml} onClick={() => D.addHydration(ml)} testId={`button-water-${ml}`}>+{ml} ml</Btn>)}
          {last && <Btn onClick={() => D.removeHydration(last.id)}>Undo last</Btn>}
        </div>
      </Panel>

      <Panel>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <Label>Supplements{D.supplements.length ? ` · ${D.supplements.filter(s => s.taken).length} of ${D.supplements.length} today` : ""}</Label>
          <span onClick={() => setSupp(true)} data-testid="button-add-supplement" style={{ color: T.accent, fontSize: 12, cursor: "pointer" }}>+ Add</span>
        </div>
        {D.supplements.length === 0 ? (
          <Body style={{ marginTop: 10 }}>No supplements in your stack.</Body>
        ) : (
          <div style={{ marginTop: 6 }}>
            {D.supplements.map((s, i) => (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0",
                borderBottom: i < D.supplements.length - 1 ? `1px solid ${T.line2}` : "none" }}>
                <div onClick={() => !s.taken && D.logSupplement(s.id)} role="checkbox" aria-checked={s.taken} aria-label={`Mark ${s.name} taken`}
                  style={{ width: 22, height: 22, borderRadius: 6, border: `1.5px solid ${s.taken ? T.accent : T.t3}`, background: s.taken ? T.accent : "transparent",
                    display: "flex", alignItems: "center", justifyContent: "center", cursor: s.taken ? "default" : "pointer", color: T.bg, fontSize: 13 }}>{s.taken ? "✓" : ""}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ color: T.t1, fontSize: 13 }}>{s.name}</div>
                  {(s.dose || s.timing) && <Body size={11}>{[s.dose, s.timing].filter(Boolean).join(" · ")}</Body>}
                </div>
                <button onClick={() => D.removeSupplement(s.id)} aria-label={`Remove ${s.name}`}
                  style={{ background: "transparent", border: "none", color: T.t3, fontSize: 18, cursor: "pointer" }}>×</button>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {!locked && <Panel>
        <Label>Micronutrients</Label>
        {D.micro.length === 0 ? (
          <Body style={{ marginTop: 10 }}>Vitamins and minerals add up from logged foods that carry nutrient data. Search-added foods usually do.</Body>
        ) : (
          <div style={{ display: "grid", gap: 12, marginTop: 14 }}>
            {D.micro.map(m => (
              <div key={m.name}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                  <span style={{ color: T.t1, fontSize: 12 }}>{m.name}</span>
                  <span style={{ fontFamily: K.font.mono, fontSize: 11, color: T.t3 }}>{Math.round(m.val * 10) / 10}{m.goal ? ` / ${m.goal}` : ""} {m.unit}</span>
                </div>
                <Bar pct={m.goal ? (m.val / m.goal) * 100 : 0} />
              </div>
            ))}
          </div>
        )}
      </Panel>}
      <LogMealSheet open={meal} onClose={() => setMeal(false)} />
      <AddSupplementSheet open={supp} onClose={() => setSupp(false)} />
    </Frame>
  );
}
