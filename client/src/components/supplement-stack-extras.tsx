import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend,
} from "recharts";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useUnits } from "@/hooks/use-units";
import { asDate } from "@/lib/dates";

const V = {
  volt: "var(--volt)",
  bg: "var(--ink)",
  card: "var(--ink-3)",
  border: "var(--seam)",
  white: "var(--t1)",
  muted: "var(--t4)",
  green: "#30D158",
  orange: "#FF9F0A",
  red: "#FF453A",
  blue: "#0A84FF",
  display: "var(--font-display)",
  sans: "var(--font-sans)",
};

export type CatalogEntry = {
  id: number;
  key: string;
  name: string;
  category: string;
  mechanism: string;
  evidenceGrade: string;
  typicalDoseText: string;
  typicalDoseAmount: number | null;
  typicalDoseUnit: string | null;
  contraindications: string[];
  citations: string[];
  defaultTimingRule: unknown;
  defaultFrequencyPerDay: number;
  defaultSupplementKey: string | null;
};

export type TimelineIntake = {
  id: number;
  userSupplementId: number;
  name: string;
  catalogKey: string | null;
  scheduledAt: string;
  takenAt: string | null;
  status: "pending" | "taken" | "skipped" | "missed";
  doseLabel: string | null;
  doseAmount: number | null;
  doseUnit: string | null;
};

export type TodayResponse = {
  date: string;
  intakes: TimelineIntake[];
};

export type AdherenceResponse = {
  days: number;
  adherencePct: number | null;
  totalTaken: number;
  totalScheduled: number;
  series: Array<{ date: string; taken: number; skipped: number; missed: number; pending: number }>;
};

const GRADE_COLOR: Record<string, string> = {
  A: V.green,
  B: V.blue,
  C: V.orange,
  D: V.red,
};

function formatClock(iso: string, timeFormat: "12h" | "24h" = "12h"): string {
  try {
    return asDate(iso).toLocaleTimeString(undefined, {
      hour: "numeric", minute: "2-digit",
      hour12: timeFormat === "12h",
    });
  } catch { return ""; }
}

/* ─── Today's Timeline ─────────────────────────────────────────── */

