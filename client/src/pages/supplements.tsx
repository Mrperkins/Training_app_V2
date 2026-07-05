/**
 * client/src/pages/supplements.tsx
 *
 * Page: Supplements. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { UserSupplement } from "@shared/schema";
import {
  SUPPLEMENT_CATALOG,
  type DosingResult,
  type SupplementKey,
} from "@shared/supplement-dosing";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  TodaysTimeline, AdherenceChart, EvidenceDrawer, CatalogPicker,
} from "@/components/supplement-stack-extras";

const V = {
  volt: "var(--volt)",
  bg: "var(--ink)",
  card: "var(--ink-3)",
  cardAlt: "var(--ink-2)",
  border: "var(--seam)",
  white: "var(--t1)",
  muted: "var(--t4)",
  dim: "var(--t5)",
  red: "#FF453A",
  orange: "#FF9F0A",
  blue: "#0A84FF",
  green: "#30D158",
  display: "var(--font-display)",
  sans: "var(--font-sans)",
};

type Row = UserSupplement & {
  takenToday: boolean;
  recentLogDates?: string[];
  last7Taken: number;
  currentStreak: number;
  dosing?: DosingResult | null;
};

type DosingContext = {
  hasBodyWeight: boolean;
  bodyWeightKg: number | null;
  isTrainingDayToday: boolean;
};

type HistoryDay = { date: string; taken: boolean };
type HistoryResponse = {
  supplementId: number;
  days: number;
  windowStart: string;
  windowEnd: string;
  takenInWindow: number;
  currentStreak: number;
  last7Taken: number;
  last30Taken: number;
  history: HistoryDay[];
};

// Build the last `n` UTC dates as YYYY-MM-DD (matches server which uses UTC).
// Index 0 is today, index 6 is six days ago.
function lastNDatesUtc(n: number): string[] {
  const out: string[] = [];
  const now = Date.now();
  for (let i = 0; i < n; i++) {
    out.push(new Date(now - i * 24 * 60 * 60 * 1000).toISOString().split("T")[0]);
  }
  return out;
}

// `apiRequest` rejects with `Error("${status}: ${rawBody}")` where rawBody is
// the JSON the server sent. Pull the human-readable `message` out so inline
// row errors don't render as `{"message":"…"}`.
function extractServerMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const stripped = err.message.replace(/^\d+:\s*/, "").trim();
  if (!stripped) return fallback;
  if (stripped.startsWith("{")) {
    try {
      const parsed = JSON.parse(stripped) as { message?: unknown };
      if (typeof parsed.message === "string" && parsed.message.trim()) {
        return parsed.message;
      }
    } catch {
      // fall through to raw stripped string
    }
  }
  return stripped || fallback;
}

function formatDateChip(dateStr: string, todayStr: string): { primary: string; secondary: string } {
  if (dateStr === todayStr) return { primary: "Today", secondary: "" };
  // Parse as UTC to match server semantics
  const d = new Date(dateStr + "T00:00:00Z");
  const weekday = d.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
  const day = d.toLocaleDateString(undefined, { day: "numeric", timeZone: "UTC" });
  const today = new Date(todayStr + "T00:00:00Z");
  const diffDays = Math.round((today.getTime() - d.getTime()) / (24 * 60 * 60 * 1000));
  const primary = diffDays === 1 ? "Yesterday" : weekday;
  return { primary, secondary: day };
}

type FormState = {
  name: string;
  dose: string;
  schedule: string;
  timing: string;
  notes: string;
  isActive: boolean;
  // Task #272 — supplementKey unlocks the weight-based ISSN dosing engine.
  // "" means free-form (legacy behavior).
  supplementKey: SupplementKey | "";
  loadingStartDate: string; // YYYY-MM-DD or ""
  overrideDailyDoseG: string; // numeric string or ""
  overrideReason: string;
  // Task #401 — per-intake scheduling. timingType "" = no schedule (legacy
  // free-text only). dosageAmount as numeric string for input compat.
  dosageAmount: string;
  dosageUnit: string;
  frequencyPerDay: string;
  timingType: "" | "clock" | "preWorkout" | "postWorkout" | "preSleep" | "withMeal";
  timingClock: string; // "HH:MM"
  timingOffsetMin: string;
  timingMealAnchor: "" | "breakfast" | "lunch" | "dinner";
};

const blankForm = (): FormState => ({
  name: "",
  dose: "",
  schedule: "",
  timing: "",
  notes: "",
  isActive: true,
  supplementKey: "",
  loadingStartDate: "",
  overrideDailyDoseG: "",
  overrideReason: "",
  dosageAmount: "",
  dosageUnit: "",
  frequencyPerDay: "",
  timingType: "",
  timingClock: "",
  timingOffsetMin: "",
  timingMealAnchor: "",
});

function rowToForm(r: UserSupplement): FormState {
  return {
    name: r.name ?? "",
    dose: r.dose ?? "",
    schedule: r.schedule ?? "",
    timing: r.timing ?? "",
    notes: r.notes ?? "",
    isActive: r.isActive !== false,
    supplementKey: (r.supplementKey as SupplementKey | null) ?? "",
    loadingStartDate: r.loadingStartDate ?? "",
    overrideDailyDoseG:
      r.overrideDailyDoseG != null ? String(r.overrideDailyDoseG) : "",
    overrideReason: r.overrideReason ?? "",
    dosageAmount: r.dosageAmount != null ? String(r.dosageAmount) : "",
    dosageUnit: r.dosageUnit ?? "",
    frequencyPerDay: r.frequencyPerDay != null ? String(r.frequencyPerDay) : "",
    timingType: (r.timingRule?.type as FormState["timingType"]) ?? "",
    timingClock: r.timingRule?.clockTime ?? "",
    timingOffsetMin:
      r.timingRule?.offsetMin != null ? String(r.timingRule.offsetMin) : "",
    timingMealAnchor:
      (r.timingRule?.mealAnchor as FormState["timingMealAnchor"]) ?? "",
  };
}

const Ico = ({
  d, size = 18, color = V.muted, sw = 1.8,
}: { d: string; size?: number; color?: string; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const I = {
  back: "M15 18l-6-6 6-6",
  bolt: "M13 2L3 14h9l-1 8 10-12h-9l1-8z",
  plus: "M12 5v14M5 12h14",
  pencil: "M12 20h9 M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z",
  trash: "M3 6h18 M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2 M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6 M10 11v6 M14 11v6",
  check: "M5 12l5 5L20 7",
  close: "M18 6L6 18 M6 6l12 12",
  power: "M18.36 6.64a9 9 0 1 1-12.73 0 M12 2v10",
};

function Field({
  label, value, onChange, placeholder, testId, maxLength,
}: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; testId: string; maxLength?: number;
}) {
  return (
    <label style={{ display: "block", marginBottom: 14 }}>
      <div style={{
        fontSize: 10, fontWeight: 700, color: V.muted, letterSpacing: 1.2,
        textTransform: "uppercase", marginBottom: 6,
      }}>{label}</div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        data-testid={testId}
        style={{
          width: "100%",
          background: V.bg,
          border: `1px solid ${V.border}`,
          borderRadius: 10,
          color: V.white,
          padding: "10px 12px",
          fontSize: 14,
          fontFamily: V.sans,
          outline: "none",
        }}
      />
    </label>
  );
}

function TextArea({
  label, value, onChange, placeholder, testId, maxLength,
}: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; testId: string; maxLength?: number;
}) {
  return (
    <label style={{ display: "block", marginBottom: 14 }}>
      <div style={{
        fontSize: 10, fontWeight: 700, color: V.muted, letterSpacing: 1.2,
        textTransform: "uppercase", marginBottom: 6,
      }}>{label}</div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        rows={3}
        data-testid={testId}
        style={{
          width: "100%",
          background: V.bg,
          border: `1px solid ${V.border}`,
          borderRadius: 10,
          color: V.white,
          padding: "10px 12px",
          fontSize: 14,
          fontFamily: V.sans,
          outline: "none",
          resize: "vertical",
        }}
      />
    </label>
  );
}

