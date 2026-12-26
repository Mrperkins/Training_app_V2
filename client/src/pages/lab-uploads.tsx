/**
 * client/src/pages/lab-uploads.tsx
 *
 * Page: Lab Uploads. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useMemo, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  FlaskConical, Upload, FileText, Loader2, CheckCircle2, AlertTriangle,
  Trash2, Activity, Heart, Droplets, Scale, ChevronDown, ChevronRight, Eye,
} from "lucide-react";
import type { LabReport, LabReportType, LabParsedValues, LabChangeSummary } from "@shared/schema";

type LabType = LabReportType;

const TYPE_META: Record<LabType, { label: string; blurb: string; icon: typeof Scale; color: string }> = {
  dexa:        { label: "DEXA scan",          blurb: "Body composition — fat mass, lean mass, visceral fat, BMD",     icon: Scale,        color: "bg-blue-500/10 text-blue-600 dark:text-blue-400" },
  rmr:         { label: "RMR / metabolic",    blurb: "Indirect calorimetry — measured kcal/day at rest",              icon: Activity,     color: "bg-purple-500/10 text-purple-600 dark:text-purple-400" },
  vo2max:      { label: "VO₂max test",        blurb: "Lab cardio test with VT1 / VT2 ventilatory thresholds",         icon: Heart,        color: "bg-rose-500/10 text-rose-600 dark:text-rose-400" },
  blood_panel: { label: "Blood panel",        blurb: "Free T, cortisol, ferritin, vitamin D, hs-CRP, hemoglobin",     icon: Droplets,     color: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
};

const FIELD_LABELS: Record<string, string> = {
  testDate: "Test date", weightLb: "Weight (lb)", bodyFatPercent: "Body fat %",
  fatMassLb: "Fat mass (lb)", leanMassLb: "Lean mass (lb)",
  visceralFatRating: "Visceral fat rating", boneDensityGCm2: "Bone density (g/cm²)",
  measuredRmrKcal: "Measured RMR (kcal/day)", rerRq: "RER / RQ",
  vo2maxMlKgMin: "VO₂max (ml/kg/min)", maxHr: "Peak HR (bpm)",
  vt1Hr: "VT1 HR (bpm)", vt1PaceSecPerMile: "VT1 pace (sec/mi)", vt1Watts: "VT1 watts",
  vt2Hr: "VT2 HR (bpm)", vt2PaceSecPerMile: "VT2 pace (sec/mi)", vt2Watts: "VT2 watts",
  freeTestosteroneNgDl: "Free testosterone (ng/dL)", cortisolUgDl: "Cortisol (µg/dL)",
  ferritinNgMl: "Ferritin (ng/mL)", vitaminDNgMl: "Vitamin D (ng/mL)",
  hsCrpMgL: "hs-CRP (mg/L)", hemoglobinGDl: "Hemoglobin (g/dL)",
  sex: "Sex", notes: "Notes",
};

// Field schemas per lab type — drives both the AI extractor's expected
// shape and the review form below. `kind` controls the input element used.
const FIELDS_BY_TYPE: Record<LabType, Array<{ key: string; kind: "date" | "number" | "select-sex" | "text" }>> = {
  dexa: [
    { key: "testDate", kind: "date" },
    { key: "weightLb", kind: "number" },
    { key: "bodyFatPercent", kind: "number" },
    { key: "fatMassLb", kind: "number" },
    { key: "leanMassLb", kind: "number" },
    { key: "visceralFatRating", kind: "number" },
    { key: "boneDensityGCm2", kind: "number" },
    { key: "notes", kind: "text" },
  ],
  rmr: [
    { key: "testDate", kind: "date" },
    { key: "measuredRmrKcal", kind: "number" },
    { key: "rerRq", kind: "number" },
    { key: "notes", kind: "text" },
  ],
  vo2max: [
    { key: "testDate", kind: "date" },
    { key: "vo2maxMlKgMin", kind: "number" },
    { key: "maxHr", kind: "number" },
    { key: "vt1Hr", kind: "number" },
    { key: "vt1PaceSecPerMile", kind: "number" },
    { key: "vt1Watts", kind: "number" },
    { key: "vt2Hr", kind: "number" },
    { key: "vt2PaceSecPerMile", kind: "number" },
    { key: "vt2Watts", kind: "number" },
    { key: "notes", kind: "text" },
  ],
  blood_panel: [
    { key: "testDate", kind: "date" },
    { key: "sex", kind: "select-sex" },
    { key: "freeTestosteroneNgDl", kind: "number" },
    { key: "cortisolUgDl", kind: "number" },
    { key: "ferritinNgMl", kind: "number" },
    { key: "vitaminDNgMl", kind: "number" },
    { key: "hsCrpMgL", kind: "number" },
    { key: "hemoglobinGDl", kind: "number" },
    { key: "notes", kind: "text" },
  ],
};

// Athlete's own URL pattern is /api/lab-reports.
// Coach uploading on behalf of a client (?clientId=…) hits the
// /api/coach/clients/:clientId/lab-reports namespace instead. The same
// page powers both flows so coaches don't need a separate UI.
function useApiBase(clientId: string | null): string {
  return clientId ? `/api/coach/clients/${clientId}/lab-reports` : "/api/lab-reports";
}

function getQueryClientId(): string | null {
  if (typeof window === "undefined") return null;
  const sp = new URLSearchParams(window.location.search);
  const v = sp.get("clientId");
  return v && v.trim() ? v.trim() : null;
}

export default function LabUploadsPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const clientId = useMemo(() => getQueryClientId(), []);
  const apiBase = useApiBase(clientId);

  const [selectedType, setSelectedType] = useState<LabType>("dexa");
  const [draftReport, setDraftReport] = useState<LabReport | null>(null);
  const [reviewValues, setReviewValues] = useState<Record<string, any>>({});
  const fileRef = useRef<HTMLInputElement | null>(null);

  const reportsQ = useQuery<LabReport[]>({ queryKey: [apiBase] });

  // Upload + extraction
  const uploadMut = useMutation({
    mutationFn: async (vars: { file: File; type: LabType }) => {
      const fd = new FormData();
      fd.append("file", vars.file);
      fd.append("type", vars.type);
      const res = await fetch(`${apiBase}/upload`, { method: "POST", body: fd, credentials: "include" });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.message || "Upload failed");
      }
      return (await res.json()) as LabReport;
    },
    onSuccess: (report) => {
      setDraftReport(report);
      setReviewValues({ ...(report.parsedValues ?? {}) });
      queryClient.invalidateQueries({ queryKey: [apiBase] });
      toast({ title: "Extracted", description: "Review the values below — flagged fields need your input." });
    },
    onError: (e: any) => toast({ title: "Upload failed", description: e?.message || "Try a clearer scan.", variant: "destructive" }),
  });

  // Confirm + downstream record creation
  const confirmMut = useMutation({
    mutationFn: async (vars: { id: number; values: Record<string, any> }) => {
      const res = await apiRequest("POST", `${apiBase}/${vars.id}/confirm`, vars.values);
      return res.json();
    },
    onSuccess: async (data) => {
      queryClient.invalidateQueries({ queryKey: [apiBase] });
      queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      queryClient.invalidateQueries({ queryKey: ["/api/body-composition"] });
      queryClient.invalidateQueries({ queryKey: ["/api/cardio/zones"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nutrition/targets"] });
      const items: Array<{ label: string; from: any; to: any }> = data?.changeSummary?.items || [];
      toast({
        title: "Saved",
        description: items.length
          ? `Updated: ${items.map((i) => i.label).join(" · ")}`
          : "Lab values saved.",
      });
      setDraftReport(null);
      setReviewValues({});
    },
    onError: (e: any) => toast({ title: "Save failed", description: e?.message || "Check required fields.", variant: "destructive" }),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `${apiBase}/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [apiBase] });
      toast({ title: "Deleted" });
    },
  });

  const onPickFile = () => fileRef.current?.click();
  const onFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    uploadMut.mutate({ file: f, type: selectedType });
    e.target.value = "";
  };

  const reportFields = draftReport ? FIELDS_BY_TYPE[draftReport.type as LabType] : [];
  const flaggedSet = new Set<string>(draftReport?.needsReviewFields || []);

  const onSaveDraft = () => {
    if (!draftReport) return;
    confirmMut.mutate({ id: draftReport.id, values: cleanReviewValues(reviewValues) });
  };

  return (
    <div className="container mx-auto p-4 md:p-6 max-w-5xl space-y-6" data-testid="page-lab-uploads">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2" data-testid="text-page-title">
            <FlaskConical className="size-7 text-primary" />
            Lab uploads
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {clientId
              ? "Uploading on behalf of your client — values will sync to their nutrition & cardio engines."
              : "Drop a DEXA, RMR, VO₂max, or blood panel — we'll extract the numbers and update your training inputs."}
          </p>
        </div>
        {clientId && (
          <Button variant="ghost" size="sm" onClick={() => setLocation(`/coach/client/${clientId}`)} data-testid="link-back-to-client">
            ← Back to client
          </Button>
        )}
      </header>

      {/* Upload card */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {(Object.keys(TYPE_META) as LabType[]).map((t) => {
              const m = TYPE_META[t];
              const Icon = m.icon;
              const active = selectedType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedType(t)}
                  data-testid={`button-type-${t}`}
                  className={`text-left rounded-lg border p-3 transition-all hover-elevate active-elevate-2 ${active ? "border-primary ring-1 ring-primary/30" : "border-border"}`}
                >
                  <div className={`inline-flex items-center justify-center rounded-md p-1.5 ${m.color}`}>
                    <Icon className="size-4" />
                  </div>
                  <div className="mt-2 text-sm font-semibold">{m.label}</div>
                  <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{m.blurb}</div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,application/pdf,image/png,image/jpeg,image/jpg,image/webp,image/gif"
              className="hidden"
              onChange={onFileChosen}
              data-testid="input-file"
            />
            <Button onClick={onPickFile} disabled={uploadMut.isPending} className="gap-2" data-testid="button-upload">
              {uploadMut.isPending ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              {uploadMut.isPending ? "Extracting…" : `Upload ${TYPE_META[selectedType].label}`}
            </Button>
            <p className="text-xs text-muted-foreground">PDF or photo of the report (max 15 MB).</p>
          </div>
        </CardContent>
      </Card>

      {/* Review card (only after a successful extraction) */}
      {draftReport && (
        <Card data-testid="card-review">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Review extracted values</div>
                <div className="text-base font-semibold">
                  {TYPE_META[draftReport.type as LabType].label} · {draftReport.fileName}
                </div>
              </div>
              {flaggedSet.size > 0 && (
                <Badge variant="outline" className="gap-1 border-amber-500/40 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="size-3" />
                  {flaggedSet.size} field{flaggedSet.size === 1 ? "" : "s"} need{flaggedSet.size === 1 ? "s" : ""} you
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reportFields.map((f) => {
                const flagged = flaggedSet.has(f.key);
                const id = `field-${f.key}`;
                const val = reviewValues[f.key];
                return (
                  <div key={f.key} className={`rounded-md border p-3 ${flagged ? "border-amber-500/40 bg-amber-500/5" : "border-border"}`}>
                    <Label htmlFor={id} className="text-xs font-medium flex items-center gap-1">
                      {FIELD_LABELS[f.key] || f.key}
                      {flagged && <AlertTriangle className="size-3 text-amber-600 dark:text-amber-400" />}
                    </Label>
                    {f.kind === "date" && (
                      <Input
                        id={id}
                        type="date"
                        value={val ?? ""}
                        onChange={(e) => setReviewValues((s) => ({ ...s, [f.key]: e.target.value || null }))}
                        data-testid={`input-${f.key}`}
                      />
                    )}
                    {f.kind === "number" && (
                      <Input
                        id={id}
                        type="number"
                        step="any"
                        value={val ?? ""}
                        onChange={(e) => {
                          const n = e.target.value === "" ? null : Number(e.target.value);
                          setReviewValues((s) => ({ ...s, [f.key]: Number.isFinite(n as number) ? n : null }));
                        }}
                        data-testid={`input-${f.key}`}
                      />
                    )}
                    {f.kind === "text" && (
                      <Textarea
                        id={id}
                        rows={2}
                        value={val ?? ""}
                        onChange={(e) => setReviewValues((s) => ({ ...s, [f.key]: e.target.value || null }))}
                        data-testid={`input-${f.key}`}
                      />
                    )}
                    {f.kind === "select-sex" && (
                      <Select
                        value={val ?? ""}
                        onValueChange={(v) => setReviewValues((s) => ({ ...s, [f.key]: v || null }))}
                      >
                        <SelectTrigger aria-label="Unit" id={id} data-testid={`input-${f.key}`}>
                          <SelectValue placeholder="Select…" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="male">Male</SelectItem>
                          <SelectItem value="female">Female</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button onClick={onSaveDraft} disabled={confirmMut.isPending} className="gap-2" data-testid="button-confirm">
                {confirmMut.isPending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                {confirmMut.isPending ? "Saving…" : "Confirm & save"}
              </Button>
              <Button
                variant="ghost"
                onClick={() => { setDraftReport(null); setReviewValues({}); }}
                disabled={confirmMut.isPending}
                data-testid="button-discard-draft"
              >
                Discard
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* History */}
      <Card data-testid="card-history">
        <CardContent className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-base font-semibold">History</div>
              <div className="text-xs text-muted-foreground">Past uploads — confirmed values are already feeding your engines.</div>
            </div>
          </div>
          {reportsQ.isLoading ? (
            <div className="space-y-2"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
          ) : (reportsQ.data && reportsQ.data.length > 0) ? (
            <ul className="divide-y divide-border">
              {reportsQ.data.map((r) => (
                <HistoryRow
                  key={r.id}
                  report={r}
                  apiBase={apiBase}
                  onResume={() => {
                    setDraftReport(r);
                    setReviewValues({ ...(r.parsedValues ?? {}) });
                  }}
                  onDelete={() => deleteMut.mutate(r.id)}
                />
              ))}
            </ul>
          ) : (
            <div className="text-sm text-muted-foreground py-6 text-center" data-testid="text-empty-history">
              No uploads yet. Drop a report above to get started.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function HistoryRow({
  report, apiBase, onResume, onDelete,
}: {
  report: LabReport;
  apiBase: string;
  onResume: () => void;
  onDelete: () => void;
}) {
  const meta = TYPE_META[report.type as LabType];
  const Icon = meta?.icon || FileText;
  const summary: LabChangeSummary["items"] | undefined = report.changeSummary?.items;
  const parsed: LabParsedValues = report.parsedValues ?? {};
  const fields = FIELDS_BY_TYPE[report.type as LabType] || [];
  const [expanded, setExpanded] = useState(false);
  const [viewing, setViewing] = useState(false);

  // We strip fileDataUrl from the list response to keep payloads small.
  // When the user clicks "View file" we fetch the detail row to get the
  // base64 data URL and hand it directly to a new tab — browsers render
  // PDFs and supported image MIMEs natively, no document.write/innerHTML
  // (which would be an HTML-injection sink for the filename) needed.
  const onViewFile = async () => {
    if (viewing) return;
    setViewing(true);
    try {
      const res = await fetch(`${apiBase}/${report.id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load file");
      const detail = await res.json();
      const url: string | undefined = detail?.fileDataUrl;
      if (!url) throw new Error("No file on record");
      const w = window.open(url, "_blank", "noopener,noreferrer");
      if (!w) window.location.href = url;
    } finally {
      setViewing(false);
    }
  };

  return (
    <li className="py-3" data-testid={`row-report-${report.id}`}>
      <div className="flex items-start gap-3">
        <div className={`shrink-0 inline-flex items-center justify-center rounded-md p-1.5 ${meta?.color || "bg-muted"}`}>
          <Icon className="size-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="font-medium text-sm">{meta?.label || report.type}</div>
            <Badge variant={report.status === "confirmed" ? "default" : "secondary"} className="text-[10px]">
              {report.status === "confirmed" ? "Confirmed" : "Draft"}
            </Badge>
            {report.testDate && <span className="text-xs text-muted-foreground">· {report.testDate}</span>}
          </div>
          <div className="text-xs text-muted-foreground truncate">{report.fileName}</div>
          {report.status === "confirmed" && summary && summary.length > 0 && (
            <ul className="mt-1.5 space-y-0.5">
              {summary.slice(0, 4).map((s, i) => (
                <li key={i} className="text-xs text-muted-foreground" data-testid={`text-change-${report.id}-${i}`}>
                  · {s.label}: {fmt(s.from)} <span aria-hidden>→</span> <span className="text-foreground font-medium">{fmt(s.to)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setExpanded((e) => !e)}
            data-testid={`button-expand-${report.id}`}
            aria-expanded={expanded}
          >
            {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            <span className="sr-only">Toggle parsed values</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onViewFile}
            disabled={viewing}
            data-testid={`button-view-file-${report.id}`}
            title="Open the original report"
          >
            {viewing ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}
            <span className="sr-only">View file</span>
          </Button>
          {report.status !== "confirmed" && (
            <Button size="sm" variant="outline" onClick={onResume} data-testid={`button-resume-${report.id}`}>Resume</Button>
          )}
          <Button aria-label="Delete" size="icon" variant="ghost" onClick={() => { if (confirm("Delete this lab upload? Downstream records (body comp, VO₂ test, biomarker panel) will be kept.")) onDelete(); }} data-testid={`button-delete-${report.id}`}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 ml-9 rounded-md border border-border bg-muted/40 p-3" data-testid={`panel-parsed-${report.id}`}>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Parsed values</div>
          {fields.length === 0 ? (
            <div className="text-xs text-muted-foreground">No fields recorded.</div>
          ) : (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
              {fields.map((f) => (
                <div key={f.key} className="flex items-baseline justify-between gap-3 text-xs">
                  <dt className="text-muted-foreground truncate">{FIELD_LABELS[f.key] || f.key}</dt>
                  <dd className="font-medium tabular-nums" data-testid={`text-parsed-${report.id}-${f.key}`}>{fmt(parsed[f.key])}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </li>
  );
}

// Strip empty-string / undefined values, but keep explicit nulls so the
// server preserves the user's intent to leave a field blank.
function cleanReviewValues(values: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined) continue;
    if (typeof v === "string" && v.trim() === "") continue;
    out[k] = v;
  }
  return out;
}

function fmt(v: any): string {
  if (v == null) return "—";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  return String(v);
}
