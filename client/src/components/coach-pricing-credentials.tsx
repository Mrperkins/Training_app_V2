import { useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { C, Ic, Label, Dots } from "@/lib/volt";
import type {
  CoachRate,
  CoachPromo,
  CoachDiscountCode,
  CoachAccolade,
  CoachCertification,
} from "@shared/schema";
import { asDate } from "@/lib/dates";

const sectionStyle: React.CSSProperties = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
  padding: 16,
};

const inputPanelStyle: React.CSSProperties = {
  background: C.ink3,
  border: `1px solid ${C.seam}`,
  borderRadius: 8,
};

const ghostBtn: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "8px 14px",
  fontFamily: "var(--font-sans)",
  fontSize: 12,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
};

const accentBtn: React.CSSProperties = {
  background: C.volt,
  color: C.ink,
  border: "none",
  borderRadius: 8,
  padding: "8px 14px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  fontSize: 12,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
};

const SectionHeader = ({ icon, title, desc }: { icon: string; title: string; desc?: string }) => (
  <div style={{ marginBottom: 12 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <Ic n={icon} sz={14} col={C.volt} />
      <Label color={C.t3}>{title}</Label>
    </div>
    {desc && <p style={{ fontSize: 11, color: C.t4, marginTop: 6, lineHeight: 1.4 }}>{desc}</p>}
  </div>
);

const FieldLabel = ({ children }: { children: React.ReactNode }) => (
  <div style={{ marginBottom: 6 }}>
    <Label color={C.t4}>{children}</Label>
  </div>
);

const RowCard = ({ children }: { children: React.ReactNode }) => (
  <div style={{ background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
    {children}
  </div>
);

const FormGrid = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>{children}</div>
);

// ── Helpers ─────────────────────────────────────────────────────────────────

function dollarsToCents(s: string): number {
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}
function centsToDollars(c: number): string {
  return (c / 100).toFixed(c % 100 === 0 ? 0 : 2);
}
function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong";
}
// Convert an ISO string from a Date to the value expected by <input type="datetime-local">.
function isoToLocalInput(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? asDate(iso) : iso;
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── API request body types (concrete, no `any`) ─────────────────────────────

type CreateRateBody = {
  kind: CoachRate["kind"];
  cadence: CoachRate["cadence"];
  title: string;
  description: string | null;
  priceCents: number;
};
type UpdateRateBody = Partial<CreateRateBody & { isActive: boolean }>;

type CreatePromoBody = {
  headline: string;
  description: string | null;
  discountPercent: number | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
};
type UpdatePromoBody = Partial<CreatePromoBody>;

type CreateDiscountCodeBody = {
  code: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  maxRedemptions: number | null;
  expiresAt: string | null;
  isActive: boolean;
};
type UpdateDiscountCodeBody = Partial<CreateDiscountCodeBody>;

type CreateAccoladeBody = {
  title: string;
  year: number | null;
  fileUrl: string | null;
  fileName: string | null;
};
type UpdateAccoladeBody = Partial<CreateAccoladeBody>;

type CreateCertBody = {
  title: string;
  issuer: string | null;
  year: number | null;
  fileUrl: string | null;
  fileName: string | null;
};
type UpdateCertBody = Partial<CreateCertBody>;

type UploadResult = { fileUrl: string; fileName: string };

const RATE_KINDS: Array<{ id: CoachRate["kind"]; label: string; cadence: CoachRate["cadence"] }> = [
  { id: "single", label: "Single Session", cadence: "per_session" },
  { id: "pack", label: "Session Pack", cadence: "per_pack" },
  { id: "monthly", label: "Monthly Plan", cadence: "per_month" },
  { id: "custom", label: "Custom", cadence: "one_time" },
];

const CADENCE_LABEL: Record<string, string> = {
  per_session: "/ session",
  per_pack: "/ pack",
  per_month: "/ month",
  one_time: "one-time",
};

// ─── Rates section ──────────────────────────────────────────────────────────

type RateDraft = {
  editingId: number | null;
  kind: CoachRate["kind"];
  cadence: CoachRate["cadence"];
  title: string;
  priceDollars: string;
  description: string;
};

function RatesSection() {
  const { toast } = useToast();
  const { data: rates = [], isLoading } = useQuery<CoachRate[]>({ queryKey: ["/api/coach/rates"] });
  const [draft, setDraft] = useState<RateDraft | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/coach/rates"] });

  const createMut = useMutation<Response, Error, CreateRateBody>({
    mutationFn: (body) => apiRequest("POST", "/api/coach/rates", body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Rate added" }); },
    onError: (e) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });
  const updateMut = useMutation<Response, Error, { id: number; body: UpdateRateBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/rates/${id}`, body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Rate updated" }); },
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });
  const toggleMut = useMutation<Response, Error, { id: number; body: UpdateRateBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/rates/${id}`, body),
    onSuccess: () => invalidate(),
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });
  const delMut = useMutation<Response, Error, number>({
    mutationFn: (id) => apiRequest("DELETE", `/api/coach/rates/${id}`),
    onSuccess: () => { invalidate(); toast({ title: "Rate removed" }); },
    onError: (e) => toast({ title: "Couldn't remove", description: e.message, variant: "destructive" }),
  });

  const startNew = () =>
    setDraft({ editingId: null, kind: "single", cadence: "per_session", title: "Single Session", priceDollars: "", description: "" });

  const startEdit = (r: CoachRate) =>
    setDraft({
      editingId: r.id,
      kind: r.kind,
      cadence: r.cadence,
      title: r.title,
      priceDollars: centsToDollars(r.priceCents),
      description: r.description ?? "",
    });

  const submitDraft = () => {
    if (!draft) return;
    const t = draft.title.trim();
    const cents = dollarsToCents(draft.priceDollars);
    if (!t) return toast({ title: "Title required", variant: "destructive" });
    if (cents <= 0) return toast({ title: "Price must be greater than $0", variant: "destructive" });
    const meta = RATE_KINDS.find((k) => k.id === draft.kind)!;
    const body: CreateRateBody = {
      kind: draft.kind,
      cadence: meta.cadence,
      title: t,
      description: draft.description.trim() || null,
      priceCents: cents,
    };
    if (draft.editingId != null) {
      updateMut.mutate({ id: draft.editingId, body });
    } else {
      createMut.mutate(body);
    }
  };

  const isPending = createMut.isPending || updateMut.isPending;

  return (
    <div style={sectionStyle}>
      <SectionHeader icon="bolt" title="Pricing & Packages" desc="Add session rates, packs, or monthly plans. These show on your public page." />

      {isLoading ? (
        <Dots color={C.t4} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {rates.length === 0 && !draft && (
            <p style={{ fontSize: 12, color: C.t5, padding: "8px 0" }}>No rates yet. Add one to start accepting bookings.</p>
          )}
          {rates.map((r) =>
            draft && draft.editingId === r.id ? (
              <RateForm key={r.id} draft={draft} setDraft={setDraft} onCancel={() => setDraft(null)} onSubmit={submitDraft} isPending={isPending} />
            ) : (
              <RowCard key={r.id}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 14, color: C.t1, textTransform: "uppercase", letterSpacing: "0.04em" }} data-testid={`text-rate-title-${r.id}`}>
                      {r.title}
                    </p>
                    <p style={{ fontSize: 12, color: C.volt, marginTop: 2 }} data-testid={`text-rate-price-${r.id}`}>
                      ${centsToDollars(r.priceCents)} <span style={{ color: C.t4 }}>{CADENCE_LABEL[r.cadence] || ""}</span>
                    </p>
                    {r.description && <p style={{ fontSize: 11, color: C.t4, marginTop: 4 }}>{r.description}</p>}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => toggleMut.mutate({ id: r.id, body: { isActive: !r.isActive } })}
                      style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11, color: r.isActive ? C.volt : C.t4 }}
                      data-testid={`button-rate-toggle-${r.id}`}
                    >
                      {r.isActive ? "Live" : "Hidden"}
                    </button>
                    <button type="button" onClick={() => startEdit(r)} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-rate-edit-${r.id}`}>
                      Edit
                    </button>
                    <button aria-label="Delete rate" type="button" onClick={() => { if (confirm("Delete this rate?")) delMut.mutate(r.id); }} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-rate-delete-${r.id}`}>
                      <Ic n="close" sz={12} col={C.t4} />
                    </button>
                  </div>
                </div>
              </RowCard>
            )
          )}

          {draft && draft.editingId == null && (
            <RateForm draft={draft} setDraft={setDraft} onCancel={() => setDraft(null)} onSubmit={submitDraft} isPending={isPending} />
          )}

          {!draft && (
            <button type="button" onClick={startNew} style={{ ...ghostBtn, padding: "10px 14px", fontSize: 12 }} data-testid="button-rate-add">
              <Ic n="plus" sz={12} col={C.t3} /> Add a rate
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function RateForm({
  draft, setDraft, onCancel, onSubmit, isPending,
}: {
  draft: RateDraft;
  setDraft: (d: RateDraft) => void;
  onCancel: () => void;
  onSubmit: () => void;
  isPending: boolean;
}) {
  const editing = draft.editingId != null;
  return (
    <RowCard>
      <FormGrid>
        <div>
          <FieldLabel>Type</FieldLabel>
          <select
            value={draft.kind}
            onChange={(e) => {
              const k = e.target.value as CoachRate["kind"];
              const meta = RATE_KINDS.find((x) => x.id === k)!;
              setDraft({ ...draft, kind: k, cadence: meta.cadence, title: editing ? draft.title : meta.label });
            }}
            style={{ ...inputPanelStyle, color: C.t1, padding: "8px 10px", fontSize: 13, width: "100%" }}
            data-testid="select-rate-kind"
          >
            {RATE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
        <div>
          <FieldLabel>Price (USD)</FieldLabel>
          <Input
            type="number" min="0" step="1"
            value={draft.priceDollars}
            onChange={(e) => setDraft({ ...draft, priceDollars: e.target.value })}
            placeholder="80"
            style={inputPanelStyle}
            data-testid="input-rate-price"
          />
        </div>
      </FormGrid>
      <div>
        <FieldLabel>Title</FieldLabel>
        <Input
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder="Single Session"
          style={inputPanelStyle}
          data-testid="input-rate-title"
        />
      </div>
      <div>
        <FieldLabel>Description (optional)</FieldLabel>
        <Input
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          placeholder="60 min · video review · custom plan"
          style={inputPanelStyle}
          data-testid="input-rate-desc"
        />
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={onCancel} style={ghostBtn} data-testid="button-rate-cancel">Cancel</button>
        <button type="button" onClick={onSubmit} disabled={isPending} style={{ ...accentBtn, opacity: isPending ? 0.7 : 1 }} data-testid="button-rate-save">
          {isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={12} col={C.ink} />}
          {editing ? "Save Changes" : "Save Rate"}
        </button>
      </div>
    </RowCard>
  );
}

// ─── Promo banner section ───────────────────────────────────────────────────

type PromoDraft = {
  editingId: number | null;
  headline: string;
  description: string;
  discountPercent: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
};

function PromoSection() {
  const { toast } = useToast();
  const { data: promos = [], isLoading } = useQuery<CoachPromo[]>({ queryKey: ["/api/coach/promos"] });
  const [draft, setDraft] = useState<PromoDraft | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/coach/promos"] });
  const createMut = useMutation<Response, Error, CreatePromoBody>({
    mutationFn: (body) => apiRequest("POST", "/api/coach/promos", body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Promo saved" }); },
    onError: (e) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });
  const updateMut = useMutation<Response, Error, { id: number; body: UpdatePromoBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/promos/${id}`, body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Promo updated" }); },
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });
  const toggleMut = useMutation<Response, Error, { id: number; body: UpdatePromoBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/promos/${id}`, body),
    onSuccess: () => invalidate(),
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });
  const delMut = useMutation<Response, Error, number>({
    mutationFn: (id) => apiRequest("DELETE", `/api/coach/promos/${id}`),
    onSuccess: () => { invalidate(); toast({ title: "Promo removed" }); },
    onError: (e) => toast({ title: "Couldn't remove", description: e.message, variant: "destructive" }),
  });

  const startNew = () =>
    setDraft({ editingId: null, headline: "", description: "", discountPercent: "", startsAt: "", endsAt: "", isActive: true });

  const startEdit = (p: CoachPromo) =>
    setDraft({
      editingId: p.id,
      headline: p.headline,
      description: p.description ?? "",
      discountPercent: p.discountPercent != null ? String(p.discountPercent) : "",
      startsAt: isoToLocalInput(p.startsAt),
      endsAt: isoToLocalInput(p.endsAt),
      isActive: p.isActive,
    });

  const submitDraft = () => {
    if (!draft) return;
    const h = draft.headline.trim();
    if (!h) return toast({ title: "Headline required", variant: "destructive" });
    const pctStr = draft.discountPercent.trim();
    const pct = pctStr ? Number(pctStr) : null;
    if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) {
      return toast({ title: "Discount % must be 0–100", variant: "destructive" });
    }
    const startsAt = draft.startsAt ? new Date(draft.startsAt) : null;
    const endsAt = draft.endsAt ? new Date(draft.endsAt) : null;
    if (startsAt && isNaN(startsAt.getTime())) return toast({ title: "Invalid start date", variant: "destructive" });
    if (endsAt && isNaN(endsAt.getTime())) return toast({ title: "Invalid end date", variant: "destructive" });
    if (startsAt && endsAt && endsAt <= startsAt) return toast({ title: "End must be after start", variant: "destructive" });
    const body: CreatePromoBody = {
      headline: h,
      description: draft.description.trim() || null,
      discountPercent: pct,
      startsAt: startsAt ? startsAt.toISOString() : null,
      endsAt: endsAt ? endsAt.toISOString() : null,
      isActive: draft.isActive,
    };
    if (draft.editingId != null) {
      updateMut.mutate({ id: draft.editingId, body });
    } else {
      createMut.mutate(body);
    }
  };

  const isPending = createMut.isPending || updateMut.isPending;

  return (
    <div style={sectionStyle}>
      <SectionHeader icon="fire" title="Promo Banner" desc="Show a single highlighted banner at the top of your public page (e.g. ‘Spring Special — 20% off first month’)." />

      {isLoading ? (
        <Dots color={C.t4} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {promos.length === 0 && !draft && (
            <p style={{ fontSize: 12, color: C.t5, padding: "8px 0" }}>No promos yet.</p>
          )}
          {promos.map((p) =>
            draft && draft.editingId === p.id ? (
              <PromoForm key={p.id} draft={draft} setDraft={setDraft} onCancel={() => setDraft(null)} onSubmit={submitDraft} isPending={isPending} />
            ) : (
              <RowCard key={p.id}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 13, color: C.t1, textTransform: "uppercase", letterSpacing: "0.04em" }} data-testid={`text-promo-headline-${p.id}`}>
                      {p.headline}
                    </p>
                    {p.description && <p style={{ fontSize: 12, color: C.t3, marginTop: 4 }}>{p.description}</p>}
                    {p.discountPercent != null && (
                      <p style={{ fontSize: 11, color: C.volt, marginTop: 4, fontWeight: 600 }}>{p.discountPercent}% off</p>
                    )}
                    {(p.startsAt || p.endsAt) && (
                      <p style={{ fontSize: 11, color: C.t4, marginTop: 4 }} data-testid={`text-promo-window-${p.id}`}>
                        {p.startsAt ? `From ${new Date(p.startsAt).toLocaleString()}` : "From now"}
                        {" "}·{" "}
                        {p.endsAt ? `Until ${new Date(p.endsAt).toLocaleString()}` : "No end"}
                      </p>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button type="button" onClick={() => toggleMut.mutate({ id: p.id, body: { isActive: !p.isActive } })} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11, color: p.isActive ? C.volt : C.t4 }} data-testid={`button-promo-toggle-${p.id}`}>
                      {p.isActive ? "Live" : "Hidden"}
                    </button>
                    <button type="button" onClick={() => startEdit(p)} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-promo-edit-${p.id}`}>
                      Edit
                    </button>
                    <button aria-label="Delete promotion" type="button" onClick={() => { if (confirm("Delete this promo?")) delMut.mutate(p.id); }} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-promo-delete-${p.id}`}>
                      <Ic n="close" sz={12} col={C.t4} />
                    </button>
                  </div>
                </div>
              </RowCard>
            )
          )}

          {draft && draft.editingId == null && (
            <PromoForm draft={draft} setDraft={setDraft} onCancel={() => setDraft(null)} onSubmit={submitDraft} isPending={isPending} />
          )}

          {!draft && (
            <button type="button" onClick={startNew} style={{ ...ghostBtn, padding: "10px 14px", fontSize: 12 }} data-testid="button-promo-add">
              <Ic n="plus" sz={12} col={C.t3} /> Add a promo banner
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function PromoForm({
  draft, setDraft, onCancel, onSubmit, isPending,
}: {
  draft: PromoDraft;
  setDraft: (d: PromoDraft) => void;
  onCancel: () => void;
  onSubmit: () => void;
  isPending: boolean;
}) {
  const editing = draft.editingId != null;
  return (
    <RowCard>
      <div>
        <FieldLabel>Headline</FieldLabel>
        <Input
          value={draft.headline}
          onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
          placeholder="Spring Special — 20% off your first month"
          style={inputPanelStyle}
          data-testid="input-promo-headline"
        />
      </div>
      <div>
        <FieldLabel>Description (optional)</FieldLabel>
        <Textarea
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          rows={2}
          placeholder="Limited time offer for new athletes."
          style={{ ...inputPanelStyle, color: C.t1 }}
          data-testid="input-promo-desc"
        />
      </div>
      <FormGrid>
        <div>
          <FieldLabel>Discount % (optional)</FieldLabel>
          <Input
            type="number" min="0" max="100"
            value={draft.discountPercent}
            onChange={(e) => setDraft({ ...draft, discountPercent: e.target.value })}
            placeholder="20"
            style={inputPanelStyle}
            data-testid="input-promo-percent"
          />
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 6 }}>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, isActive: !draft.isActive })}
            style={{ ...ghostBtn, color: draft.isActive ? C.volt : C.t4, padding: "8px 12px", fontSize: 12 }}
            data-testid="button-promo-active-toggle"
          >
            {draft.isActive ? "Active on save" : "Hidden on save"}
          </button>
        </div>
      </FormGrid>
      <FormGrid>
        <div>
          <FieldLabel>Starts (optional)</FieldLabel>
          <Input
            type="datetime-local"
            value={draft.startsAt}
            onChange={(e) => setDraft({ ...draft, startsAt: e.target.value })}
            style={inputPanelStyle}
            data-testid="input-promo-starts"
          />
        </div>
        <div>
          <FieldLabel>Ends (optional)</FieldLabel>
          <Input
            type="datetime-local"
            value={draft.endsAt}
            onChange={(e) => setDraft({ ...draft, endsAt: e.target.value })}
            style={inputPanelStyle}
            data-testid="input-promo-ends"
          />
        </div>
      </FormGrid>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={onCancel} style={ghostBtn}>Cancel</button>
        <button type="button" onClick={onSubmit} disabled={isPending} style={{ ...accentBtn, opacity: isPending ? 0.7 : 1 }} data-testid="button-promo-save">
          {isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={12} col={C.ink} />}
          {editing ? "Save Changes" : "Save Promo"}
        </button>
      </div>
    </RowCard>
  );
}

