/**
 * client/src/pages/coach-migration.tsx
 *
 * Page: Coach Migration. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useRef, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, Label, Num, Dots, tint } from "@/lib/volt";
import {
  Upload, FileSpreadsheet, FileJson, Link2, Sparkles, CheckCircle2, AlertCircle,
  ArrowRight, ArrowLeft, Send, Mail, Phone as PhoneIcon, Users, Trash2, Plus,
  Clock, Eye, RotateCw,
} from "lucide-react";

const CANONICAL_FIELDS = [
  { key: "firstName", label: "First Name", required: true },
  { key: "lastName", label: "Last Name", required: false },
  { key: "fullName", label: "Full Name (alt)", required: false },
  { key: "email", label: "Email", required: false },
  { key: "phone", label: "Phone (SMS)", required: true },
  { key: "goal", label: "Goal", required: false },
  { key: "notes", label: "Notes", required: false },
  { key: "historicalProgram", label: "Historical Program", required: false },
] as const;

interface ImportSummary {
  id: number;
  status: string;
  source: string | null;
  fileName: string | null;
  totalRows: number;
  brandName: string | null;
  smsTemplate: string | null;
  rawHeaders: string[] | null;
  rawSampleRows: Record<string, string>[] | null;
  mapping: Record<string, { sourceColumn: string | null; confidence: number }> | null;
  scheduleConfig: Record<string, { scheduledAt: string }> | null;
  createdAt: string | null;
}

interface ImportRow {
  id: number;
  rowIndex: number;
  raw: Record<string, string>;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  goal: string | null;
  group: "A" | "B" | "C" | null;
  status: string;
  scheduledAt: string | null;
  sentAt: string | null;
  openedAt: string | null;
  activatedAt: string | null;
  smsError: string | null;
}

interface ImportDetail {
  import: ImportSummary;
  rows: ImportRow[];
  counts: Record<string, number>;
}

const STEPS = ["Source", "Mapping", "Translate", "Schedule", "Status"] as const;

function defaultGroupTimes(): Record<"A" | "B" | "C", string> {
  const now = Date.now();
  const fmt = (ms: number) => {
    const d = new Date(now + ms);
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tz).toISOString().slice(0, 16);
  };
  return {
    A: fmt(60 * 1000),
    B: fmt(2 * 24 * 60 * 60 * 1000),
    C: fmt(4 * 24 * 60 * 60 * 1000),
  };
}

const STATUS_COLORS: Record<string, string> = {
  pending: C.t4,
  scheduled: C.amber,
  sending: C.sapphire,
  sent: C.sapphire,
  opened: C.orchid,
  activated: C.emerald,
  failed: C.crimson,
  skipped: C.t4,
};

const cardStyle = { background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12 };
const panelStyle = { background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 8 };

function StatusPill({ status }: { status: string }) {
  const col = STATUS_COLORS[status] || C.t4;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center",
      background: tint(col, 13), color: col,
      fontFamily: "var(--font-sans)", fontSize: 9, fontWeight: 700,
      letterSpacing: 1.5, textTransform: "uppercase",
      padding: "3px 7px", borderRadius: 4,
    }}>{status}</span>
  );
}

function VoltCTA({ children, onClick, disabled, type, testid, style }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; type?: "button" | "submit"; testid?: string; style?: React.CSSProperties }) {
  return (
    <button
      type={type || "button"}
      onClick={onClick}
      disabled={disabled}
      data-testid={testid}
      style={{
        background: C.volt, color: C.ink, borderRadius: 8,
        padding: "10px 16px", fontFamily: "var(--font-display)",
        fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase",
        fontSize: 13, border: "none",
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
        opacity: disabled ? 0.5 : 1, cursor: disabled ? "not-allowed" : "pointer",
        ...style,
      }}
      className="hover-elevate active-elevate-2"
    >
      {children}
    </button>
  );
}

function GhostBtn({ children, onClick, disabled, testid, style }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; testid?: string; style?: React.CSSProperties }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testid}
      style={{
        background: "transparent", border: `1px solid ${C.seam}`,
        color: C.t2, borderRadius: 8, padding: "9px 14px",
        fontFamily: "var(--font-sans)", fontSize: 12, fontWeight: 600,
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
        opacity: disabled ? 0.5 : 1, cursor: disabled ? "not-allowed" : "pointer",
        ...style,
      }}
      className="hover-elevate active-elevate-2"
    >
      {children}
    </button>
  );
}

export default function CoachMigration() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [activeId, setActiveId] = useState<number | null>(null);
  const [stepIdx, setStepIdx] = useState(0);

  const { data: importsList } = useQuery<ImportSummary[]>({
    queryKey: ["/api/coach/imports"],
  });

  const detail = useQuery<ImportDetail>({
    queryKey: ["/api/coach/imports", activeId],
    enabled: activeId !== null,
    refetchInterval: stepIdx === 4 ? 5000 : false,
  });

  const createImport = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/coach/imports")).json(),
    onSuccess: (imp: ImportSummary) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports"] });
      setActiveId(imp.id);
      setStepIdx(0);
    },
    onError: (e: Error) => toast({ title: "Failed to create import", description: e.message, variant: "destructive" }),
  });

  const deleteImport = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/coach/imports/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports"] });
      setActiveId(null);
    },
  });

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }}>
      <div className="max-w-2xl mx-auto px-4 pt-4 pb-24" data-testid="page-coach-migration">
        <div className="flex items-start justify-between mb-5 gap-3">
          <div>
            <h1 style={{
              fontFamily: "var(--font-display)", fontWeight: 700,
              fontSize: 28, letterSpacing: -0.5, color: C.t1,
            }} data-testid="text-migration-title">BULK MIGRATION</h1>
            <p style={{ color: C.t4, fontSize: 12, marginTop: 4 }}>
              Move your roster onto Aithōs with AI-mapped imports and staggered SMS magic links.
            </p>
          </div>
          <GhostBtn onClick={() => setLocation("/coach/roster")} testid="button-back-roster">
            <ArrowLeft className="h-3.5 w-3.5" /> Roster
          </GhostBtn>
        </div>

        {activeId === null ? (
          <ImportListView
            imports={importsList ?? []}
            onOpen={(id) => { setActiveId(id); setStepIdx(0); }}
            onCreate={() => createImport.mutate()}
            creating={createImport.isPending}
            onDelete={(id) => deleteImport.mutate(id)}
          />
        ) : (
          <>
            <Stepper steps={STEPS} active={stepIdx} />
            {detail.isLoading || !detail.data ? (
              <div className="space-y-3 mt-4">
                <Skeleton className="h-32 w-full rounded-xl" />
                <Skeleton className="h-32 w-full rounded-xl" />
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {stepIdx === 0 && <SourceStep detail={detail.data} onNext={() => setStepIdx(1)} />}
                {stepIdx === 1 && <MappingStep detail={detail.data} onBack={() => setStepIdx(0)} onNext={() => setStepIdx(2)} />}
                {stepIdx === 2 && <TranslateStep detail={detail.data} onBack={() => setStepIdx(1)} onNext={() => setStepIdx(3)} />}
                {stepIdx === 3 && <ScheduleStep detail={detail.data} onBack={() => setStepIdx(2)} onNext={() => setStepIdx(4)} />}
                {stepIdx === 4 && <StatusStep detail={detail.data} onClose={() => setActiveId(null)} />}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Stepper({ steps, active }: { steps: readonly string[]; active: number }) {
  return (
    <div className="flex items-center gap-2" data-testid="stepper">
      {steps.map((s, i) => {
        const done = i < active;
        const current = i <= active;
        const accent = current ? C.volt : C.t5;
        return (
          <div key={s} className="flex items-center gap-2 flex-1">
            <div className="flex items-center gap-2" style={{ color: accent }}>
              <div
                style={{
                  width: 22, height: 22, borderRadius: 4,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  background: current ? tint(C.volt, 13) : C.ink3,
                  border: `1px solid ${current ? C.volt : C.seam}`,
                  fontFamily: "var(--font-display)", fontWeight: 700,
                  color: accent, fontSize: 12,
                }}
                data-testid={`step-${i}`}
              >
                {done ? <Ic n="check" sz={12} col={C.volt} /> : i + 1}
              </div>
              <Label color={accent} style={{ display: "none" }}>
                <span className="hidden sm:inline">{s}</span>
              </Label>
              <span className="hidden sm:inline" style={{
                fontFamily: "var(--font-sans)", fontSize: 9, fontWeight: 700,
                letterSpacing: 2, textTransform: "uppercase", color: accent,
              }}>{s}</span>
            </div>
            {i < steps.length - 1 && (
              <div style={{ flex: 1, height: 1, background: i < active ? tint(C.volt, 38) : C.seam }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function ImportListView({
  imports, onOpen, onCreate, creating, onDelete,
}: { imports: ImportSummary[]; onOpen: (id: number) => void; onCreate: () => void; creating: boolean; onDelete: (id: number) => void }) {
  return (
    <div className="space-y-4">
      <VoltCTA onClick={onCreate} disabled={creating} testid="button-new-import" style={{ width: "100%" }}>
        {creating ? <Dots color={C.ink} /> : <Plus className="h-4 w-4" />}
        Start a new import
      </VoltCTA>
      {imports.length === 0 ? (
        <div style={{ ...cardStyle, padding: 32, textAlign: "center" }} data-testid="card-no-imports">
          <Users className="h-10 w-10 mx-auto mb-3" style={{ color: C.t5 }} strokeWidth={1.6} />
          <p style={{ color: C.t2, fontSize: 13, fontWeight: 600 }}>No imports yet</p>
          <p style={{ color: C.t4, fontSize: 11, marginTop: 4 }}>Upload a roster to start moving clients onto Aithōs.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {imports.map((imp) => (
            <div
              key={imp.id}
              onClick={() => onOpen(imp.id)}
              data-testid={`card-import-${imp.id}`}
              style={{ ...cardStyle, padding: 14, cursor: "pointer", display: "flex", alignItems: "center", gap: 12 }}
              className="hover-elevate"
            >
              <div style={{
                width: 40, height: 40, borderRadius: 8,
                background: tint(C.volt, 10), border: `1px solid ${tint(C.volt, 25)}`,
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}>
                <FileSpreadsheet className="h-5 w-5" style={{ color: C.volt }} strokeWidth={1.6} />
              </div>
              <div className="flex-1 min-w-0">
                <p style={{ color: C.t1, fontSize: 13, fontWeight: 600 }} className="truncate">{imp.fileName || "Untitled import"}</p>
                <div className="flex items-center gap-2 mt-1">
                  <StatusPill status={imp.status} />
                  <span style={{ color: C.t4, fontSize: 10 }}>{imp.totalRows} rows</span>
                </div>
              </div>
              <Button aria-label="Delete" variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); onDelete(imp.id); }} data-testid={`button-delete-${imp.id}`}>
                <Trash2 className="h-4 w-4" style={{ color: C.crimson }} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StepHeader({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
      {icon}
      <div style={{
        fontFamily: "var(--font-sans)", fontSize: 11, fontWeight: 700,
        letterSpacing: 2, textTransform: "uppercase", color: C.t1,
      }}>{children}</div>
    </div>
  );
}

function SourceStep({ detail, onNext }: { detail: ImportDetail; onNext: () => void }) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheetUrl, setSheetUrl] = useState("");
  const importId = detail.import.id;

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/coach/imports/${importId}/upload`, { method: "POST", body: fd, credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message || "Upload failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports"] });
      toast({ title: "File uploaded", description: "Now let's map the columns." });
    },
    onError: (e: Error) => toast({ title: "Upload failed", description: e.message, variant: "destructive" }),
  });

  const sheet = useMutation({
    mutationFn: async (url: string) => (await apiRequest("POST", `/api/coach/imports/${importId}/google-sheet`, { url })).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] });
      toast({ title: "Sheet imported" });
    },
    onError: (e: Error) => toast({ title: "Sheet import failed", description: e.message, variant: "destructive" }),
  });

  const isUploaded = detail.import.totalRows > 0;

  return (
    <div style={{ ...cardStyle, padding: 18 }} data-testid="card-source">
      <StepHeader icon={<Upload className="h-4 w-4" style={{ color: C.volt }} strokeWidth={1.6} />}>
        Step 1 — Choose your source
      </StepHeader>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <GhostBtn onClick={() => { fileRef.current && (fileRef.current.accept = ".csv"); fileRef.current?.click(); }} testid="button-source-csv">
            <FileJson className="h-4 w-4" /> CSV
          </GhostBtn>
          <GhostBtn onClick={() => { fileRef.current && (fileRef.current.accept = ".xlsx,.xls"); fileRef.current?.click(); }} testid="button-source-xlsx">
            <FileSpreadsheet className="h-4 w-4" /> XLSX
          </GhostBtn>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) upload.mutate(f);
            e.target.value = "";
          }}
          data-testid="input-source-file"
        />
        <div className="space-y-2">
          <Label>Or paste a Google Sheet share link</Label>
          <div className="flex gap-2">
            <Input
              value={sheetUrl}
              onChange={(e) => setSheetUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              style={panelStyle}
              data-testid="input-google-sheet"
            />
            <VoltCTA onClick={() => sheet.mutate(sheetUrl)} disabled={!sheetUrl || sheet.isPending} testid="button-import-sheet" style={{ padding: "10px 12px" }}>
              {sheet.isPending ? <Dots color={C.ink} /> : <Link2 className="h-4 w-4" />}
            </VoltCTA>
          </div>
        </div>

        {isUploaded && (
          <div style={{ ...panelStyle, borderColor: tint(C.volt, 30), background: tint(C.volt, 6), padding: 12 }}>
            <p style={{ color: C.volt, fontSize: 11, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }} data-testid="text-source-loaded">
              {detail.import.totalRows} rows loaded from {detail.import.fileName}
            </p>
            <p style={{ color: C.t4, fontSize: 10, marginTop: 4 }}>Headers: {(detail.import.rawHeaders ?? []).join(", ")}</p>
          </div>
        )}

        <div className="flex justify-end">
          <VoltCTA disabled={!isUploaded || upload.isPending} onClick={onNext} testid="button-step1-next">
            Next: Map columns <ArrowRight className="h-4 w-4" />
          </VoltCTA>
        </div>
      </div>
    </div>
  );
}

function MappingStep({ detail, onBack, onNext }: { detail: ImportDetail; onBack: () => void; onNext: () => void }) {
  const { toast } = useToast();
  const importId = detail.import.id;
  const headers = detail.import.rawHeaders ?? [];
  const initialMapping = detail.import.mapping ?? {};
  const [mapping, setMapping] = useState<Record<string, { sourceColumn: string | null; confidence: number }>>(initialMapping);

  const autoMap = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/coach/imports/${importId}/auto-map`)).json(),
    onSuccess: (data: { mapping: Record<string, { sourceColumn: string | null; confidence: number }> }) => {
      setMapping(data.mapping);
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] });
      toast({ title: "AI mapping complete" });
    },
    onError: (e: Error) => toast({ title: "Auto-map failed", description: e.message, variant: "destructive" }),
  });

  const save = useMutation({
    mutationFn: async () => apiRequest("PATCH", `/api/coach/imports/${importId}/mapping`, { mapping }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] });
      toast({ title: "Mapping saved" });
      onNext();
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const setField = (field: string, sourceColumn: string | null) => {
    setMapping((m) => ({ ...m, [field]: { sourceColumn, confidence: sourceColumn ? 1 : 0 } }));
  };

  const requiredOk = !!mapping.firstName?.sourceColumn && !!mapping.phone?.sourceColumn;

  return (
    <div style={{ ...cardStyle, padding: 18 }} data-testid="card-mapping">
      <StepHeader icon={<Sparkles className="h-4 w-4" style={{ color: C.volt }} strokeWidth={1.6} />}>
        Step 2 — Map columns
      </StepHeader>
      <div className="space-y-4">
        <GhostBtn onClick={() => autoMap.mutate()} disabled={autoMap.isPending} testid="button-auto-map" style={{ width: "100%", borderColor: tint(C.volt, 30), color: C.volt }}>
          {autoMap.isPending ? <Dots /> : <Sparkles className="h-4 w-4" />}
          Auto-map with AI
        </GhostBtn>
        <div className="space-y-2">
          {CANONICAL_FIELDS.map((f) => {
            const cur = mapping[f.key];
            const conf = cur?.confidence ?? 0;
            const confLabel = conf >= 0.85 ? "high" : conf >= 0.5 ? "med" : conf > 0 ? "low" : "none";
            const confColor = conf >= 0.85 ? C.emerald : conf >= 0.5 ? C.amber : conf > 0 ? C.amber : C.t5;
            return (
              <div key={f.key} className="flex items-center gap-2" data-testid={`row-mapping-${f.key}`}>
                <div className="w-32 shrink-0">
                  <p style={{ color: C.t2, fontSize: 12, fontWeight: 500 }}>
                    {f.label}{f.required && <span style={{ color: C.crimson, marginLeft: 2 }}>*</span>}
                  </p>
                </div>
                <Select value={cur?.sourceColumn ?? "__none__"} onValueChange={(v) => setField(f.key, v === "__none__" ? null : v)}>
                  <SelectTrigger aria-label="Spreadsheet column" className="flex-1 h-9 text-xs" style={panelStyle} data-testid={`select-mapping-${f.key}`}>
                    <SelectValue placeholder="(unmapped)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">(unmapped)</SelectItem>
                    {headers.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}
                  </SelectContent>
                </Select>
                <span style={{
                  background: tint(confColor, 13), color: confColor,
                  fontFamily: "var(--font-sans)", fontSize: 9, fontWeight: 700,
                  letterSpacing: 1.5, textTransform: "uppercase",
                  padding: "3px 7px", borderRadius: 4,
                }} data-testid={`badge-confidence-${f.key}`}>{confLabel}</span>
              </div>
            );
          })}
        </div>
        {!requiredOk && (
          <div style={{ ...panelStyle, borderColor: tint(C.crimson, 30), background: tint(C.crimson, 6), padding: 10, display: "flex", alignItems: "flex-start", gap: 8 }}>
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: C.crimson }} />
            <p style={{ color: C.crimson, fontSize: 12 }}>First Name and Phone are required to send magic-link SMS.</p>
          </div>
        )}
        <div className="flex justify-between">
          <GhostBtn onClick={onBack} testid="button-step2-back"><ArrowLeft className="h-4 w-4" /> Back</GhostBtn>
          <VoltCTA onClick={() => save.mutate()} disabled={!requiredOk || save.isPending} testid="button-step2-next">
            {save.isPending ? <Dots color={C.ink} /> : null}
            Next: Translate <ArrowRight className="h-4 w-4" />
          </VoltCTA>
        </div>
      </div>
    </div>
  );
}

function TranslateStep({ detail, onBack, onNext }: { detail: ImportDetail; onBack: () => void; onNext: () => void }) {
  const { toast } = useToast();
  const importId = detail.import.id;
  const candidates = detail.rows.filter((r) => !!r.raw && r.firstName);
  const withProgram = detail.rows.filter((r) => {
    const hp = (r as unknown as { historicalProgram?: string | null }).historicalProgram;
    return !!hp;
  });
  const translated = detail.rows.filter((r) => !!(r as unknown as { translatedProgramJson?: unknown }).translatedProgramJson);

  const translateOne = useMutation({
    mutationFn: async (rowId: number) =>
      (await apiRequest("POST", `/api/coach/imports/${importId}/rows/${rowId}/translate`)).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] }),
    onError: (e: Error) => toast({ title: "Translate failed", description: e.message, variant: "destructive" }),
  });

  const [pasteRowId, setPasteRowId] = useState<number | "">("");
  const [pasteText, setPasteText] = useState("");
  const pasteHistorical = useMutation({
    mutationFn: async () => {
      if (!pasteRowId) throw new Error("Pick a client to attach these notes to");
      if (!pasteText.trim()) throw new Error("Paste some historical notes first");
      return (await apiRequest("PATCH", `/api/coach/imports/${importId}/rows/${pasteRowId}/historical`, {
        historicalProgram: pasteText.trim(),
        translateNow: true,
      })).json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] });
      toast({ title: "Notes attached & translated" });
      setPasteText("");
      setPasteRowId("");
    },
    onError: (e: Error) => toast({ title: "Couldn't save notes", description: e.message, variant: "destructive" }),
  });

  const translateAll = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/coach/imports/${importId}/translate-all`)).json(),
    onSuccess: (d: { translated: number; skipped: number; failed: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] });
      toast({ title: "Bulk translation complete", description: `${d.translated} translated · ${d.skipped} skipped · ${d.failed} failed` });
    },
    onError: (e: Error) => toast({ title: "Bulk translate failed", description: e.message, variant: "destructive" }),
  });

  return (
    <div style={{ ...cardStyle, padding: 18 }} data-testid="card-translate">
      <StepHeader icon={<Sparkles className="h-4 w-4" style={{ color: C.volt }} strokeWidth={1.6} />}>
        Step 3 of 5 — Translate historical programs (optional)
      </StepHeader>
      <div className="space-y-3">
        <p style={{ color: C.t4, fontSize: 12 }}>
          Rows with historical workout notes can be converted into structured Aithōs programs and attached to each client on activation. Skip this step if your import has none.
        </p>

        <div style={{ ...panelStyle, padding: 12 }} data-testid="card-paste-historical">
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
            <Sparkles className="h-3 w-3" style={{ color: C.volt }} strokeWidth={1.6} />
            <Label color={C.t2}>Paste notes for one client</Label>
          </div>
          <div className="space-y-2">
            <p style={{ color: C.t4, fontSize: 10 }}>
              Have program notes in a Doc, email, or training journal? Paste them here and we'll translate them into a structured Aithōs program for that client.
            </p>
            <select
              style={{
                width: "100%", background: C.ink2, border: `1px solid ${C.seam}`,
                borderRadius: 6, padding: "6px 8px", fontSize: 12, color: C.t2,
              }}
              value={pasteRowId}
              onChange={(e) => setPasteRowId(e.target.value ? parseInt(e.target.value, 10) : "")}
              data-testid="select-paste-row"
            >
              <option value="">— Pick a client —</option>
              {candidates.map((r) => (
                <option key={r.id} value={r.id}>{r.firstName || "—"} {r.lastName || ""} ({r.phone || r.email || "no contact"})</option>
              ))}
            </select>
            <Textarea
              rows={4}
              placeholder="Paste training notes, prior program, exercise history, injuries, recent PRs, etc."
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 6 }}
              data-testid="input-paste-historical"
            />
            <VoltCTA
              onClick={() => pasteHistorical.mutate()}
              disabled={pasteHistorical.isPending || !pasteRowId || !pasteText.trim()}
              testid="button-attach-paste"
              style={{ padding: "8px 14px", fontSize: 12 }}
            >
              {pasteHistorical.isPending ? <Dots color={C.ink} /> : <Sparkles className="h-3.5 w-3.5" />}
              Attach &amp; translate
            </VoltCTA>
          </div>
        </div>

        {withProgram.length === 0 ? (
          <div style={{ ...panelStyle, padding: 12, textAlign: "center" }} data-testid="text-no-historical">
            <p style={{ color: C.t4, fontSize: 12 }}>No imported rows have historical program text. Use the paste box above to attach notes for individual clients, or move on.</p>
          </div>
        ) : (
          <>
            <div style={{
              ...panelStyle, padding: 12,
              borderColor: tint(C.volt, 25), background: tint(C.volt, 6),
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
            }}>
              <div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 6 }} data-testid="text-translate-summary">
                  <Num size={20} color={C.volt}>{translated.length}</Num>
                  <span style={{ color: C.t3, fontSize: 12 }}>of {withProgram.length} translated</span>
                </div>
                <p style={{ color: C.t4, fontSize: 10, marginTop: 2 }}>Across {candidates.length} mapped clients</p>
              </div>
              <VoltCTA onClick={() => translateAll.mutate()} disabled={translateAll.isPending} testid="button-translate-all" style={{ padding: "8px 14px", fontSize: 12 }}>
                {translateAll.isPending ? <Dots color={C.ink} /> : <Sparkles className="h-3.5 w-3.5" />}
                Translate all
              </VoltCTA>
            </div>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {withProgram.map((r) => {
                const isTranslated = !!(r as unknown as { translatedProgramJson?: unknown }).translatedProgramJson;
                return (
                  <div key={r.id} style={{
                    display: "flex", alignItems: "center", gap: 8,
                    padding: "8px 0", borderBottom: `1px solid ${C.seam}`,
                  }} data-testid={`row-translate-${r.id}`}>
                    <div className="flex-1 min-w-0">
                      <p style={{ color: C.t2, fontSize: 12, fontWeight: 500 }} className="truncate">{r.firstName || "—"} {r.lastName || ""}</p>
                      <p style={{ color: C.t4, fontSize: 10 }} className="truncate">
                        {((r as unknown as { historicalProgram?: string | null }).historicalProgram || "").slice(0, 80)}
                      </p>
                    </div>
                    {isTranslated ? (
                      <span style={{
                        display: "inline-flex", alignItems: "center", gap: 3,
                        background: tint(C.emerald, 13), color: C.emerald,
                        fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase",
                        padding: "3px 7px", borderRadius: 4,
                      }} data-testid={`badge-translated-${r.id}`}>
                        <CheckCircle2 className="h-2.5 w-2.5" /> done
                      </span>
                    ) : (
                      <GhostBtn onClick={() => translateOne.mutate(r.id)} disabled={translateOne.isPending} testid={`button-translate-${r.id}`} style={{ padding: "6px 10px" }}>
                        {translateOne.isPending ? <Dots /> : <Sparkles className="h-3 w-3" />}
                      </GhostBtn>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="flex justify-between">
          <GhostBtn onClick={onBack} testid="button-step-translate-back"><ArrowLeft className="h-4 w-4" /> Back</GhostBtn>
          <VoltCTA onClick={onNext} testid="button-step-translate-next">
            {withProgram.length === 0 ? "Skip" : "Next"}: Schedule <ArrowRight className="h-4 w-4" />
          </VoltCTA>
        </div>
      </div>
    </div>
  );
}

function ScheduleStep({ detail, onBack, onNext }: { detail: ImportDetail; onBack: () => void; onNext: () => void }) {
  const { toast } = useToast();
  const importId = detail.import.id;
  const existing = detail.import.scheduleConfig ?? null;
  const [groups, setGroups] = useState<Record<"A" | "B" | "C", string>>(() => {
    if (existing && existing.A && existing.B && existing.C) {
      return {
        A: existing.A.scheduledAt.slice(0, 16),
        B: existing.B.scheduledAt.slice(0, 16),
        C: existing.C.scheduledAt.slice(0, 16),
      };
    }
    return defaultGroupTimes();
  });
  const [template, setTemplate] = useState(detail.import.smsTemplate ?? "");
  const [overrides, setOverrides] = useState<Record<string, "A" | "B" | "C" | "skip" | "auto">>(() => {
    const init: Record<string, "A" | "B" | "C" | "skip" | "auto"> = {};
    for (const r of detail.rows) init[String(r.id)] = "auto";
    return init;
  });

  const submit = useMutation({
    mutationFn: async () => {
      const ovr: Record<string, "A" | "B" | "C" | "skip"> = {};
      for (const [k, v] of Object.entries(overrides)) {
        if (v !== "auto") ovr[k] = v;
      }
      return apiRequest("POST", `/api/coach/imports/${importId}/schedule`, {
        template,
        groups: {
          A: { scheduledAt: new Date(groups.A).toISOString() },
          B: { scheduledAt: new Date(groups.B).toISOString() },
          C: { scheduledAt: new Date(groups.C).toISOString() },
        },
        overrides: ovr,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] });
      toast({ title: "Schedule queued", description: "Rows will send at their scheduled times." });
      onNext();
    },
    onError: (e: Error) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  const previewRow = detail.rows[0];
  const previewBody = useMemo(() => template
    .replace(/\{firstName\}/g, previewRow?.firstName || "Alex")
    .replace(/\{brandName\}/g, detail.import.brandName || "Coach")
    .replace(/\{url\}/g, "https://app.aithos.fit/m/EXAMPLE"), [template, previewRow, detail.import.brandName]);

  return (
    <div style={{ ...cardStyle, padding: 18 }} data-testid="card-schedule">
      <StepHeader icon={<Clock className="h-4 w-4" style={{ color: C.volt }} strokeWidth={1.6} />}>
        Step 4 of 5 — Stagger your sends
      </StepHeader>
      <div className="space-y-4">
        <p style={{ color: C.t4, fontSize: 12 }}>Rows are split into 3 waves so you can react to early replies before everyone gets pinged.</p>
        {(["A", "B", "C"] as const).map((g) => (
          <div key={g} className="flex items-center gap-2">
            <div style={{
              width: 64, padding: "6px 10px", borderRadius: 6,
              border: `1px solid ${C.seam}`, background: C.ink3,
              fontFamily: "var(--font-display)", fontWeight: 700,
              fontSize: 13, letterSpacing: 1, textTransform: "uppercase",
              color: C.t1, textAlign: "center", flexShrink: 0,
            }}>Wave {g}</div>
            <Input
              type="datetime-local"
              value={groups[g]}
              onChange={(e) => setGroups((s) => ({ ...s, [g]: e.target.value }))}
              style={panelStyle}
              data-testid={`input-group-${g}`}
            />
          </div>
        ))}

        <div className="space-y-2">
          <Label>SMS template (variables: {"{firstName} {brandName} {url}"})</Label>
          <Textarea
            rows={3}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            style={{ background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 8 }}
            data-testid="input-sms-template"
          />
          <div style={{ ...panelStyle, padding: 12 }}>
            <Label>Preview</Label>
            <p style={{ color: C.t2, fontSize: 12, marginTop: 6 }} data-testid="text-sms-preview">{previewBody}</p>
          </div>
        </div>

        <div style={{ ...panelStyle, padding: 12 }}>
          <Label color={C.t2} style={{ marginBottom: 8 }}>Per-client overrides</Label>
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            <p style={{ color: C.t4, fontSize: 10 }}>Leave on Auto to use the round-robin assignment, or pin a specific wave / skip a client.</p>
            {detail.rows.map((r) => (
              <div key={r.id} style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "6px 0", borderBottom: `1px solid ${C.seam}`,
              }} data-testid={`row-override-${r.id}`}>
                <div className="flex-1 min-w-0">
                  <p style={{ color: C.t2, fontSize: 12, fontWeight: 500 }} className="truncate">{r.firstName || "—"} {r.lastName || ""}</p>
                  <p style={{ color: C.t4, fontSize: 10 }} className="truncate">{r.phone || r.email || "no contact"}</p>
                </div>
                <select
                  style={{
                    background: C.ink2, border: `1px solid ${C.seam}`,
                    borderRadius: 4, padding: "4px 8px", fontSize: 10, color: C.t2,
                  }}
                  value={overrides[String(r.id)] ?? "auto"}
                  onChange={(e) => setOverrides((s) => ({ ...s, [String(r.id)]: e.target.value as "A" | "B" | "C" | "skip" | "auto" }))}
                  data-testid={`select-override-${r.id}`}
                >
                  <option value="auto">Auto</option>
                  <option value="A">Wave A</option>
                  <option value="B">Wave B</option>
                  <option value="C">Wave C</option>
                  <option value="skip">Skip</option>
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-between">
          <GhostBtn onClick={onBack} testid="button-step3-back"><ArrowLeft className="h-4 w-4" /> Back</GhostBtn>
          <VoltCTA onClick={() => submit.mutate()} disabled={submit.isPending} testid="button-step3-next">
            {submit.isPending ? <Dots color={C.ink} /> : <Send className="h-4 w-4" />}
            Queue sends
          </VoltCTA>
        </div>
      </div>
    </div>
  );
}

function StatusStep({ detail, onClose }: { detail: ImportDetail; onClose: () => void }) {
  const { toast } = useToast();
  const importId = detail.import.id;
  const counts = detail.counts;
  const flush = useMutation({
    mutationFn: async () => (await apiRequest("POST", `/api/coach/imports/${importId}/flush`)).json(),
    onSuccess: (d: { sent: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/imports", importId] });
      toast({ title: `Sent ${d.sent} message(s)` });
    },
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {(["scheduled", "sent", "opened", "activated", "failed", "skipped"] as const).map((k) => {
          const col = STATUS_COLORS[k] || C.t1;
          return (
            <div key={k} style={{ ...cardStyle, padding: 12, textAlign: "center" }} data-testid={`card-stat-${k}`}>
              <div data-testid={`text-count-${k}`} style={{ display: "flex", justifyContent: "center" }}>
                <Num size={24} color={col}>{counts[k] ?? 0}</Num>
              </div>
              <div style={{ marginTop: 6 }}>
                <Label>{k}</Label>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-between">
        <GhostBtn onClick={() => flush.mutate()} disabled={flush.isPending} testid="button-flush">
          {flush.isPending ? <Dots /> : <RotateCw className="h-4 w-4" />}
          Flush due now
        </GhostBtn>
        <GhostBtn onClick={onClose} testid="button-close-status">Done</GhostBtn>
      </div>

      {detail.rows.some((r) => !!(r as unknown as { previewBody?: string | null }).previewBody) && (
        <div style={{
          ...cardStyle, borderColor: tint(C.amber, 30), background: tint(C.amber, 6),
          padding: 12, display: "flex", alignItems: "flex-start", gap: 8,
        }} data-testid="card-sms-preview-banner">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: C.amber }} />
          <div className="flex-1">
            <p style={{ color: C.amber, fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>SMS preview mode</p>
            <p style={{ color: C.t4, fontSize: 10, marginTop: 2 }}>Twilio is not configured. Messages below are shown for you to copy-paste manually until you connect a sender.</p>
          </div>
        </div>
      )}

      <div style={{ ...cardStyle, padding: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <Label color={C.t2}>Roster ({detail.rows.length})</Label>
        </div>
        <div className="space-y-1.5 max-h-96 overflow-y-auto">
          {detail.rows.map((r) => {
            const previewBody = (r as unknown as { previewBody?: string | null }).previewBody ?? null;
            return (
              <div key={r.id} style={{ padding: "8px 0", borderBottom: `1px solid ${C.seam}` }} data-testid={`row-status-${r.id}`}>
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p style={{ color: C.t2, fontSize: 12, fontWeight: 500 }} className="truncate">{r.firstName || "—"} {r.lastName || ""}</p>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.t4, fontSize: 10 }}>
                      {r.phone && <span style={{ display: "flex", alignItems: "center", gap: 2 }}><PhoneIcon className="h-2.5 w-2.5" />{r.phone}</span>}
                      {r.email && <span style={{ display: "flex", alignItems: "center", gap: 2 }}><Mail className="h-2.5 w-2.5" />{r.email}</span>}
                    </div>
                  </div>
                  {r.group && (
                    <span style={{
                      border: `1px solid ${C.seam}`, color: C.t3,
                      fontSize: 9, fontWeight: 700, letterSpacing: 1.5,
                      padding: "2px 6px", borderRadius: 4,
                    }}>{r.group}</span>
                  )}
                  <StatusPill status={r.status} />
                  {r.smsError && <span title={r.smsError}><Eye className="h-3 w-3" style={{ color: C.crimson }} /></span>}
                </div>
                {previewBody && (
                  <div style={{
                    marginTop: 6, marginLeft: 4,
                    border: `1px solid ${tint(C.amber, 25)}`, background: tint(C.amber, 6),
                    borderRadius: 6, padding: "6px 10px",
                    display: "flex", alignItems: "flex-start", gap: 8,
                  }} data-testid={`text-preview-body-${r.id}`}>
                    <Send className="h-3 w-3 shrink-0 mt-0.5" style={{ color: C.amber }} />
                    <p style={{ color: C.amber, fontSize: 10, flex: 1, wordBreak: "break-word" }}>{previewBody}</p>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(previewBody)}
                      data-testid={`button-copy-preview-${r.id}`}
                      style={{
                        background: "transparent", border: `1px solid ${C.seam}`,
                        borderRadius: 4, color: C.t3, fontSize: 9, fontWeight: 600,
                        letterSpacing: 1, textTransform: "uppercase", padding: "2px 6px",
                        cursor: "pointer",
                      }}
                      className="hover-elevate"
                    >copy</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
