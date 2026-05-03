/**
 * client/src/pages/supplements-print.tsx
 *
 * Page: Supplements Print. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { UserSupplement } from "@shared/schema";
import type {
  AdherenceResponse, TodayResponse, CatalogEntry,
} from "@/components/supplement-stack-extras";

/**
 * Task #401 — Print/PDF view. Plain document styling so the browser's
 * "Print → Save as PDF" produces a clinician-friendly handout listing the
 * full active stack, today's schedule, and 30-day adherence summary.
 */
export default function SupplementsPrintPage() {
  const { data: stack } = useQuery<UserSupplement[]>({ queryKey: ["/api/supplements"] });
  const { data: today } = useQuery<TodayResponse>({ queryKey: ["/api/supplements/today"] });
  const { data: adherence } = useQuery<AdherenceResponse>({ queryKey: ["/api/supplements/adherence"] });
  const { data: catalog } = useQuery<CatalogEntry[]>({ queryKey: ["/api/supplements/catalog"] });

  useEffect(() => {
    document.title = "Supplement Stack — Print";
  }, []);

  const catalogByKey = new Map((catalog ?? []).map((c) => [c.key, c] as const));
  const active = (stack ?? []).filter((s) => s.isActive !== false);

  return (
    <div
      data-testid="page-supplements-print"
      style={{
        background: "#fff", color: "#000", fontFamily: "Georgia, 'Times New Roman', serif",
        padding: "32px 40px", maxWidth: 820, margin: "0 auto", minHeight: "100vh",
      }}
    >
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "baseline",
        borderBottom: "2px solid #000", paddingBottom: 8, marginBottom: 16,
      }}>
        <h1 style={{ margin: 0, fontSize: 28 }}>Supplement Stack</h1>
        <div style={{ fontSize: 12, color: "#444" }}>
          Generated {new Date().toLocaleDateString()}
        </div>
      </div>

      {adherence?.adherencePct != null && (
        <p data-testid="text-print-adherence" style={{ fontSize: 13, marginTop: 0 }}>
          <strong>30-day adherence:</strong> {adherence.adherencePct}% ({adherence.totalTaken} of {adherence.totalScheduled} doses taken)
        </p>
      )}

      <h2 style={{ fontSize: 18, marginTop: 24, marginBottom: 8, borderBottom: "1px solid #000" }}>
        Today's Schedule
      </h2>
      {today && today.intakes.length > 0 ? (
        <table data-testid="table-print-today" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr>
              <th style={th}>Time</th><th style={th}>Supplement</th><th style={th}>Dose</th><th style={th}>Status</th>
            </tr>
          </thead>
          <tbody>
            {today.intakes.map((i) => (
              <tr key={i.id}>
                <td style={td}>{new Date(i.scheduledAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</td>
                <td style={td}>{i.name}</td>
                <td style={td}>{i.doseLabel ?? "—"}</td>
                <td style={td}>{i.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p style={{ fontSize: 12, color: "#444" }}>No scheduled doses for today.</p>
      )}

      <h2 style={{ fontSize: 18, marginTop: 24, marginBottom: 8, borderBottom: "1px solid #000" }}>
        Active Stack ({active.length})
      </h2>
      {active.map((s) => {
        const cat = s.catalogKey ? catalogByKey.get(s.catalogKey) : undefined;
        return (
          <div
            key={s.id}
            data-testid={`block-print-supplement-${s.id}`}
            style={{ marginBottom: 18, paddingBottom: 12, borderBottom: "1px dotted #888" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{s.name}</div>
              {cat && (
                <div style={{ fontSize: 11, color: "#444" }}>
                  Evidence Grade: <strong>{cat.evidenceGrade}</strong>
                </div>
              )}
            </div>
            <div style={{ fontSize: 12, marginTop: 4 }}>
              <strong>Dose:</strong> {s.dose ?? cat?.typicalDoseText ?? "—"}
              {s.timing ? <> · <strong>Timing:</strong> {s.timing}</> : null}
              {s.schedule ? <> · <strong>Schedule:</strong> {s.schedule}</> : null}
            </div>
            {cat && (
              <>
                <div style={{ fontSize: 11, color: "#222", marginTop: 6 }}>
                  <strong>Mechanism:</strong> {cat.mechanism}
                </div>
                {cat.contraindications.length > 0 && (
                  <div style={{ fontSize: 11, color: "#222", marginTop: 4 }}>
                    <strong>Contraindications:</strong> {cat.contraindications.join(", ")}
                  </div>
                )}
              </>
            )}
            {s.notes && (
              <div style={{ fontSize: 11, color: "#444", marginTop: 4, fontStyle: "italic" }}>
                Notes: {s.notes}
              </div>
            )}
          </div>
        );
      })}

      <div style={{ marginTop: 32, paddingTop: 12, borderTop: "1px solid #ccc", fontSize: 10, color: "#666" }}>
        Educational use only. Not medical advice. Consult your physician before starting any supplement,
        especially if pregnant, nursing, or taking prescription medications.
      </div>

      <div className="no-print" style={{ marginTop: 24, textAlign: "center" }}>
        <button
          type="button"
          onClick={() => window.print()}
          data-testid="button-print"
          style={{
            background: "#000", color: "#fff", border: "none",
            padding: "10px 24px", fontSize: 14, cursor: "pointer", borderRadius: 4,
          }}
        >
          Print / Save as PDF
        </button>
      </div>
      <style>{`@media print { .no-print { display: none !important; } }`}</style>
    </div>
  );
}

const th: React.CSSProperties = { textAlign: "left", borderBottom: "1px solid #000", padding: "4px 6px", fontSize: 11 };
const td: React.CSSProperties = { borderBottom: "1px solid #ddd", padding: "4px 6px" };