// ─── Discount codes section ─────────────────────────────────────────────────

type DiscountCodeDraft = {
  editingId: number | null;
  code: string;
  discountType: "percent" | "fixed";
  valueStr: string;
  maxRedemptionsStr: string;
  expiresAt: string;
};

function DiscountCodesSection() {
  const { toast } = useToast();
  const { data: codes = [], isLoading } = useQuery<CoachDiscountCode[]>({ queryKey: ["/api/coach/discount-codes"] });
  const [draft, setDraft] = useState<DiscountCodeDraft | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/coach/discount-codes"] });
  const createMut = useMutation<Response, Error, CreateDiscountCodeBody>({
    mutationFn: (body) => apiRequest("POST", "/api/coach/discount-codes", body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Code created" }); },
    onError: (e) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });
  const updateMut = useMutation<Response, Error, { id: number; body: UpdateDiscountCodeBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/discount-codes/${id}`, body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Code updated" }); },
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });
  const toggleMut = useMutation<Response, Error, { id: number; body: UpdateDiscountCodeBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/discount-codes/${id}`, body),
    onSuccess: () => invalidate(),
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });
  const delMut = useMutation<Response, Error, number>({
    mutationFn: (id) => apiRequest("DELETE", `/api/coach/discount-codes/${id}`),
    onSuccess: () => { invalidate(); toast({ title: "Code removed" }); },
    onError: (e) => toast({ title: "Couldn't remove", description: e.message, variant: "destructive" }),
  });

  const startNew = () =>
    setDraft({ editingId: null, code: "", discountType: "percent", valueStr: "", maxRedemptionsStr: "", expiresAt: "" });

  const startEdit = (c: CoachDiscountCode) =>
    setDraft({
      editingId: c.id,
      code: c.code,
      discountType: c.discountType === "fixed" ? "fixed" : "percent",
      valueStr: c.discountType === "fixed" ? centsToDollars(c.discountValue) : String(c.discountValue),
      maxRedemptionsStr: c.maxRedemptions != null ? String(c.maxRedemptions) : "",
      expiresAt: isoToLocalInput(c.expiresAt),
    });

  const submitDraft = () => {
    if (!draft) return;
    const code = draft.code.trim().toUpperCase();
    if (code.length < 2) return toast({ title: "Code must be at least 2 characters", variant: "destructive" });
    if (!/^[A-Z0-9_-]+$/.test(code)) return toast({ title: "Use letters, numbers, dashes or underscores only", variant: "destructive" });
    const v = Number(draft.valueStr);
    if (!Number.isFinite(v) || v < 1) return toast({ title: "Value must be at least 1", variant: "destructive" });
    if (draft.discountType === "percent" && v > 100) return toast({ title: "Percent must be ≤ 100", variant: "destructive" });
    const value = draft.discountType === "fixed" ? Math.round(v * 100) : Math.round(v);
    const max = draft.maxRedemptionsStr.trim() ? Number(draft.maxRedemptionsStr) : null;
    if (max !== null && (!Number.isFinite(max) || max < 1)) return toast({ title: "Max uses must be ≥ 1 or empty", variant: "destructive" });
    const expiresAt = draft.expiresAt ? new Date(draft.expiresAt) : null;
    if (expiresAt && isNaN(expiresAt.getTime())) return toast({ title: "Invalid expiry date", variant: "destructive" });
    if (expiresAt && draft.editingId == null && expiresAt <= new Date()) return toast({ title: "Expiry must be in the future", variant: "destructive" });
    const body: CreateDiscountCodeBody = {
      code,
      discountType: draft.discountType,
      discountValue: value,
      maxRedemptions: max,
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      isActive: true,
    };
    if (draft.editingId != null) {
      const { isActive: _ignored, ...rest } = body;
      updateMut.mutate({ id: draft.editingId, body: rest });
    } else {
      createMut.mutate(body);
    }
  };

  const isPending = createMut.isPending || updateMut.isPending;

  return (
    <div style={sectionStyle}>
      <SectionHeader icon="scale" title="Discount Codes" desc="Athletes can enter these at checkout to receive a discount on session bookings." />

      {isLoading ? (
        <Dots color={C.t4} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {codes.length === 0 && !draft && (
            <p style={{ fontSize: 12, color: C.t5, padding: "8px 0" }}>No discount codes yet.</p>
          )}
          {codes.map((c) =>
            draft && draft.editingId === c.id ? (
              <DiscountCodeForm key={c.id} draft={draft} setDraft={setDraft} onCancel={() => setDraft(null)} onSubmit={submitDraft} isPending={isPending} />
            ) : (
              <RowCard key={c.id}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 14, color: C.t1, letterSpacing: "0.06em", textTransform: "uppercase" }} data-testid={`text-code-${c.id}`}>
                      {c.code}
                    </p>
                    <p style={{ fontSize: 11, color: C.t4, marginTop: 2 }}>
                      {c.discountType === "percent" ? `${c.discountValue}% off` : `$${centsToDollars(c.discountValue)} off`}
                      {c.maxRedemptions != null && ` · ${c.redemptionCount}/${c.maxRedemptions} used`}
                      {c.maxRedemptions == null && ` · ${c.redemptionCount} used`}
                    </p>
                    {c.expiresAt && (
                      <p style={{ fontSize: 11, color: C.t4, marginTop: 2 }} data-testid={`text-code-expires-${c.id}`}>
                        {new Date(c.expiresAt) <= new Date()
                          ? `Expired ${new Date(c.expiresAt).toLocaleString()}`
                          : `Expires ${new Date(c.expiresAt).toLocaleString()}`}
                      </p>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button type="button" onClick={() => toggleMut.mutate({ id: c.id, body: { isActive: !c.isActive } })} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11, color: c.isActive ? C.volt : C.t4 }} data-testid={`button-code-toggle-${c.id}`}>
                      {c.isActive ? "Live" : "Off"}
                    </button>
                    <button type="button" onClick={() => startEdit(c)} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-code-edit-${c.id}`}>
                      Edit
                    </button>
                    <button aria-label="Delete discount code" type="button" onClick={() => { if (confirm(`Delete code ${c.code}?`)) delMut.mutate(c.id); }} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-code-delete-${c.id}`}>
                      <Ic n="close" sz={12} col={C.t4} />
                    </button>
                  </div>
                </div>
              </RowCard>
            )
          )}

          {draft && draft.editingId == null && (
            <DiscountCodeForm draft={draft} setDraft={setDraft} onCancel={() => setDraft(null)} onSubmit={submitDraft} isPending={isPending} />
          )}

          {!draft && (
            <button type="button" onClick={startNew} style={{ ...ghostBtn, padding: "10px 14px", fontSize: 12 }} data-testid="button-code-add">
              <Ic n="plus" sz={12} col={C.t3} /> Add a discount code
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function DiscountCodeForm({
  draft, setDraft, onCancel, onSubmit, isPending,
}: {
  draft: DiscountCodeDraft;
  setDraft: (d: DiscountCodeDraft) => void;
  onCancel: () => void;
  onSubmit: () => void;
  isPending: boolean;
}) {
  const editing = draft.editingId != null;
  return (
    <RowCard>
      <FormGrid>
        <div>
          <FieldLabel>Code</FieldLabel>
          <Input
            value={draft.code}
            onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
            placeholder="WELCOME20"
            style={inputPanelStyle}
            data-testid="input-code"
          />
        </div>
        <div>
          <FieldLabel>Type</FieldLabel>
          <select
            value={draft.discountType}
            onChange={(e) => setDraft({ ...draft, discountType: e.target.value as "percent" | "fixed" })}
            style={{ ...inputPanelStyle, color: C.t1, padding: "8px 10px", fontSize: 13, width: "100%" }}
            data-testid="select-code-type"
          >
            <option value="percent">Percent off</option>
            <option value="fixed">Fixed $ off</option>
          </select>
        </div>
        <div>
          <FieldLabel>{draft.discountType === "percent" ? "Percent" : "Amount (USD)"}</FieldLabel>
          <Input
            type="number" min="1" step={draft.discountType === "percent" ? "1" : "0.01"}
            value={draft.valueStr}
            onChange={(e) => setDraft({ ...draft, valueStr: e.target.value })}
            placeholder={draft.discountType === "percent" ? "20" : "10"}
            style={inputPanelStyle}
            data-testid="input-code-value"
          />
        </div>
        <div>
          <FieldLabel>Max uses (blank = unlimited)</FieldLabel>
          <Input
            type="number" min="1"
            value={draft.maxRedemptionsStr}
            onChange={(e) => setDraft({ ...draft, maxRedemptionsStr: e.target.value })}
            placeholder=""
            style={inputPanelStyle}
            data-testid="input-code-max"
          />
        </div>
        <div>
          <FieldLabel>Expires (optional)</FieldLabel>
          <Input
            type="datetime-local"
            value={draft.expiresAt}
            onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })}
            style={inputPanelStyle}
            data-testid="input-code-expires"
          />
        </div>
      </FormGrid>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={onCancel} style={ghostBtn}>Cancel</button>
        <button type="button" onClick={onSubmit} disabled={isPending} style={{ ...accentBtn, opacity: isPending ? 0.7 : 1 }} data-testid="button-code-save">
          {isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={12} col={C.ink} />}
          {editing ? "Save Changes" : "Create Code"}
        </button>
      </div>
    </RowCard>
  );
}

