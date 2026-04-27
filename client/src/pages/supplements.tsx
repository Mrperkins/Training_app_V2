import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { UserSupplement } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";

const V = {
  volt: "#C8FF00",
  bg: "#090909",
  card: "#111",
  cardAlt: "#0c0c16",
  border: "#1e1e1e",
  white: "#fff",
  muted: "#666",
  dim: "#333",
  red: "#FF453A",
  orange: "#FF9F0A",
  blue: "#0A84FF",
  green: "#30D158",
  display: "'Bebas Neue','Anton',sans-serif",
  sans: "'DM Sans','Helvetica Neue',sans-serif",
};

type Row = UserSupplement & { takenToday: boolean; recentLogDates?: string[] };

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
};

const blankForm = (): FormState => ({
  name: "",
  dose: "",
  schedule: "",
  timing: "",
  notes: "",
  isActive: true,
});

function rowToForm(r: UserSupplement): FormState {
  return {
    name: r.name ?? "",
    dose: r.dose ?? "",
    schedule: r.schedule ?? "",
    timing: r.timing ?? "",
    notes: r.notes ?? "",
    isActive: r.isActive !== false,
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

export default function SupplementsPage() {
  const [, navigate] = useLocation();
  const { data: supplements, isLoading } = useQuery<Row[]>({
    queryKey: ["/api/supplements"],
  });

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(blankForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);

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

  // Lock scroll while modal is open
  useEffect(() => {
    if (!editorOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [editorOpen]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name.trim(),
        dose: form.dose.trim() || null,
        schedule: form.schedule.trim() || null,
        timing: form.timing.trim() || null,
        notes: form.notes.trim() || null,
        isActive: form.isActive,
      };
      if (editingId == null) {
        const res = await apiRequest("POST", "/api/supplements", payload);
        return res.json();
      }
      const res = await apiRequest("PATCH", `/api/supplements/${editingId}`, payload);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/supplements"] });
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

  return (
    <div
      data-testid="page-supplements"
      style={{
        minHeight: "100vh",
        background: V.bg,
        color: V.white,
        fontFamily: V.sans,
      }}
    >
      {/* Header */}
      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "16px 20px 4px",
      }}>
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
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontFamily: V.display, fontSize: 26, letterSpacing: 1.5,
              lineHeight: 1, color: V.white,
            }}
            data-testid="text-supplements-title"
          >
            SUPPLEMENTS
          </div>
          <div style={{
            fontSize: 11, color: V.muted, marginTop: 4,
            letterSpacing: 0.4,
          }}>
            {active.length === 0
              ? "Build your stack"
              : `${takenCount}/${active.length} taken today`}
          </div>
        </div>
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
      <div style={{ padding: "16px 20px 32px" }}>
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
              border: `1px dashed ${V.border}`,
              borderRadius: 16,
              padding: "32px 20px",
              marginTop: 8,
            }}
          >
            <div style={{
              width: 56, height: 56, borderRadius: 16,
              background: `${V.volt}12`, border: `1px solid ${V.volt}30`,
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
          />
        ))}
      </div>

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

function SectionTitle({ label }: { label: string }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, color: V.muted,
      letterSpacing: 1.5, textTransform: "uppercase",
      margin: "18px 4px 10px",
    }}>
      {label}
    </div>
  );
}

function SupplementRow({
  row, error, logging, pendingLogDate, toggling, deleting,
  onLog, onLogDate, onClearError, onEdit, onDeactivate, onActivate, onDelete,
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

  return (
    <div
      data-testid={`row-supplement-${row.id}`}
      style={{
        background: V.cardAlt,
        border: `1px solid ${active ? `${accent}25` : V.border}`,
        borderRadius: 16,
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
        <div style={{ flex: 1, minWidth: 0 }}>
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
        </div>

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
                      : isToday ? `${V.volt}10` : "transparent",
                    border: `1px solid ${
                      isLogged
                        ? `${V.green}50`
                        : isToday ? `${V.volt}40` : V.border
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
              background: pickerOpen ? `${V.volt}18` : "transparent",
              color: pickerOpen ? V.volt : V.white,
              border: `1px solid ${pickerOpen ? `${V.volt}50` : V.border}`,
              borderRadius: 8,
              padding: "6px 10px", fontSize: 11, fontWeight: 600,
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
            background: "transparent", color: V.white,
            border: `1px solid ${V.border}`, borderRadius: 8,
            padding: "6px 10px", fontSize: 11, fontWeight: 600,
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
              background: "transparent", color: V.muted,
              border: `1px solid ${V.border}`, borderRadius: 8,
              padding: "6px 10px", fontSize: 11, fontWeight: 600,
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
              background: "transparent", color: V.volt,
              border: `1px solid ${V.volt}40`, borderRadius: 8,
              padding: "6px 10px", fontSize: 11, fontWeight: 600,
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
            background: "transparent", color: V.red,
            border: `1px solid ${V.red}30`, borderRadius: 8,
            padding: "6px 10px", fontSize: 11, fontWeight: 600,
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