export default function SupplementsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [, navigate] = useLocation();
  const { data: supplements, isLoading } = useQuery<Row[]>({
    queryKey: ["/api/supplements"],
  });
  // Task #272 — surfaces "we used your latest weight of X kg" + warns when
  // the dosing engine has nothing to multiply against.
  const { data: dosingContext } = useQuery<DosingContext>({
    queryKey: ["/api/supplements/dosing-context"],
  });

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(blankForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);
  const [detailRow, setDetailRow] = useState<Row | null>(null);
  // Task #401 — Evidence drawer + catalog picker (additive UI surfaces).
  const [evidenceKey, setEvidenceKey] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setForm(blankForm());
    setFormError(null);
    setEditorOpen(true);
  };

  const openEdit = (row: UserSupplement) => {
    setEditingId(row.id);
    setForm(rowToForm(row));
    setFormError(null);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingId(null);
    setForm(blankForm());
    setFormError(null);
  };

  // Lock scroll while either modal is open
  useEffect(() => {
    if (!editorOpen && !detailRow) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [editorOpen, detailRow]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      // Numeric override is sent as `null` to clear, number to set, omitted
      // when the field was left blank on creation. Same for loading start.
      const overrideNum = form.overrideDailyDoseG.trim() === ""
        ? null
        : Number(form.overrideDailyDoseG);
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        dose: form.dose.trim() || null,
        schedule: form.schedule.trim() || null,
        timing: form.timing.trim() || null,
        notes: form.notes.trim() || null,
        isActive: form.isActive,
        supplementKey: form.supplementKey === "" ? null : form.supplementKey,
        loadingStartDate: form.loadingStartDate.trim() || null,
        overrideDailyDoseG: overrideNum,
        overrideReason:
          overrideNum == null ? null : (form.overrideReason.trim() || null),
      };
      // Task #401 — scheduling fields. Send only when the user touched them
      // so legacy creates remain unaffected when the section is left blank.
      if (form.dosageAmount.trim() !== "") {
        payload.dosageAmount = Number(form.dosageAmount);
      } else if (editingId != null) {
        payload.dosageAmount = null;
      }
      if (form.dosageUnit.trim() !== "") payload.dosageUnit = form.dosageUnit.trim();
      else if (editingId != null) payload.dosageUnit = null;
      if (form.frequencyPerDay.trim() !== "") {
        payload.frequencyPerDay = Math.max(1, Math.min(8, Math.round(Number(form.frequencyPerDay))));
      } else if (editingId != null) {
        payload.frequencyPerDay = null;
      }
      if (form.timingType === "") {
        if (editingId != null) payload.timingRule = null;
      } else {
        const rule: Record<string, unknown> = { type: form.timingType };
        if (form.timingType === "clock" && /^\d{2}:\d{2}$/.test(form.timingClock)) {
          rule.clockTime = form.timingClock;
        }
        if (
          (form.timingType === "preWorkout" ||
            form.timingType === "postWorkout" ||
            form.timingType === "preSleep") &&
          form.timingOffsetMin.trim() !== ""
        ) {
          rule.offsetMin = Math.max(0, Math.min(720, Math.round(Number(form.timingOffsetMin))));
        }
        if (form.timingType === "withMeal" && form.timingMealAnchor !== "") {
          rule.mealAnchor = form.timingMealAnchor;
        }
        payload.timingRule = rule;
      }
      if (editingId == null) {
        const res = await apiRequest("POST", "/api/supplements", payload);
        return res.json();
      }
      const res = await apiRequest("PATCH", `/api/supplements/${editingId}`, payload);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
      queryClient.invalidateQueries({ queryKey: ["/api/supplements/dosing-context"] });
      closeEditor();
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message.replace(/^\d+:\s*/, "") : "Failed to save";
      setFormError(msg || "Failed to save");
    },
  });

  const handleSave = () => {
    setFormError(null);
    if (!form.name.trim()) {
      setFormError("Name is required");
      return;
    }
    saveMutation.mutate();
  };

  const logMutation = useMutation({
    mutationFn: async ({ id, logDate }: { id: number; logDate?: string }) => {
      const body = logDate ? { logDate } : {};
      const res = await apiRequest("POST", `/api/supplements/${id}/log`, body);
      return (await res.json()) as {
        logged: boolean;
        alreadyLogged?: boolean;
        logDate?: string;
        message?: string;
      };
    },
    onMutate: () => { setRowError(null); },
    onSuccess: (data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
      if (data.alreadyLogged) {
        setRowError({
          id: vars.id,
          message: data.message ?? "Already logged",
        });
      }
    },
    onError: (err: unknown, vars) => {
      setRowError({ id: vars.id, message: extractServerMessage(err, "Could not log") });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => {
      const res = await apiRequest("PATCH", `/api/supplements/${id}`, { isActive });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
    },
    onError: (err: unknown, vars) => {
      const msg = err instanceof Error ? err.message.replace(/^\d+:\s*/, "") : "Could not update";
      setRowError({ id: vars.id, message: msg || "Could not update" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/supplements/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
    },
    onError: (err: unknown, id) => {
      const msg = err instanceof Error ? err.message.replace(/^\d+:\s*/, "") : "Could not delete";
      setRowError({ id, message: msg || "Could not delete" });
    },
  });

  const handleDelete = (row: UserSupplement) => {
    const ok = window.confirm(
      `Remove ${row.name}? This deletes the supplement and its log history.`,
    );
    if (!ok) return;
    deleteMutation.mutate(row.id);
  };

  const { active, inactive } = useMemo(() => {
    const list = supplements ?? [];
    return {
      active: list.filter((s) => s.isActive !== false),
      inactive: list.filter((s) => s.isActive === false),
    };
  }, [supplements]);

  const takenCount = active.filter((s) => s.takenToday).length;

  const wrapperStyle: CSSProperties = embedded
    ? { color: V.white, fontFamily: V.sans }
    : { minHeight: "100vh", background: V.bg, color: V.white, fontFamily: V.sans };
  const headerPadding = embedded ? "4px 4px 4px" : "16px 20px 4px";
  const bodyPadding = embedded ? "12px 0 16px" : "16px 20px 32px";

  return (
    <div
      data-testid="page-supplements"
      style={wrapperStyle}
    >
      {/* Header */}
      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: headerPadding,
      }}>
        {!embedded && (
          <button
            type="button"
            onClick={() => navigate("/")}
            aria-label="Back to home"
            data-testid="button-supplements-back"
            style={{
              width: 36, height: 36, borderRadius: 10,
              background: V.card, border: `1px solid ${V.border}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Ico d={I.back} size={16} color={V.white} />
          </button>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          {!embedded && (
            <div
              style={{
                fontFamily: V.display, fontSize: 26, letterSpacing: 1.5,
                lineHeight: 1, color: V.white,
              }}
              data-testid="text-supplements-title"
            >
              SUPPLEMENTS
            </div>
          )}
          <div style={{
            fontSize: 11, color: V.muted, marginTop: embedded ? 0 : 4,
            letterSpacing: 0.4,
          }}>
            {active.length === 0
              ? "Build your stack"
              : `${takenCount}/${active.length} taken today`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCatalogOpen(true)}
          data-testid="button-add-from-catalog"
          aria-label="Add from catalog"
          style={{
            display: "flex", alignItems: "center", gap: 6,
            background: "transparent", color: V.white,
            border: `1px solid ${V.border}`,
            borderRadius: 999, padding: "8px 12px",
            fontSize: 11, fontWeight: 700, letterSpacing: 1.2,
            textTransform: "uppercase", cursor: "pointer",
          }}
        >
          Catalog
        </button>
        <button
          type="button"
          onClick={() => navigate("/supplements/print")}
          data-testid="button-print-stack"
          aria-label="Print stack"
          style={{
            background: "transparent", color: V.muted,
            border: `1px solid ${V.border}`,
            borderRadius: 999, padding: "8px 12px",
            fontSize: 11, fontWeight: 700, letterSpacing: 1.2,
            textTransform: "uppercase", cursor: "pointer",
          }}
        >
          Print
        </button>
        <button
          type="button"
          onClick={openCreate}
          data-testid="button-add-supplement"
          aria-label="Add supplement"
          style={{
            display: "flex", alignItems: "center", gap: 6,
            background: V.volt, color: "#000", border: "none",
            borderRadius: 999, padding: "8px 14px",
            fontSize: 11, fontWeight: 700, letterSpacing: 1.2,
            textTransform: "uppercase", cursor: "pointer",
          }}
        >
          <Ico d={I.plus} size={14} color="#000" sw={2.5} />
          Add
        </button>
      </div>

      {/* Body */}
      <div style={{ padding: bodyPadding }}>
        {/* Task #401 — Today's anchored timeline + 30-day adherence chart. */}
        <TodaysTimeline onOpenEvidence={(key) => setEvidenceKey(key)} />
        <AdherenceChart />

        {isLoading && !supplements && (
          <div data-testid="text-supplements-loading" style={{
            color: V.muted, fontSize: 13, padding: "20px 4px",
          }}>
            Loading…
          </div>
        )}

        {!isLoading && active.length === 0 && inactive.length === 0 && (
          <div
            data-testid="empty-supplements"
            style={{
              textAlign: "center",
              background: V.card,
              border: `1px solid ${V.border}`,
              borderLeft: `3px solid ${V.volt}`,
              borderRadius: 14,
              padding: "32px 20px",
              marginTop: 8,
            }}
          >
            <div style={{
              width: 56, height: 56, borderRadius: 16,
              background: `color-mix(in srgb, ${V.volt} 7%, transparent)`, border: `1px solid color-mix(in srgb, ${V.volt} 19%, transparent)`,
              margin: "0 auto 14px",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <Ico d={I.bolt} size={24} color={V.volt} />
            </div>
            <div style={{
              fontFamily: V.display, fontSize: 22, letterSpacing: 1.2,
              color: V.white, marginBottom: 6,
            }}>
              NO SUPPLEMENTS YET
            </div>
            <div style={{
              fontSize: 13, color: V.muted, lineHeight: 1.5,
              maxWidth: 280, margin: "0 auto 18px",
            }}>
              Track creatine, protein, vitamins, or anything else.
              We&apos;ll surface your next dose on the dashboard.
            </div>
            <button
              type="button"
              onClick={openCreate}
              data-testid="button-add-supplement-empty"
              style={{
                background: V.volt, color: "#000", border: "none",
                borderRadius: 999, padding: "10px 18px",
                fontSize: 12, fontWeight: 700, letterSpacing: 1.2,
                textTransform: "uppercase", cursor: "pointer",
              }}
            >
              Add your first
            </button>
          </div>
        )}

        {/* Task #272 — context banner: tell the user what weight is feeding
            the dosing engine, or warn them it's empty. */}
        {(active.length > 0 || inactive.length > 0) && dosingContext && !dosingContext.hasBodyWeight && (
          <div
            data-testid="banner-dosing-no-weight"
            style={{
              background: `${V.orange}15`,
              border: `1px solid ${V.orange}40`,
              borderRadius: 12,
              padding: "10px 14px",
              marginBottom: 12,
              fontSize: 12,
              color: V.white,
              lineHeight: 1.45,
            }}
          >
            <strong style={{ color: V.orange }}>Add your weight</strong> in
            your profile so we can compute weight-based ISSN doses (e.g.
            creatine 0.03 g/kg).
          </div>
        )}
        {(active.length > 0 || inactive.length > 0) && dosingContext?.hasBodyWeight && dosingContext.bodyWeightKg != null && (
          <div
            data-testid="banner-dosing-context"
            style={{
              background: V.card,
              border: `1px solid ${V.border}`,
              borderLeft: `3px solid ${V.volt}`,
              borderRadius: 12,
              padding: "10px 14px",
              marginBottom: 12,
              fontSize: 11,
              color: V.muted,
              letterSpacing: 0.3,
            }}
          >
            Doses computed from <span style={{ color: V.white, fontWeight: 600 }}>
              {dosingContext.bodyWeightKg.toFixed(1)} kg
            </span>
            {dosingContext.isTrainingDayToday
              ? " · today is a training day"
              : " · today is a rest day"}
          </div>
        )}
        {active.length > 0 && (
          <SectionTitle label={`Active · ${active.length}`} />
        )}
        {active.map((row) => (
          <SupplementRow
            key={row.id}
            row={row}
            error={rowError?.id === row.id ? rowError.message : null}
            logging={logMutation.isPending && logMutation.variables?.id === row.id}
            pendingLogDate={
              logMutation.isPending && logMutation.variables?.id === row.id
                ? logMutation.variables.logDate ?? null
                : null
            }
            toggling={
              toggleActiveMutation.isPending &&
              toggleActiveMutation.variables?.id === row.id
            }
            deleting={deleteMutation.isPending && deleteMutation.variables === row.id}
            onLog={() => logMutation.mutate({ id: row.id })}
            onLogDate={(logDate) => logMutation.mutate({ id: row.id, logDate })}
            onClearError={() => setRowError(null)}
            onEdit={() => openEdit(row)}
            onDeactivate={() => toggleActiveMutation.mutate({ id: row.id, isActive: false })}
            onActivate={() => toggleActiveMutation.mutate({ id: row.id, isActive: true })}
            onDelete={() => handleDelete(row)}
            onOpenDetail={() => setDetailRow(row)}
          />
        ))}

        {inactive.length > 0 && (
          <SectionTitle label={`Inactive · ${inactive.length}`} />
        )}
        {inactive.map((row) => (
          <SupplementRow
            key={row.id}
            row={row}
            error={rowError?.id === row.id ? rowError.message : null}
            logging={false}
            pendingLogDate={null}
            toggling={
              toggleActiveMutation.isPending &&
              toggleActiveMutation.variables?.id === row.id
            }
            deleting={deleteMutation.isPending && deleteMutation.variables === row.id}
            onLog={() => {}}
            onLogDate={() => {}}
            onClearError={() => setRowError(null)}
            onEdit={() => openEdit(row)}
            onDeactivate={() => toggleActiveMutation.mutate({ id: row.id, isActive: false })}
            onActivate={() => toggleActiveMutation.mutate({ id: row.id, isActive: true })}
            onDelete={() => handleDelete(row)}
            onOpenDetail={() => setDetailRow(row)}
          />
        ))}
      </div>

      {detailRow && (
        <SupplementDetailModal
          row={detailRow}
          onClose={() => setDetailRow(null)}
        />
      )}

      {evidenceKey && (
        <EvidenceDrawer
          catalogKey={evidenceKey}
          onClose={() => setEvidenceKey(null)}
        />
      )}
      {catalogOpen && (
        <CatalogPicker
          onClose={() => setCatalogOpen(false)}
          onAdded={() => setCatalogOpen(false)}
        />
      )}

      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="modal-supplement-editor"
          onClick={closeEditor}
          style={{
            position: "fixed", inset: 0, zIndex: 100,
            background: "rgba(0,0,0,0.65)",
            display: "flex", alignItems: "flex-end", justifyContent: "center",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%", maxWidth: 520,
              background: V.card,
              borderTopLeftRadius: 20, borderTopRightRadius: 20,
              padding: "18px 20px 24px",
              borderTop: `1px solid ${V.border}`,
              maxHeight: "92vh",
              overflowY: "auto",
            }}
          >
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              marginBottom: 14,
            }}>
              <div style={{
                fontFamily: V.display, fontSize: 22, letterSpacing: 1.4,
                color: V.white,
              }}>
                {editingId == null ? "ADD SUPPLEMENT" : "EDIT SUPPLEMENT"}
              </div>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Close"
                data-testid="button-supplement-cancel"
                style={{
                  width: 32, height: 32, borderRadius: 8,
                  background: "transparent", border: `1px solid ${V.border}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <Ico d={I.close} size={14} color={V.white} />
              </button>
            </div>

            <Field
              label="Name *"
              value={form.name}
              onChange={(v) => setForm({ ...form, name: v })}
              placeholder="e.g. Creatine Monohydrate"
              testId="input-supplement-name"
              maxLength={120}
            />
            <Field
              label="Dose"
              value={form.dose}
              onChange={(v) => setForm({ ...form, dose: v })}
              placeholder="e.g. 5g"
              testId="input-supplement-dose"
              maxLength={60}
            />
            <Field
              label="Schedule"
              value={form.schedule}
              onChange={(v) => setForm({ ...form, schedule: v })}
              placeholder="e.g. Daily, M/W/F"
              testId="input-supplement-schedule"
              maxLength={60}
            />
            <Field
              label="Timing"
              value={form.timing}
              onChange={(v) => setForm({ ...form, timing: v })}
              placeholder="e.g. With breakfast"
              testId="input-supplement-timing"
              maxLength={120}
            />
            <TextArea
              label="Notes"
              value={form.notes}
              onChange={(v) => setForm({ ...form, notes: v })}
              placeholder="Anything else worth remembering"
              testId="input-supplement-notes"
              maxLength={500}
            />

            {/* Task #272 — ISSN dosing engine controls. Picking a key makes
                the row weight-aware (loading + maintenance, mg/kg, etc.).
                The override box is for athletes who deliberately deviate. */}
            <div style={{
              borderTop: `1px solid ${V.border}`,
              paddingTop: 14,
              marginTop: 4,
              marginBottom: 8,
            }}>
              <div style={{
                fontSize: 10, fontWeight: 700, color: V.muted, letterSpacing: 1.2,
                textTransform: "uppercase", marginBottom: 8,
              }}>
                Smart dosing (optional)
              </div>
              <label style={{ display: "block", marginBottom: 14 }}>
                <div style={{
                  fontSize: 10, fontWeight: 700, color: V.muted, letterSpacing: 1.2,
                  textTransform: "uppercase", marginBottom: 6,
                }}>Type</div>
                <select
                  value={form.supplementKey}
                  onChange={(e) => setForm({
                    ...form,
                    supplementKey: e.target.value as SupplementKey | "",
                  })}
                  data-testid="select-supplement-key"
                  style={{
                    width: "100%",
                    background: V.bg,
                    border: `1px solid ${V.border}`,
                    borderRadius: 10,
                    color: V.white,
                    padding: "10px 12px",
                    fontSize: 14,
                    fontFamily: V.sans,
                    outline: "none",
                  }}
                >
                  <option value="">Free-form (no auto-dose)</option>
                  {SUPPLEMENT_CATALOG.map((entry) => (
                    <option key={entry.key} value={entry.key}>{entry.label}</option>
                  ))}
                </select>
              </label>
              {(form.supplementKey === "creatine" || form.supplementKey === "beta_alanine") && (
                <Field
                  label="Loading start date (YYYY-MM-DD)"
                  value={form.loadingStartDate}
                  onChange={(v) => setForm({ ...form, loadingStartDate: v })}
                  placeholder="Auto-set on save if empty"
                  testId="input-supplement-loading-start"
                  maxLength={10}
                />
              )}
              {form.supplementKey !== "" && (
                <>
                  <Field
                    label="Override daily dose (g) — leave blank to use formula"
                    value={form.overrideDailyDoseG}
                    onChange={(v) => setForm({ ...form, overrideDailyDoseG: v })}
                    placeholder="e.g. 3"
                    testId="input-supplement-override-dose"
                    maxLength={6}
                  />
                  {form.overrideDailyDoseG.trim() !== "" && (
                    <Field
                      label="Override reason"
                      value={form.overrideReason}
                      onChange={(v) => setForm({ ...form, overrideReason: v })}
                      placeholder="e.g. GI tolerance, kidney check"
                      testId="input-supplement-override-reason"
                      maxLength={500}
                    />
                  )}
                </>
              )}
            </div>

            {/* Task #401 — Reminder schedule. Picking a timing type opts the
                row into the Today's Timeline + inbox reminders. Leaving it
                blank keeps the row free-text only (legacy behavior). */}
            <div style={{
              borderTop: `1px solid ${V.border}`,
              paddingTop: 14,
              marginTop: 4,
              marginBottom: 8,
            }}>
              <div style={{
                fontSize: 10, fontWeight: 700, color: V.muted, letterSpacing: 1.2,
                textTransform: "uppercase", marginBottom: 8,
              }}>
                Reminder schedule (optional)
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 12 }}>
                <Field
                  label="Dose amount"
                  value={form.dosageAmount}
                  onChange={(v) => setForm({ ...form, dosageAmount: v })}
                  placeholder="e.g. 5"
                  testId="input-supplement-dosage-amount"
                  maxLength={8}
                />
                <Field
                  label="Unit"
                  value={form.dosageUnit}
                  onChange={(v) => setForm({ ...form, dosageUnit: v })}
                  placeholder="g / mg / ml"
                  testId="input-supplement-dosage-unit"
                  maxLength={20}
                />
                <Field
                  label="Times per day"
                  value={form.frequencyPerDay}
                  onChange={(v) => setForm({ ...form, frequencyPerDay: v })}
                  placeholder="1"
                  testId="input-supplement-frequency"
                  maxLength={2}
                />
              </div>
              <label style={{ display: "block", marginBottom: 12 }}>
                <div style={{
                  fontSize: 10, fontWeight: 700, color: V.muted, letterSpacing: 1.2,
                  textTransform: "uppercase", marginBottom: 6,
                }}>When</div>
                <select
                  value={form.timingType}
                  onChange={(e) => setForm({
                    ...form,
                    timingType: e.target.value as FormState["timingType"],
                  })}
                  data-testid="select-supplement-timing-type"
                  style={{
                    width: "100%",
                    background: V.bg,
                    border: `1px solid ${V.border}`,
                    borderRadius: 10,
                    color: V.white,
                    padding: "10px 12px",
                    fontSize: 14,
                    fontFamily: V.sans,
                    outline: "none",
                  }}
                >
                  <option value="">No reminders (free-text only)</option>
                  <option value="clock">At specific time</option>
                  <option value="preWorkout">Before workout</option>
                  <option value="postWorkout">After workout</option>
                  <option value="preSleep">Before sleep</option>
                  <option value="withMeal">With meal</option>
                </select>
              </label>
              {form.timingType === "clock" && (
                <Field
                  label="Time (HH:MM, 24h)"
                  value={form.timingClock}
                  onChange={(v) => setForm({ ...form, timingClock: v })}
                  placeholder="08:00"
                  testId="input-supplement-timing-clock"
                  maxLength={5}
                />
              )}
              {(form.timingType === "preWorkout" ||
                form.timingType === "postWorkout" ||
                form.timingType === "preSleep") && (
                <Field
                  label="Offset minutes"
                  value={form.timingOffsetMin}
                  onChange={(v) => setForm({ ...form, timingOffsetMin: v })}
                  placeholder={form.timingType === "preSleep" ? "60" : "30"}
                  testId="input-supplement-timing-offset"
                  maxLength={3}
                />
              )}
              {form.timingType === "withMeal" && (
                <label style={{ display: "block", marginBottom: 6 }}>
                  <div style={{
                    fontSize: 10, fontWeight: 700, color: V.muted, letterSpacing: 1.2,
                    textTransform: "uppercase", marginBottom: 6,
                  }}>Meal</div>
                  <select
                    value={form.timingMealAnchor}
                    onChange={(e) => setForm({
                      ...form,
                      timingMealAnchor: e.target.value as FormState["timingMealAnchor"],
                    })}
                    data-testid="select-supplement-timing-meal"
                    style={{
                      width: "100%",
                      background: V.bg,
                      border: `1px solid ${V.border}`,
                      borderRadius: 10,
                      color: V.white,
                      padding: "10px 12px",
                      fontSize: 14,
                      fontFamily: V.sans,
                      outline: "none",
                    }}
                  >
                    <option value="">Pick a meal…</option>
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="dinner">Dinner</option>
                  </select>
                </label>
              )}
            </div>

            <label style={{
              display: "flex", alignItems: "center", gap: 10,
              padding: "10px 0", marginBottom: 6, cursor: "pointer",
            }}>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                data-testid="input-supplement-active"
                style={{ width: 16, height: 16, accentColor: V.volt }}
              />
              <span style={{ fontSize: 13, color: V.white }}>
                Active (show on dashboard)
              </span>
            </label>

            {formError && (
              <div
                role="alert"
                data-testid="text-supplement-form-error"
                style={{
                  background: `${V.red}18`,
                  border: `1px solid ${V.red}40`,
                  color: "#ff8a8a",
                  borderRadius: 10,
                  padding: "8px 12px",
                  fontSize: 12,
                  marginBottom: 12,
                }}
              >
                {formError}
              </div>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
              <button
                type="button"
                onClick={closeEditor}
                data-testid="button-supplement-cancel-bottom"
                style={{
                  flex: 1,
                  background: "transparent",
                  border: `1px solid ${V.border}`,
                  color: V.white,
                  borderRadius: 12,
                  padding: "12px 16px",
                  fontSize: 12, fontWeight: 700, letterSpacing: 1,
                  textTransform: "uppercase", cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saveMutation.isPending}
                data-testid="button-supplement-save"
                style={{
                  flex: 1,
                  background: V.volt, color: "#000",
                  border: "none", borderRadius: 12,
                  padding: "12px 16px",
                  fontSize: 12, fontWeight: 700, letterSpacing: 1,
                  textTransform: "uppercase", cursor: "pointer",
                  opacity: saveMutation.isPending ? 0.6 : 1,
                }}
              >
                {saveMutation.isPending
                  ? "Saving…"
                  : editingId == null ? "Add" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Task #272 — recommended-dose card. Shows the formula breakdown,
// per-dose schedule, the active phase (loading/maintenance/single),
// and any safety warnings from the engine. Also flags coach overrides.
function DosingCard({ dosing, accent }: { dosing: DosingResult; accent: string }) {
  const overrideActive = dosing.overridden;
  const phaseLabel: Record<DosingResult["phase"], string> = {
    loading: "Loading",
    maintenance: "Maintenance",
    single: "Single dose",
  };
  return (
    <div
      data-testid={`dosing-card-${dosing.supplementKey}`}
      style={{
        marginTop: 10,
        background: V.bg,
        border: `1px solid ${overrideActive ? `${V.orange}50` : `${accent}25`}`,
        borderRadius: 12,
        padding: "10px 12px",
      }}
    >
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        gap: 8, marginBottom: 6,
      }}>
        <div style={{
          fontSize: 9, fontWeight: 800, letterSpacing: 1.2,
          textTransform: "uppercase", color: overrideActive ? V.orange : accent,
        }}>
          {overrideActive ? "Coach/athlete override" : "ISSN recommended"}
        </div>
        <div style={{
          fontSize: 9, fontWeight: 700, letterSpacing: 0.8,
          textTransform: "uppercase", color: V.muted,
        }}>
          {phaseLabel[dosing.phase] ?? dosing.phase}
          {dosing.phase === "loading" && dosing.loadingDaysRemaining > 0
            ? ` · ${dosing.loadingDaysRemaining}d left`
            : ""}
        </div>
      </div>
      <div
        data-testid={`dosing-daily-${dosing.supplementKey}`}
        style={{ fontSize: 16, fontWeight: 700, color: V.white, lineHeight: 1.2 }}
      >
        {dosing.dailyDoseG} g <span style={{ color: V.muted, fontSize: 11, fontWeight: 500 }}>/ day</span>
      </div>
      {dosing.formula && (
        <div
          data-testid={`dosing-formula-${dosing.supplementKey}`}
          style={{
            fontSize: 11, color: V.muted, marginTop: 6,
            fontFamily: "monospace", lineHeight: 1.4,
          }}
        >
          {dosing.formula}
        </div>
      )}
      {dosing.schedule.length > 0 && (
        <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 3 }}>
          {dosing.schedule.map((t, i) => (
            <div key={i} style={{ fontSize: 11, color: V.white, opacity: 0.85 }}>
              <span style={{ color: V.muted, marginRight: 6 }}>{t.label}</span>
              <span style={{ fontWeight: 600 }}>{t.amount}</span>
              {t.note && <span style={{ color: V.muted, marginLeft: 6 }}>· {t.note}</span>}
            </div>
          ))}
        </div>
      )}
      {dosing.evidenceNote && (
        <div style={{
          fontSize: 10, color: V.muted, marginTop: 6, lineHeight: 1.4,
          letterSpacing: 0.2,
        }}>
          {dosing.evidenceNote}
        </div>
      )}
      {dosing.warnings && dosing.warnings.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {dosing.warnings.map((w, i) => (
            <div
              key={i}
              data-testid={`dosing-warning-${dosing.supplementKey}-${i}`}
              style={{
                fontSize: 11, color: V.orange,
                background: `${V.orange}12`,
                border: `1px solid ${V.orange}30`,
                borderRadius: 8,
                padding: "6px 8px",
                marginBottom: 4,
                lineHeight: 1.35,
              }}
            >
              ⚠ {w}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SectionTitle({ label }: { label: string }) {
  return (
    <div
      className="font-bebas"
      style={{
        fontSize: 18, fontWeight: 400, color: "#FFFFFF",
        letterSpacing: 1.6, textTransform: "uppercase",
        margin: "18px 4px 10px",
      }}
    >
      {label}
    </div>
  );
}

function SupplementRow({
  row, error, logging, pendingLogDate, toggling, deleting,
  onLog, onLogDate, onClearError, onEdit, onDeactivate, onActivate, onDelete, onOpenDetail,
}: {
  row: Row;
  error: string | null;
  logging: boolean;
  pendingLogDate: string | null;
  toggling: boolean;
  deleting: boolean;
  onLog: () => void;
  onLogDate: (logDate: string) => void;
  onClearError: () => void;
  onEdit: () => void;
  onDeactivate: () => void;
  onActivate: () => void;
  onDelete: () => void;
  onOpenDetail: () => void;
}) {
  const taken = row.takenToday;
  const active = row.isActive !== false;
  const accent = !active ? V.muted : taken ? V.green : V.blue;
  const [pickerOpen, setPickerOpen] = useState(false);

  const recentDates = useMemo(() => lastNDatesUtc(7), []);
  const todayStr = recentDates[0];
  const loggedSet = useMemo(
    () => new Set(row.recentLogDates ?? []),
    [row.recentLogDates],
  );

  const togglePicker = () => {
    setPickerOpen((v) => {
      // Clear any prior error when opening the picker so old messages don't linger.
      if (!v) onClearError();
      return !v;
    });
  };

  const detailParts = [row.dose, row.schedule, row.timing].filter(
    (s): s is string => !!s && s.trim().length > 0,
  );

  const last7 = Math.max(0, Math.min(7, row.last7Taken ?? 0));
  const streak = Math.max(0, row.currentStreak ?? 0);
  // Backend looks back 730 days for streak math; only clip the label when we
  // actually hit the lookup ceiling.
  const streakLabel = streak >= 730 ? "730+ day streak" : `${streak}-day streak`;
  const showStreak = streak > 0;

  return (
    <div
      data-testid={`row-supplement-${row.id}`}
      style={{
        background: V.cardAlt,
        border: `1px solid ${V.border}`,
        borderLeft: active ? `3px solid ${V.volt}` : `1px solid ${V.border}`,
        borderRadius: 14,
        padding: "14px 16px",
        marginBottom: 12,
        opacity: active ? 1 : 0.7,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{
          width: 40, height: 40, borderRadius: 12, flexShrink: 0,
          background: `${accent}15`, border: `1px solid ${accent}30`,
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <Ico d={I.bolt} size={18} color={accent} />
        </div>
        <button
          type="button"
          onClick={onOpenDetail}
          aria-label={`Open ${row.name} adherence history`}
          data-testid={`button-supplement-open-${row.id}`}
          style={{
            flex: 1, minWidth: 0, textAlign: "left",
            background: "transparent", border: "none", padding: 0,
            color: "inherit", font: "inherit", cursor: "pointer",
          }}
        >
          <div
            data-testid={`text-supplement-name-${row.id}`}
            style={{
              fontSize: 14, fontWeight: 700, color: V.white,
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}
          >
            {row.name}
          </div>
          {detailParts.length > 0 && (
            <div
              data-testid={`text-supplement-detail-${row.id}`}
              style={{
                fontSize: 11, color: V.muted, marginTop: 3,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}
            >
              {detailParts.join(" · ")}
            </div>
          )}
          {row.notes && (
            <div style={{
              fontSize: 11, color: V.muted, marginTop: 3, lineHeight: 1.4,
              opacity: 0.85,
            }}>
              {row.notes}
            </div>
          )}
          {row.insightText && (
            <div
              data-testid={`text-supplement-insight-${row.id}`}
              style={{
                fontSize: 11, color: accent, marginTop: 4, fontWeight: 600,
              }}
            >
              {row.insightText}
            </div>
          )}
          <div
            data-testid={`text-supplement-adherence-${row.id}`}
            style={{
              display: "flex", alignItems: "center", gap: 8,
              flexWrap: "wrap", marginTop: 6,
              fontSize: 10, fontWeight: 700, letterSpacing: 0.8,
              textTransform: "uppercase",
            }}
          >
            <span style={{ color: V.muted }}>
              Taken {last7}/7 last week
            </span>
            {showStreak && (
              <span
                data-testid={`text-supplement-streak-${row.id}`}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 4,
                  color: V.volt,
                }}
              >
                <Ico d={I.bolt} size={11} color={V.volt} sw={2.4} />
                {streakLabel}
              </span>
            )}
            <span style={{ color: V.muted, opacity: 0.7 }}>
              · View history
            </span>
          </div>
        </button>

        {active ? (
          <button
            type="button"
            onClick={onLog}
            disabled={taken || logging}
            aria-label={taken ? `${row.name} taken today` : `Mark ${row.name} taken`}
            data-testid={`button-supplement-log-${row.id}`}
            style={{
              flexShrink: 0,
              width: 40, height: 40, borderRadius: 12,
              background: taken ? `${accent}25` : "transparent",
              border: `1.5px solid ${accent}${taken ? "" : "60"}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: taken ? "default" : logging ? "progress" : "pointer",
              opacity: logging ? 0.7 : 1,
            }}
          >
            {taken ? (
              <Ico d={I.check} size={18} color={accent} sw={3} />
            ) : logging ? (
              <span style={{
                fontSize: 10, color: accent, fontWeight: 700,
              }}>…</span>
            ) : (
              <Ico d={I.check} size={16} color={accent} sw={2.2} />
            )}
          </button>
        ) : (
          <div
            data-testid={`status-supplement-inactive-${row.id}`}
            aria-label={taken
              ? `${row.name} inactive — already taken today`
              : `${row.name} inactive — not taken today`}
            title={taken ? "Taken today" : "Not taken today"}
            style={{
              flexShrink: 0,
              display: "flex", alignItems: "center", gap: 6,
              padding: "6px 10px", borderRadius: 999,
              background: "transparent",
              border: `1px solid ${V.border}`,
              fontSize: 9, fontWeight: 700, letterSpacing: 1,
              textTransform: "uppercase", color: V.muted,
              whiteSpace: "nowrap",
            }}
          >
            {taken ? (
              <Ico d={I.check} size={11} color={V.green} sw={2.5} />
            ) : (
              <span style={{
                width: 8, height: 8, borderRadius: "50%",
                border: `1px solid ${V.muted}`, display: "inline-block",
              }} />
            )}
            {taken ? "Taken" : "Off"}
          </div>
        )}
      </div>

      {/* Task #272 — recommended-dose card. Only renders when the row is
          mapped to a SupplementKey (creatine/caffeine/etc) and the engine
          had enough context to compute. */}
      {row.dosing && <DosingCard dosing={row.dosing} accent={accent} />}

      {error && (
        <div
          role="alert"
          data-testid={`text-supplement-row-error-${row.id}`}
          style={{
            marginTop: 8, fontSize: 11, color: "#ff8a8a",
          }}
        >
          {error}
        </div>
      )}

      {active && pickerOpen && (
        <div
          id={`picker-supplement-backlog-${row.id}`}
          data-testid={`picker-supplement-backlog-${row.id}`}
          style={{
            marginTop: 12,
            paddingTop: 12,
            borderTop: `1px solid ${V.border}`,
          }}
        >
          <div style={{
            fontSize: 10, fontWeight: 700, color: V.muted,
            letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 8,
          }}>
            Log for a different day
          </div>
          <div style={{
            display: "flex", gap: 6, overflowX: "auto",
            paddingBottom: 4, marginRight: -16, paddingRight: 16,
          }}>
            {recentDates.map((d) => {
              const isLogged = loggedSet.has(d);
              const isPending = logging && pendingLogDate === d;
              const { primary, secondary } = formatDateChip(d, todayStr);
              const isToday = d === todayStr;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onLogDate(d)}
                  disabled={isLogged || logging}
                  aria-label={
                    isLogged
                      ? `Already logged on ${d}`
                      : `Log ${row.name} for ${d}`
                  }
                  data-testid={`button-supplement-log-date-${row.id}-${d}`}
                  style={{
                    flexShrink: 0,
                    minWidth: 60,
                    padding: "8px 10px",
                    borderRadius: 12,
                    background: isLogged
                      ? `${V.green}18`
                      : isToday ? `color-mix(in srgb, ${V.volt} 6%, transparent)` : "transparent",
                    border: `1px solid ${
                      isLogged
                        ? `${V.green}50`
                        : isToday ? `color-mix(in srgb, ${V.volt} 25%, transparent)` : V.border
                    }`,
                    color: isLogged ? V.green : V.white,
                    cursor: isLogged ? "default" : logging ? "progress" : "pointer",
                    opacity: isPending ? 0.6 : 1,
                    display: "flex", flexDirection: "column",
                    alignItems: "center", gap: 2,
                  }}
                >
                  <span style={{
                    fontSize: 10, fontWeight: 700, letterSpacing: 0.6,
                    textTransform: "uppercase",
                    color: isLogged ? V.green : isToday ? V.volt : V.muted,
                  }}>
                    {primary}
                  </span>
                  {secondary ? (
                    <span style={{
                      fontSize: 14, fontWeight: 700,
                      color: isLogged ? V.green : V.white,
                      lineHeight: 1,
                    }}>
                      {secondary}
                    </span>
                  ) : null}
                  {isLogged && (
                    <Ico d={I.check} size={12} color={V.green} sw={3} />
                  )}
                </button>
              );
            })}
          </div>
          <div style={{
            fontSize: 10, color: V.muted, marginTop: 8,
            letterSpacing: 0.4,
          }}>
            Last 7 days · already-logged days are checked
          </div>
        </div>
      )}

      <div style={{
        display: "flex", gap: 8, marginTop: 12,
        paddingTop: 12, borderTop: `1px solid ${V.border}`,
        flexWrap: "wrap",
      }}>
        {active && (
          <button
            type="button"
            onClick={togglePicker}
            aria-expanded={pickerOpen}
            aria-controls={`picker-supplement-backlog-${row.id}`}
            data-testid={`button-supplement-log-for-${row.id}`}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              background: pickerOpen ? `color-mix(in srgb, ${V.volt} 9%, transparent)` : V.card,
              color: pickerOpen ? V.volt : V.white,
              border: `1px solid ${pickerOpen ? `color-mix(in srgb, ${V.volt} 31%, transparent)` : V.border}`,
              borderRadius: 8,
              padding: "6px 10px", fontSize: 11, fontWeight: 700,
              letterSpacing: 0.6, textTransform: "uppercase",
              cursor: "pointer",
            }}
          >
            <Ico
              d="M8 2v4 M16 2v4 M3 10h18 M5 6h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"
              size={12}
              color={pickerOpen ? V.volt : V.white}
            />
            {pickerOpen ? "Close" : "Log for…"}
          </button>
        )}
        <button
          type="button"
          onClick={onEdit}
          data-testid={`button-supplement-edit-${row.id}`}
          style={{
            display: "flex", alignItems: "center", gap: 6,
            background: V.card, color: V.white,
            border: `1px solid ${V.border}`, borderRadius: 8,
            padding: "6px 10px", fontSize: 11, fontWeight: 700,
            letterSpacing: 0.6, textTransform: "uppercase",
            cursor: "pointer",
          }}
        >
          <Ico d={I.pencil} size={12} color={V.white} />
          Edit
        </button>
        {active ? (
          <button
            type="button"
            onClick={onDeactivate}
            disabled={toggling}
            data-testid={`button-supplement-deactivate-${row.id}`}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              background: V.card, color: V.muted,
              border: `1px solid ${V.border}`, borderRadius: 8,
              padding: "6px 10px", fontSize: 11, fontWeight: 700,
              letterSpacing: 0.6, textTransform: "uppercase",
              cursor: "pointer", opacity: toggling ? 0.6 : 1,
            }}
          >
            <Ico d={I.power} size={12} color={V.muted} />
            {toggling ? "…" : "Deactivate"}
          </button>
        ) : (
          <button
            type="button"
            onClick={onActivate}
            disabled={toggling}
            data-testid={`button-supplement-activate-${row.id}`}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              background: V.card, color: V.volt,
              border: `1px solid color-mix(in srgb, ${V.volt} 25%, transparent)`, borderRadius: 8,
              padding: "6px 10px", fontSize: 11, fontWeight: 700,
              letterSpacing: 0.6, textTransform: "uppercase",
              cursor: "pointer", opacity: toggling ? 0.6 : 1,
            }}
          >
            <Ico d={I.power} size={12} color={V.volt} />
            {toggling ? "…" : "Reactivate"}
          </button>
        )}
        <div style={{ flex: 1 }} />
        <button
          type="button"
          onClick={onDelete}
          disabled={deleting}
          data-testid={`button-supplement-delete-${row.id}`}
          style={{
            display: "flex", alignItems: "center", gap: 6,
            background: V.card, color: V.red,
            border: `1px solid ${V.red}30`, borderRadius: 8,
            padding: "6px 10px", fontSize: 11, fontWeight: 700,
            letterSpacing: 0.6, textTransform: "uppercase",
            cursor: "pointer", opacity: deleting ? 0.6 : 1,
          }}
        >
          <Ico d={I.trash} size={12} color={V.red} />
          {deleting ? "…" : "Delete"}
        </button>
      </div>
    </div>
  );
}

const HISTORY_RANGES: { label: string; days: number }[] = [
  { label: "30D", days: 30 },
  { label: "60D", days: 60 },
  { label: "90D", days: 90 },
];

function SupplementDetailModal({
  row, onClose,
}: {
  row: Row;
  onClose: () => void;
}) {
  const [days, setDays] = useState<number>(90);
  const { data, isLoading, isError, error } = useQuery<HistoryResponse>({
    queryKey: ["/api/supplements", row.id, "history", days],
    queryFn: async () => {
      const res = await fetch(
        `/api/supplements/${row.id}/history?days=${days}`,
        { credentials: "include" },
      );
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `Request failed (${res.status})`);
      }
      return res.json();
    },
  });

  const history = data?.history ?? [];
  const takenInWindow = data?.takenInWindow ?? 0;
  const adherencePct = history.length > 0
    ? Math.round((takenInWindow / history.length) * 100)
    : 0;
  const streak = data?.currentStreak ?? row.currentStreak ?? 0;
  const streakLabel = streak >= 730 ? "730+" : String(streak);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${row.name} adherence history`}
      data-testid="modal-supplement-detail"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 110,
        background: "rgba(0,0,0,0.65)",
        display: "flex", alignItems: "flex-end", justifyContent: "center",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 560,
          background: V.card,
          borderTopLeftRadius: 20, borderTopRightRadius: 20,
          padding: "18px 20px 24px",
          borderTop: `1px solid ${V.border}`,
          maxHeight: "92vh",
          overflowY: "auto",
        }}
      >
        <div style={{
          display: "flex", alignItems: "flex-start", justifyContent: "space-between",
          gap: 10, marginBottom: 14,
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{
              fontSize: 10, fontWeight: 700, color: V.muted,
              letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 4,
            }}>
              Adherence history
            </div>
            <div
              data-testid="text-detail-supplement-name"
              style={{
                fontFamily: V.display, fontSize: 24, letterSpacing: 1.2,
                color: V.white, lineHeight: 1.05,
              }}
            >
              {row.name.toUpperCase()}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            data-testid="button-supplement-detail-close"
            style={{
              flexShrink: 0,
              width: 32, height: 32, borderRadius: 8,
              background: "transparent", border: `1px solid ${V.border}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Ico d={I.close} size={14} color={V.white} />
          </button>
        </div>

        {/* Stat tiles */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 8, marginBottom: 14,
        }}>
          <StatTile
            label="Streak"
            value={streakLabel}
            unit={streak === 1 ? "day" : "days"}
            accent={V.volt}
            testId="stat-detail-streak"
          />
          <StatTile
            label="Last 7 days"
            value={`${data?.last7Taken ?? row.last7Taken ?? 0}`}
            unit="of 7"
            accent={V.green}
            testId="stat-detail-last7"
          />
          <StatTile
            label={`Last ${history.length || days}d`}
            value={`${adherencePct}%`}
            unit={`${takenInWindow}/${history.length || days}`}
            accent={V.blue}
            testId="stat-detail-adherence"
          />
        </div>

        {/* Range picker */}
        <div
          role="tablist"
          aria-label="History range"
          style={{
            display: "flex", gap: 6, marginBottom: 14,
          }}
        >
          {HISTORY_RANGES.map((r) => {
            const selected = r.days === days;
            return (
              <button
                key={r.days}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setDays(r.days)}
                data-testid={`button-history-range-${r.days}`}
                style={{
                  flex: 1,
                  background: selected ? V.volt : "transparent",
                  color: selected ? "#000" : V.white,
                  border: `1px solid ${selected ? V.volt : V.border}`,
                  borderRadius: 999,
                  padding: "8px 10px",
                  fontSize: 11, fontWeight: 700, letterSpacing: 1,
                  textTransform: "uppercase", cursor: "pointer",
                }}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        {/* Calendar */}
        {isLoading && !data && (
          <div
            data-testid="text-detail-loading"
            style={{ color: V.muted, fontSize: 13, padding: "20px 4px" }}
          >
            Loading history…
          </div>
        )}
        {isError && (
          <div
            role="alert"
            data-testid="text-detail-error"
            style={{
              background: `${V.red}18`,
              border: `1px solid ${V.red}40`,
              color: "#ff8a8a",
              borderRadius: 10,
              padding: "10px 12px",
              fontSize: 12,
            }}
          >
            {error instanceof Error ? error.message : "Could not load history"}
          </div>
        )}
        {data && history.length > 0 && (
          <HistoryCalendar history={history} />
        )}
        {data && history.length === 0 && (
          <div
            data-testid="empty-detail-history"
            style={{ color: V.muted, fontSize: 13, padding: "20px 4px" }}
          >
            No history yet — log this supplement to start your streak.
          </div>
        )}

        {/* Legend */}
        <div style={{
          display: "flex", alignItems: "center", gap: 14,
          marginTop: 14, fontSize: 10, color: V.muted,
          letterSpacing: 1, textTransform: "uppercase", fontWeight: 700,
        }}>
          <LegendDot color={V.green} label="Taken" />
          <LegendDot color={V.dim} label="Missed" />
        </div>
      </div>
    </div>
  );
}

function StatTile({
  label, value, unit, accent, testId,
}: {
  label: string; value: string; unit?: string; accent: string; testId: string;
}) {
  return (
    <div
      data-testid={testId}
      style={{
        background: V.cardAlt,
        border: `1px solid ${accent}25`,
        borderRadius: 12,
        padding: "10px 12px",
        minWidth: 0,
      }}
    >
      <div style={{
        fontSize: 9, fontWeight: 700, color: V.muted,
        letterSpacing: 1, textTransform: "uppercase",
      }}>
        {label}
      </div>
      <div style={{
        fontFamily: V.display, fontSize: 26, color: accent,
        lineHeight: 1.05, marginTop: 2, letterSpacing: 0.5,
      }}>
        {value}
      </div>
      {unit && (
        <div style={{ fontSize: 10, color: V.muted, marginTop: 2 }}>
          {unit}
        </div>
      )}
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span style={{
        width: 10, height: 10, borderRadius: 3,
        background: color, display: "inline-block",
        border: `1px solid ${color}50`,
      }} />
      {label}
    </span>
  );
}

// Calendar grid: columns are weeks, rows are weekdays (Sun→Sat). The window
// is right-aligned so the last column always ends with today; leading blank
// cells fill the first column when the window doesn't start on a Sunday.
function HistoryCalendar({ history }: { history: HistoryDay[] }) {
  if (history.length === 0) return null;
  // Determine weekday of the first day so we know how many leading blanks to add.
  const firstDate = new Date(`${history[0].date}T00:00:00Z`);
  const leading = firstDate.getUTCDay(); // 0..6 Sun..Sat
  const cells: (HistoryDay | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...history,
  ];
  // Pad to a full week at the end.
  while (cells.length % 7 !== 0) cells.push(null);
  // Build column-major weeks.
  const weeks: (HistoryDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const monthLabel = (d: HistoryDay | null) => {
    if (!d) return "";
    const dt = new Date(`${d.date}T00:00:00Z`);
    return dt.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  };

  // Per-week month label (only when the month changes vs previous week's first day).
  const monthHeaders = weeks.map((week, i) => {
    const firstReal = week.find((c): c is HistoryDay => !!c);
    if (!firstReal) return "";
    const label = monthLabel(firstReal);
    if (i === 0) return label;
    const prev = weeks[i - 1].find((c): c is HistoryDay => !!c);
    if (prev && monthLabel(prev) === label) return "";
    return label;
  });

  const dayLabels = ["S", "M", "T", "W", "T", "F", "S"];

  return (
    <div
      data-testid="grid-supplement-history"
      style={{
        background: V.cardAlt,
        border: `1px solid ${V.border}`,
        borderRadius: 12,
        padding: "12px",
        overflowX: "auto",
      }}
    >
      {/* Month header row */}
      <div style={{
        display: "grid",
        gridTemplateColumns: `18px repeat(${weeks.length}, 14px)`,
        gap: 4, marginBottom: 6,
        fontSize: 9, color: V.muted, letterSpacing: 0.5,
      }}>
        <div />
        {monthHeaders.map((m, i) => (
          <div
            key={i}
            style={{
              gridColumn: `${i + 2} / span 1`,
              whiteSpace: "nowrap",
              minWidth: 0,
              fontWeight: 700, textTransform: "uppercase",
            }}
          >
            {m}
          </div>
        ))}
      </div>
      {/* Body: weekday axis + week columns */}
      <div style={{
        display: "grid",
        gridTemplateColumns: `18px repeat(${weeks.length}, 14px)`,
        gap: 4,
      }}>
        {/* Weekday axis */}
        <div style={{
          display: "grid", gridTemplateRows: "repeat(7, 14px)", gap: 4,
        }}>
          {dayLabels.map((d, i) => (
            <div
              key={i}
              style={{
                fontSize: 9, color: V.muted, lineHeight: "14px",
                textAlign: "right", paddingRight: 2,
                visibility: i % 2 === 1 ? "visible" : "hidden",
              }}
            >
              {d}
            </div>
          ))}
        </div>
        {/* Week columns */}
        {weeks.map((week, wi) => (
          <div
            key={wi}
            style={{
              display: "grid", gridTemplateRows: "repeat(7, 14px)", gap: 4,
            }}
          >
            {week.map((cell, di) => {
              if (!cell) {
                return <div key={di} />;
              }
              const bg = cell.taken ? V.green : V.dim;
              const border = cell.taken ? `${V.green}80` : V.border;
              return (
                <div
                  key={di}
                  data-testid={`cell-history-${cell.date}`}
                  data-taken={cell.taken ? "true" : "false"}
                  title={`${cell.date} — ${cell.taken ? "Taken" : "Missed"}`}
                  style={{
                    width: 14, height: 14, borderRadius: 3,
                    background: bg,
                    border: `1px solid ${border}`,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