// ─── Shared file-upload helper for accolades & credentials ──────────────────

function useFileUpload() {
  const { toast } = useToast();
  return async (file: File): Promise<UploadResult | null> => {
    if (file.size > 3 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max size is 3 MB.", variant: "destructive" });
      return null;
    }
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("/api/coach/uploads/credential", { method: "POST", body: fd, credentials: "include" });
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || "Upload failed");
      }
      return (await res.json()) as UploadResult;
    } catch (e: unknown) {
      toast({ title: "Upload failed", description: errMsg(e), variant: "destructive" });
      return null;
    }
  };
}

// ─── Accolades section ──────────────────────────────────────────────────────

type AccoladeDraft = {
  editingId: number | null;
  title: string;
  year: string;
  fileUrl: string | null;
  fileName: string | null;
};

function AccoladesSection() {
  const { toast } = useToast();
  const upload = useFileUpload();
  const draftFileRef = useRef<HTMLInputElement>(null);
  const rowFileRef = useRef<HTMLInputElement>(null);
  const [rowUploadingId, setRowUploadingId] = useState<number | null>(null);
  const { data: accolades = [], isLoading } = useQuery<CoachAccolade[]>({ queryKey: ["/api/coach/accolades"] });
  const [draft, setDraft] = useState<AccoladeDraft | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/coach/accolades"] });
  const createMut = useMutation<Response, Error, CreateAccoladeBody>({
    mutationFn: (body) => apiRequest("POST", "/api/coach/accolades", body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Accolade added" }); },
    onError: (e) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });
  const updateMut = useMutation<Response, Error, { id: number; body: UpdateAccoladeBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/accolades/${id}`, body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Accolade updated" }); },
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });
  const rowFileMut = useMutation<Response, Error, { id: number; body: UpdateAccoladeBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/accolades/${id}`, body),
    onSuccess: () => { invalidate(); toast({ title: "File updated" }); },
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
    onSettled: () => setRowUploadingId(null),
  });
  const delMut = useMutation<Response, Error, number>({
    mutationFn: (id) => apiRequest("DELETE", `/api/coach/accolades/${id}`),
    onSuccess: () => { invalidate(); toast({ title: "Accolade removed" }); },
    onError: (e) => toast({ title: "Couldn't remove", description: e.message, variant: "destructive" }),
  });

  const handleDraftFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f || !draft) return;
    const r = await upload(f);
    if (r) setDraft({ ...draft, fileUrl: r.fileUrl, fileName: r.fileName });
  };

  const handleRowFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = "";
    const id = rowUploadingId;
    if (!f || id == null) return;
    const r = await upload(f);
    if (r) {
      rowFileMut.mutate({ id, body: { fileUrl: r.fileUrl, fileName: r.fileName } });
    } else {
      setRowUploadingId(null);
    }
  };

  const startRowUpload = (id: number) => {
    setRowUploadingId(id);
    // defer to next tick so the ref is bound before click
    setTimeout(() => rowFileRef.current?.click(), 0);
  };

  const startNew = () =>
    setDraft({ editingId: null, title: "", year: "", fileUrl: null, fileName: null });

  const startEdit = (a: CoachAccolade) =>
    setDraft({
      editingId: a.id,
      title: a.title,
      year: a.year != null ? String(a.year) : "",
      fileUrl: a.fileUrl,
      fileName: a.fileName,
    });

  const submitDraft = () => {
    if (!draft) return;
    const t = draft.title.trim();
    if (!t) return toast({ title: "Title required", variant: "destructive" });
    const yr = draft.year.trim() ? Number(draft.year) : null;
    if (yr !== null && (!Number.isFinite(yr) || yr < 1900 || yr > 2100)) {
      return toast({ title: "Year must be between 1900 and 2100", variant: "destructive" });
    }
    const body: CreateAccoladeBody = {
      title: t,
      year: yr,
      fileUrl: draft.fileUrl,
      fileName: draft.fileName,
    };
    if (draft.editingId != null) {
      updateMut.mutate({ id: draft.editingId, body });
    } else {
      createMut.mutate(body);
    }
  };

  const isPending = createMut.isPending || updateMut.isPending;

  return (
    <div style={sectionStyle}>
      <SectionHeader icon="trophy" title="Accolades" desc="Achievements, awards, athlete results. Add a photo or PDF as proof." />
      <input ref={rowFileRef} type="file" accept="image/*,application/pdf" onChange={handleRowFile} style={{ display: "none" }} />

      {isLoading ? (
        <Dots color={C.t4} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {accolades.length === 0 && !draft && (
            <p style={{ fontSize: 12, color: C.t5, padding: "8px 0" }}>No accolades yet.</p>
          )}
          {accolades.map((a) =>
            draft && draft.editingId === a.id ? (
              <AccoladeForm
                key={a.id}
                draft={draft}
                setDraft={setDraft}
                onCancel={() => setDraft(null)}
                onSubmit={submitDraft}
                isPending={isPending}
                fileInputRef={draftFileRef}
                onPickFile={handleDraftFile}
              />
            ) : (
              <RowCard key={a.id}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {a.fileUrl ? (
                    <a href={a.fileUrl} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0 }} data-testid={`link-accolade-file-${a.id}`}>
                      {a.fileUrl.startsWith("data:image") ? (
                        <img src={a.fileUrl} alt={a.fileName || ""} style={{ width: 40, height: 40, borderRadius: 6, objectFit: "cover", border: `1px solid ${C.seam}` }} />
                      ) : (
                        <div style={{ width: 40, height: 40, borderRadius: 6, background: C.ink4, display: "flex", alignItems: "center", justifyContent: "center", border: `1px solid ${C.seam}` }}>
                          <Ic n="ruler" sz={16} col={C.t3} />
                        </div>
                      )}
                    </a>
                  ) : (
                    <div style={{ width: 40, height: 40, borderRadius: 6, background: C.ink4, display: "flex", alignItems: "center", justifyContent: "center", border: `1px dashed ${C.seam}`, flexShrink: 0 }}>
                      <Ic n="trophy" sz={16} col={C.t5} />
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: C.t1 }} data-testid={`text-accolade-title-${a.id}`}>{a.title}</p>
                    {a.year && <p style={{ fontSize: 11, color: C.t4, marginTop: 2 }}>{a.year}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => startRowUpload(a.id)}
                    disabled={rowUploadingId === a.id || rowFileMut.isPending}
                    style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11, opacity: rowUploadingId === a.id ? 0.6 : 1 }}
                    data-testid={`button-accolade-upload-${a.id}`}
                  >
                    {rowUploadingId === a.id ? <Dots color={C.t3} /> : <Ic n="plus" sz={12} col={C.t3} />}
                    {a.fileUrl ? "Replace" : "Upload"}
                  </button>
                  <button type="button" onClick={() => startEdit(a)} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-accolade-edit-${a.id}`}>
                    Edit
                  </button>
                  <button aria-label="Delete accolade" type="button" onClick={() => { if (confirm("Delete this accolade?")) delMut.mutate(a.id); }} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-accolade-delete-${a.id}`}>
                    <Ic n="close" sz={12} col={C.t4} />
                  </button>
                </div>
              </RowCard>
            )
          )}

          {draft && draft.editingId == null && (
            <AccoladeForm
              draft={draft}
              setDraft={setDraft}
              onCancel={() => setDraft(null)}
              onSubmit={submitDraft}
              isPending={isPending}
              fileInputRef={draftFileRef}
              onPickFile={handleDraftFile}
            />
          )}

          {!draft && (
            <button type="button" onClick={startNew} style={{ ...ghostBtn, padding: "10px 14px", fontSize: 12 }} data-testid="button-accolade-add">
              <Ic n="plus" sz={12} col={C.t3} /> Add an accolade
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function AccoladeForm({
  draft, setDraft, onCancel, onSubmit, isPending, fileInputRef, onPickFile,
}: {
  draft: AccoladeDraft;
  setDraft: (d: AccoladeDraft) => void;
  onCancel: () => void;
  onSubmit: () => void;
  isPending: boolean;
  fileInputRef: React.RefObject<HTMLInputElement>;
  onPickFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const editing = draft.editingId != null;
  return (
    <RowCard>
      <div>
        <FieldLabel>Title</FieldLabel>
        <Input
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder="2024 Powerlifting Nationals — 1st Place"
          style={inputPanelStyle}
          data-testid="input-accolade-title"
        />
      </div>
      <FormGrid>
        <div>
          <FieldLabel>Year (optional)</FieldLabel>
          <Input
            type="number" min="1900" max="2100"
            value={draft.year}
            onChange={(e) => setDraft({ ...draft, year: e.target.value })}
            placeholder="2024"
            style={inputPanelStyle}
            data-testid="input-accolade-year"
          />
        </div>
        <div style={{ display: "flex", alignItems: "flex-end" }}>
          <input ref={fileInputRef} type="file" accept="image/*,application/pdf" onChange={onPickFile} style={{ display: "none" }} />
          <button type="button" onClick={() => fileInputRef.current?.click()} style={{ ...ghostBtn, padding: "8px 12px", width: "100%", fontSize: 12 }} data-testid="button-accolade-upload">
            <Ic n="plus" sz={12} col={C.t3} />
            {draft.fileName ? "Replace file" : "Attach photo / PDF"}
          </button>
        </div>
      </FormGrid>
      {draft.fileName && (
        <p style={{ fontSize: 11, color: C.t4 }} data-testid="text-accolade-file">
          Attached: <span style={{ color: C.t2 }}>{draft.fileName}</span>
        </p>
      )}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={onCancel} style={ghostBtn}>Cancel</button>
        <button type="button" onClick={onSubmit} disabled={isPending} style={{ ...accentBtn, opacity: isPending ? 0.7 : 1 }} data-testid="button-accolade-save">
          {isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={12} col={C.ink} />}
          {editing ? "Save Changes" : "Save Accolade"}
        </button>
      </div>
    </RowCard>
  );
}

// ─── Certifications section ─────────────────────────────────────────────────

type CertDraft = {
  editingId: number | null;
  title: string;
  issuer: string;
  year: string;
  fileUrl: string | null;
  fileName: string | null;
};

function CertificationsSection() {
  const { toast } = useToast();
  const upload = useFileUpload();
  const draftFileRef = useRef<HTMLInputElement>(null);
  const rowFileRef = useRef<HTMLInputElement>(null);
  const [rowUploadingId, setRowUploadingId] = useState<number | null>(null);
  const { data: certs = [], isLoading } = useQuery<CoachCertification[]>({ queryKey: ["/api/coach/credentials"] });
  const [draft, setDraft] = useState<CertDraft | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/coach/credentials"] });
  const createMut = useMutation<Response, Error, CreateCertBody>({
    mutationFn: (body) => apiRequest("POST", "/api/coach/credentials", body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Credential added" }); },
    onError: (e) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });
  const updateMut = useMutation<Response, Error, { id: number; body: UpdateCertBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/credentials/${id}`, body),
    onSuccess: () => { invalidate(); setDraft(null); toast({ title: "Credential updated" }); },
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
  });
  const rowFileMut = useMutation<Response, Error, { id: number; body: UpdateCertBody }>({
    mutationFn: ({ id, body }) => apiRequest("PATCH", `/api/coach/credentials/${id}`, body),
    onSuccess: () => { invalidate(); toast({ title: "File updated" }); },
    onError: (e) => toast({ title: "Couldn't update", description: e.message, variant: "destructive" }),
    onSettled: () => setRowUploadingId(null),
  });
  const delMut = useMutation<Response, Error, number>({
    mutationFn: (id) => apiRequest("DELETE", `/api/coach/credentials/${id}`),
    onSuccess: () => { invalidate(); toast({ title: "Credential removed" }); },
    onError: (e) => toast({ title: "Couldn't remove", description: e.message, variant: "destructive" }),
  });

  const handleDraftFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f || !draft) return;
    const r = await upload(f);
    if (r) setDraft({ ...draft, fileUrl: r.fileUrl, fileName: r.fileName });
  };

  const handleRowFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = "";
    const id = rowUploadingId;
    if (!f || id == null) return;
    const r = await upload(f);
    if (r) {
      rowFileMut.mutate({ id, body: { fileUrl: r.fileUrl, fileName: r.fileName } });
    } else {
      setRowUploadingId(null);
    }
  };

  const startRowUpload = (id: number) => {
    setRowUploadingId(id);
    setTimeout(() => rowFileRef.current?.click(), 0);
  };

  const startNew = () =>
    setDraft({ editingId: null, title: "", issuer: "", year: "", fileUrl: null, fileName: null });

  const startEdit = (c: CoachCertification) =>
    setDraft({
      editingId: c.id,
      title: c.title,
      issuer: c.issuer ?? "",
      year: c.year != null ? String(c.year) : "",
      fileUrl: c.fileUrl,
      fileName: c.fileName,
    });

  const submitDraft = () => {
    if (!draft) return;
    const t = draft.title.trim();
    if (!t) return toast({ title: "Credential title required", variant: "destructive" });
    const yr = draft.year.trim() ? Number(draft.year) : null;
    if (yr !== null && (!Number.isFinite(yr) || yr < 1900 || yr > 2100)) {
      return toast({ title: "Year must be between 1900 and 2100", variant: "destructive" });
    }
    const body: CreateCertBody = {
      title: t,
      issuer: draft.issuer.trim() || null,
      year: yr,
      fileUrl: draft.fileUrl,
      fileName: draft.fileName,
    };
    if (draft.editingId != null) {
      updateMut.mutate({ id: draft.editingId, body });
    } else {
      createMut.mutate(body);
    }
  };

  const isPending = createMut.isPending || updateMut.isPending;

  return (
    <div style={sectionStyle}>
      <SectionHeader icon="check" title="Certifications" desc="NASM, ACE, CSCS, degrees… upload a copy of each cert as proof for athletes." />
      <input ref={rowFileRef} type="file" accept="image/*,application/pdf" onChange={handleRowFile} style={{ display: "none" }} />

      {isLoading ? (
        <Dots color={C.t4} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {certs.length === 0 && !draft && (
            <p style={{ fontSize: 12, color: C.t5, padding: "8px 0" }}>No certifications yet.</p>
          )}
          {certs.map((c) =>
            draft && draft.editingId === c.id ? (
              <CertForm
                key={c.id}
                draft={draft}
                setDraft={setDraft}
                onCancel={() => setDraft(null)}
                onSubmit={submitDraft}
                isPending={isPending}
                fileInputRef={draftFileRef}
                onPickFile={handleDraftFile}
              />
            ) : (
              <RowCard key={c.id}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {c.fileUrl ? (
                    <a href={c.fileUrl} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0 }} data-testid={`link-cert-file-${c.id}`}>
                      {c.fileUrl.startsWith("data:image") ? (
                        <img src={c.fileUrl} alt={c.fileName || ""} style={{ width: 40, height: 40, borderRadius: 6, objectFit: "cover", border: `1px solid ${C.seam}` }} />
                      ) : (
                        <div style={{ width: 40, height: 40, borderRadius: 6, background: C.ink4, display: "flex", alignItems: "center", justifyContent: "center", border: `1px solid ${C.seam}` }}>
                          <Ic n="check" sz={16} col={C.volt} />
                        </div>
                      )}
                    </a>
                  ) : (
                    <div style={{ width: 40, height: 40, borderRadius: 6, background: C.ink4, display: "flex", alignItems: "center", justifyContent: "center", border: `1px dashed ${C.seam}`, flexShrink: 0 }}>
                      <Ic n="check" sz={16} col={C.t5} />
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: C.t1 }} data-testid={`text-cert-title-${c.id}`}>{c.title}</p>
                    <p style={{ fontSize: 11, color: C.t4, marginTop: 2 }}>
                      {c.issuer && <>{c.issuer}</>}
                      {c.issuer && c.year && " · "}
                      {c.year && <>{c.year}</>}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startRowUpload(c.id)}
                    disabled={rowUploadingId === c.id || rowFileMut.isPending}
                    style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11, opacity: rowUploadingId === c.id ? 0.6 : 1 }}
                    data-testid={`button-cert-upload-${c.id}`}
                  >
                    {rowUploadingId === c.id ? <Dots color={C.t3} /> : <Ic n="plus" sz={12} col={C.t3} />}
                    {c.fileUrl ? "Replace" : "Upload"}
                  </button>
                  <button type="button" onClick={() => startEdit(c)} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-cert-edit-${c.id}`}>
                    Edit
                  </button>
                  <button aria-label="Delete certification" type="button" onClick={() => { if (confirm("Delete this credential?")) delMut.mutate(c.id); }} style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }} data-testid={`button-cert-delete-${c.id}`}>
                    <Ic n="close" sz={12} col={C.t4} />
                  </button>
                </div>
              </RowCard>
            )
          )}

          {draft && draft.editingId == null && (
            <CertForm
              draft={draft}
              setDraft={setDraft}
              onCancel={() => setDraft(null)}
              onSubmit={submitDraft}
              isPending={isPending}
              fileInputRef={draftFileRef}
              onPickFile={handleDraftFile}
            />
          )}

          {!draft && (
            <button type="button" onClick={startNew} style={{ ...ghostBtn, padding: "10px 14px", fontSize: 12 }} data-testid="button-cert-add">
              <Ic n="plus" sz={12} col={C.t3} /> Add a credential
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CertForm({
  draft, setDraft, onCancel, onSubmit, isPending, fileInputRef, onPickFile,
}: {
  draft: CertDraft;
  setDraft: (d: CertDraft) => void;
  onCancel: () => void;
  onSubmit: () => void;
  isPending: boolean;
  fileInputRef: React.RefObject<HTMLInputElement>;
  onPickFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const editing = draft.editingId != null;
  return (
    <RowCard>
      <div>
        <FieldLabel>Title</FieldLabel>
        <Input
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder="NASM CPT"
          style={inputPanelStyle}
          data-testid="input-cert-title"
        />
      </div>
      <FormGrid>
        <div>
          <FieldLabel>Issuer (optional)</FieldLabel>
          <Input
            value={draft.issuer}
            onChange={(e) => setDraft({ ...draft, issuer: e.target.value })}
            placeholder="National Academy of Sports Medicine"
            style={inputPanelStyle}
            data-testid="input-cert-issuer"
          />
        </div>
        <div>
          <FieldLabel>Year (optional)</FieldLabel>
          <Input
            type="number" min="1900" max="2100"
            value={draft.year}
            onChange={(e) => setDraft({ ...draft, year: e.target.value })}
            placeholder="2022"
            style={inputPanelStyle}
            data-testid="input-cert-year"
          />
        </div>
      </FormGrid>
      <div>
        <input ref={fileInputRef} type="file" accept="image/*,application/pdf" onChange={onPickFile} style={{ display: "none" }} />
        <button type="button" onClick={() => fileInputRef.current?.click()} style={{ ...ghostBtn, padding: "8px 12px", width: "100%", fontSize: 12 }} data-testid="button-cert-upload">
          <Ic n="plus" sz={12} col={C.t3} />
          {draft.fileName ? "Replace file" : "Attach proof (image / PDF)"}
        </button>
      </div>
      {draft.fileName && (
        <p style={{ fontSize: 11, color: C.t4 }} data-testid="text-cert-file">
          Attached: <span style={{ color: C.t2 }}>{draft.fileName}</span>
        </p>
      )}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={onCancel} style={ghostBtn}>Cancel</button>
        <button type="button" onClick={onSubmit} disabled={isPending} style={{ ...accentBtn, opacity: isPending ? 0.7 : 1 }} data-testid="button-cert-save">
          {isPending ? <Dots color={C.ink} /> : <Ic n="check" sz={12} col={C.ink} />}
          {editing ? "Save Changes" : "Save Credential"}
        </button>
      </div>
    </RowCard>
  );
}

// ─── Public component ───────────────────────────────────────────────────────

export function CoachPricingCredentials() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <RatesSection />
      <PromoSection />
      <DiscountCodesSection />
      <AccoladesSection />
      <CertificationsSection />
    </div>
  );
}