export function TodaysTimeline({ onOpenEvidence }: { onOpenEvidence: (key: string) => void }) {
  const { timeFormat } = useUnits();
  const { data, isLoading } = useQuery<TodayResponse>({
    queryKey: ["/api/supplements/today"],
    refetchInterval: 60_000,
  });

  const takeMut = useMutation({
    mutationFn: async ({ id, action }: { id: number; action: "take" | "skip" }) => {
      const res = await apiRequest("POST", `/api/supplements/intake/${id}/${action}`, {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements/today"] });
      queryClient.invalidateQueries({ queryKey: ["/api/supplements/adherence"] });
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
    },
  });

  const intakes = data?.intakes ?? [];
  const taken = intakes.filter((i) => i.status === "taken").length;
  const total = intakes.length;

  if (isLoading && !data) {
    return (
      <div data-testid="timeline-loading" style={{ color: V.muted, fontSize: 12, padding: 12 }}>
        Loading today's timeline…
      </div>
    );
  }
  if (intakes.length === 0) return null;

  return (
    <div
      data-testid="section-timeline"
      style={{
        background: V.card, border: `1px solid ${V.border}`,
        borderLeft: `3px solid ${V.volt}`, borderRadius: 14,
        padding: 14, marginBottom: 16,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
        <div style={{ fontFamily: V.display, fontSize: 16, letterSpacing: 1.2, color: V.white }}>
          TODAY&apos;S TIMELINE
        </div>
        <div data-testid="text-timeline-progress" style={{ fontSize: 11, color: V.muted, letterSpacing: 0.5 }}>
          {taken}/{total} done
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {intakes.map((intake) => {
          const past = new Date(intake.scheduledAt).getTime() < Date.now();
          const isTaken = intake.status === "taken";
          const isSkipped = intake.status === "skipped";
          const isMissed = intake.status === "missed" || (intake.status === "pending" && past);
          return (
            <div
              key={intake.id}
              data-testid={`row-intake-${intake.id}`}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                background: V.bg, border: `1px solid ${V.border}`,
                borderRadius: 10, padding: "10px 12px",
                opacity: isSkipped ? 0.5 : 1,
              }}
            >
              <div style={{ width: 56, fontFamily: V.display, fontSize: 18, color: V.white, letterSpacing: 0.5 }}>
                {formatClock(intake.scheduledAt, timeFormat)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <button
                  type="button"
                  onClick={() => intake.catalogKey && onOpenEvidence(intake.catalogKey)}
                  disabled={!intake.catalogKey}
                  data-testid={`button-evidence-${intake.id}`}
                  style={{
                    background: "transparent", border: "none", padding: 0,
                    color: V.white, fontSize: 14, fontWeight: 600,
                    textAlign: "left", cursor: intake.catalogKey ? "pointer" : "default",
                    textDecoration: intake.catalogKey ? "underline" : "none",
                    textDecorationColor: V.muted, textUnderlineOffset: 3,
                  }}
                >
                  {intake.name}
                </button>
                <div style={{ fontSize: 11, color: V.muted, marginTop: 2 }}>
                  {intake.doseLabel ?? "—"}
                </div>
              </div>
              {isTaken ? (
                <div data-testid={`status-taken-${intake.id}`} style={{
                  fontSize: 10, fontWeight: 700, color: V.green,
                  letterSpacing: 1, textTransform: "uppercase",
                }}>Taken</div>
              ) : isSkipped ? (
                <div data-testid={`status-skipped-${intake.id}`} style={{
                  fontSize: 10, fontWeight: 700, color: V.muted,
                  letterSpacing: 1, textTransform: "uppercase",
                }}>Skipped</div>
              ) : (
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => takeMut.mutate({ id: intake.id, action: "take" })}
                    disabled={takeMut.isPending}
                    data-testid={`button-take-${intake.id}`}
                    style={{
                      background: V.volt, color: "#000", border: "none",
                      borderRadius: 8, padding: "6px 12px",
                      fontSize: 10, fontWeight: 700, letterSpacing: 1,
                      textTransform: "uppercase", cursor: "pointer",
                    }}
                  >Take</button>
                  <button
                    type="button"
                    onClick={() => takeMut.mutate({ id: intake.id, action: "skip" })}
                    disabled={takeMut.isPending}
                    data-testid={`button-skip-${intake.id}`}
                    style={{
                      background: "transparent", color: V.muted,
                      border: `1px solid ${V.border}`, borderRadius: 8,
                      padding: "6px 10px", fontSize: 10, fontWeight: 700,
                      letterSpacing: 1, textTransform: "uppercase", cursor: "pointer",
                    }}
                  >Skip</button>
                </div>
              )}
              {isMissed && intake.status === "pending" && (
                <div data-testid={`status-overdue-${intake.id}`} style={{
                  fontSize: 9, color: V.orange, marginLeft: 4,
                }}>•</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─── 30-day Adherence Chart ───────────────────────────────────── */

export function AdherenceChart() {
  const { data } = useQuery<AdherenceResponse>({
    queryKey: ["/api/supplements/adherence"],
  });
  const series = data?.series ?? [];
  if (series.length === 0) return null;

  const chartData = series.map((d) => ({
    date: d.date.slice(5),
    Taken: d.taken,
    Skipped: d.skipped,
    Missed: d.missed,
    Pending: d.pending,
  }));

  return (
    <div
      data-testid="section-adherence"
      style={{
        background: V.card, border: `1px solid ${V.border}`,
        borderRadius: 14, padding: 14, marginBottom: 16,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
        <div style={{ fontFamily: V.display, fontSize: 16, letterSpacing: 1.2, color: V.white }}>
          30-DAY ADHERENCE
        </div>
        {data?.adherencePct != null && (
          <div data-testid="text-adherence-pct" style={{ fontSize: 11, color: V.muted, letterSpacing: 0.5 }}>
            {data.adherencePct}% taken · {data.totalTaken}/{data.totalScheduled}
          </div>
        )}
      </div>
      <div style={{ width: "100%", height: 180 }}>
        <ResponsiveContainer>
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <XAxis dataKey="date" tick={{ fill: V.muted, fontSize: 9 }} interval="preserveStartEnd" />
            <YAxis tick={{ fill: V.muted, fontSize: 9 }} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: "#ffffff10" }}
              contentStyle={{ background: V.bg, border: `1px solid ${V.border}`, fontSize: 11, color: V.white }}
            />
            <Legend wrapperStyle={{ fontSize: 10, color: V.muted }} />
            <Bar dataKey="Taken" stackId="a" fill={V.green} />
            <Bar dataKey="Skipped" stackId="a" fill={V.muted} />
            <Bar dataKey="Missed" stackId="a" fill={V.red} />
            <Bar dataKey="Pending" stackId="a" fill={V.orange} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ─── Evidence Drawer ─────────────────────────────────────────── */

export function EvidenceDrawer({ catalogKey, onClose }: { catalogKey: string; onClose: () => void }) {
  const { data, isLoading } = useQuery<CatalogEntry>({
    queryKey: ["/api/supplements/catalog", catalogKey],
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="modal-evidence-drawer"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 110,
        background: "rgba(0,0,0,0.7)",
        display: "flex", alignItems: "flex-end", justifyContent: "center",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 560, background: V.card,
          borderTopLeftRadius: 20, borderTopRightRadius: 20,
          padding: "20px 22px 28px", maxHeight: "92vh", overflowY: "auto",
          fontFamily: V.sans, color: V.white,
        }}
      >
        {isLoading || !data ? (
          <div style={{ color: V.muted, fontSize: 13 }}>Loading evidence…</div>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div>
                <div data-testid="text-evidence-name" style={{ fontFamily: V.display, fontSize: 24, letterSpacing: 1.4 }}>
                  {data.name.toUpperCase()}
                </div>
                <div style={{ fontSize: 11, color: V.muted, marginTop: 2, textTransform: "uppercase", letterSpacing: 1 }}>
                  {data.category}
                </div>
              </div>
              <div
                data-testid="badge-evidence-grade"
                style={{
                  width: 44, height: 44, borderRadius: 12,
                  border: `2px solid ${GRADE_COLOR[data.evidenceGrade] ?? V.muted}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontFamily: V.display, fontSize: 22,
                  color: GRADE_COLOR[data.evidenceGrade] ?? V.muted,
                }}
              >
                {data.evidenceGrade}
              </div>
            </div>

            <Section label="Mechanism">
              <div data-testid="text-evidence-mechanism" style={{ fontSize: 13, lineHeight: 1.5 }}>
                {data.mechanism}
              </div>
            </Section>
            <Section label="Typical Dose">
              <div data-testid="text-evidence-dose" style={{ fontSize: 13, lineHeight: 1.5 }}>
                {data.typicalDoseText}
              </div>
            </Section>
            {data.contraindications.length > 0 && (
              <Section label="Contraindications">
                <ul data-testid="list-evidence-contraindications" style={{ paddingLeft: 18, margin: 0, fontSize: 13, lineHeight: 1.6 }}>
                  {data.contraindications.map((c, i) => (<li key={i}>{c}</li>))}
                </ul>
              </Section>
            )}
            {data.citations.length > 0 && (
              <Section label="Citations">
                <ul data-testid="list-evidence-citations" style={{ paddingLeft: 18, margin: 0, fontSize: 12, lineHeight: 1.6, color: V.muted }}>
                  {data.citations.map((c, i) => (<li key={i}>{c}</li>))}
                </ul>
              </Section>
            )}

            <button
              type="button"
              onClick={onClose}
              data-testid="button-evidence-close"
              style={{
                width: "100%", background: V.volt, color: "#000",
                border: "none", borderRadius: 12, padding: "12px",
                fontWeight: 700, letterSpacing: 1, textTransform: "uppercase",
                cursor: "pointer", marginTop: 18,
              }}
            >
              Close
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{
        fontSize: 10, fontWeight: 700, color: V.muted,
        letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 6,
      }}>{label}</div>
      {children}
    </div>
  );
}

/* ─── Catalog Picker ───────────────────────────────────────────── */

export function CatalogPicker({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [q, setQ] = useState("");
  const { data } = useQuery<CatalogEntry[]>({ queryKey: ["/api/supplements/catalog"] });
  const filtered = useMemo(() => {
    const all = data ?? [];
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((e) =>
      e.name.toLowerCase().includes(needle) || e.category.toLowerCase().includes(needle));
  }, [data, q]);

  const addMut = useMutation({
    mutationFn: async (catalogKey: string) => {
      const res = await apiRequest("POST", "/api/supplements/from-catalog", { catalogKey });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
      queryClient.invalidateQueries({ queryKey: ["/api/supplements/today"] });
      queryClient.invalidateQueries({ queryKey: ["/api/supplements/adherence"] });
      onAdded();
    },
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="modal-catalog-picker"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 105,
        background: "rgba(0,0,0,0.7)",
        display: "flex", alignItems: "flex-end", justifyContent: "center",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 560, background: V.card,
          borderTopLeftRadius: 20, borderTopRightRadius: 20,
          padding: "20px 22px 28px", maxHeight: "92vh", overflowY: "auto",
          fontFamily: V.sans, color: V.white,
        }}
      >
        <div style={{ fontFamily: V.display, fontSize: 22, letterSpacing: 1.4, marginBottom: 12 }}>
          ADD FROM CATALOG
        </div>
        <input
          type="text"
          placeholder="Search 30+ supplements…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-testid="input-catalog-search"
          style={{
            width: "100%", background: V.bg, border: `1px solid ${V.border}`,
            borderRadius: 10, padding: "10px 12px", color: V.white,
            fontSize: 14, marginBottom: 12, outline: "none",
          }}
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {filtered.map((e) => (
            <button
              key={e.key}
              type="button"
              onClick={() => addMut.mutate(e.key)}
              disabled={addMut.isPending}
              data-testid={`button-catalog-add-${e.key}`}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                background: V.bg, border: `1px solid ${V.border}`,
                borderRadius: 10, padding: "10px 12px", cursor: "pointer",
                textAlign: "left",
              }}
            >
              <div
                style={{
                  width: 28, height: 28, borderRadius: 8,
                  border: `1.5px solid ${GRADE_COLOR[e.evidenceGrade] ?? V.muted}`,
                  color: GRADE_COLOR[e.evidenceGrade] ?? V.muted,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontFamily: V.display, fontSize: 14, flexShrink: 0,
                }}
              >{e.evidenceGrade}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: V.white, fontSize: 13, fontWeight: 600 }}>{e.name}</div>
                <div style={{ color: V.muted, fontSize: 11, marginTop: 2 }}>
                  {e.typicalDoseText}
                </div>
              </div>
            </button>
          ))}
          {filtered.length === 0 && (
            <div style={{ color: V.muted, fontSize: 12, padding: 12 }}>
              No matches.
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          data-testid="button-catalog-close"
          style={{
            width: "100%", background: "transparent",
            border: `1px solid ${V.border}`, color: V.white,
            borderRadius: 12, padding: "10px",
            letterSpacing: 1, textTransform: "uppercase",
            cursor: "pointer", marginTop: 14, fontSize: 11, fontWeight: 700,
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
