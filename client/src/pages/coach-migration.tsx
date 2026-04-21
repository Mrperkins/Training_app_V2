import { useState, useRef, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Upload, FileSpreadsheet, FileJson, Link2, Sparkles, CheckCircle2, AlertCircle,
  ArrowRight, ArrowLeft, Send, Loader2, Mail, Phone as PhoneIcon, Users, Trash2, Plus,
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

const STEPS = ["Source", "Mapping", "Schedule", "Status"] as const;

function defaultGroupTimes(): Record<"A" | "B" | "C", string> {
  const now = Date.now();
  const fmt = (ms: number) => new Date(now + ms).toISOString().slice(0, 16);
  return {
    A: fmt(60 * 60 * 1000),                // +1h
    B: fmt(24 * 60 * 60 * 1000),           // +1d
    C: fmt(3 * 24 * 60 * 60 * 1000),       // +3d
  };
}

const STATUS_COLOR: Record<string, string> = {
  pending: "bg-muted text-muted-foreground",
  scheduled: "bg-amber-500/15 text-amber-400",
  sending: "bg-blue-500/15 text-blue-400",
  sent: "bg-blue-500/20 text-blue-300",
  opened: "bg-purple-500/20 text-purple-300",
  activated: "bg-green-500/20 text-green-400",
  failed: "bg-red-500/20 text-red-400",
  skipped: "bg-muted text-muted-foreground",
};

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
    refetchInterval: stepIdx === 3 ? 5000 : false,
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
    <div className="max-w-2xl mx-auto px-4 pt-4 pb-24" data-testid="page-coach-migration">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight" data-testid="text-migration-title">Bulk Migration</h1>
          <p className="text-sm text-muted-foreground mt-1">Move your roster onto VOLT with AI-mapped imports and staggered SMS magic links.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setLocation("/coach/roster")} data-testid="button-back-roster">
          <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Roster
        </Button>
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
              {stepIdx === 2 && <ScheduleStep detail={detail.data} onBack={() => setStepIdx(1)} onNext={() => setStepIdx(3)} />}
              {stepIdx === 3 && <StatusStep detail={detail.data} onClose={() => setActiveId(null)} />}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Stepper({ steps, active }: { steps: readonly string[]; active: number }) {
  return (
    <div className="flex items-center gap-2" data-testid="stepper">
      {steps.map((s, i) => (
        <div key={s} className="flex items-center gap-2 flex-1">
          <div className={`flex items-center gap-2 ${i <= active ? "text-amber-400" : "text-muted-foreground"}`}>
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${i <= active ? "bg-amber-500 text-black" : "bg-muted"}`} data-testid={`step-${i}`}>
              {i < active ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
            </div>
            <span className="text-xs font-bold uppercase tracking-wider hidden sm:inline">{s}</span>
          </div>
          {i < steps.length - 1 && <div className={`flex-1 h-px ${i < active ? "bg-amber-500/40" : "bg-border/40"}`} />}
        </div>
      ))}
    </div>
  );
}

function ImportListView({
  imports, onOpen, onCreate, creating, onDelete,
}: { imports: ImportSummary[]; onOpen: (id: number) => void; onCreate: () => void; creating: boolean; onDelete: (id: number) => void }) {
  return (
    <div className="space-y-4">
      <Button onClick={onCreate} disabled={creating} className="w-full" data-testid="button-new-import">
        {creating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
        Start a new import
      </Button>
      {imports.length === 0 ? (
        <Card data-testid="card-no-imports">
          <CardContent className="p-8 text-center">
            <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium mb-1">No imports yet</p>
            <p className="text-xs text-muted-foreground">Upload a roster to start moving clients onto VOLT.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {imports.map((imp) => (
            <Card key={imp.id} className="hover-elevate cursor-pointer" onClick={() => onOpen(imp.id)} data-testid={`card-import-${imp.id}`}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{imp.fileName || "Untitled import"}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <Badge variant="outline" className="text-[9px] h-4 px-1.5">{imp.status}</Badge>
                    <span className="text-[10px] text-muted-foreground">{imp.totalRows} rows</span>
                  </div>
                </div>
                <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); onDelete(imp.id); }} data-testid={`button-delete-${imp.id}`}>
                  <Trash2 className="h-4 w-4 text-destructive/70" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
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
    <Card data-testid="card-source">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          <Upload className="h-4 w-4 text-primary" /> Step 1 — Choose your source
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => { fileRef.current && (fileRef.current.accept = ".csv"); fileRef.current?.click(); }} data-testid="button-source-csv">
            <FileJson className="h-4 w-4 mr-2" /> CSV
          </Button>
          <Button variant="outline" onClick={() => { fileRef.current && (fileRef.current.accept = ".xlsx,.xls"); fileRef.current?.click(); }} data-testid="button-source-xlsx">
            <FileSpreadsheet className="h-4 w-4 mr-2" /> XLSX
          </Button>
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
          <p className="text-xs font-medium text-muted-foreground">Or paste a Google Sheet share link (anyone with link can view):</p>
          <div className="flex gap-2">
            <Input
              value={sheetUrl}
              onChange={(e) => setSheetUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              data-testid="input-google-sheet"
            />
            <Button onClick={() => sheet.mutate(sheetUrl)} disabled={!sheetUrl || sheet.isPending} data-testid="button-import-sheet">
              {sheet.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {isUploaded && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
            <p className="text-xs font-bold text-amber-400 mb-1" data-testid="text-source-loaded">{detail.import.totalRows} rows loaded from {detail.import.fileName}</p>
            <p className="text-[10px] text-muted-foreground">Headers: {(detail.import.rawHeaders ?? []).join(", ")}</p>
          </div>
        )}

        <div className="flex justify-end">
          <Button disabled={!isUploaded || upload.isPending} onClick={onNext} data-testid="button-step1-next">
            Next: Map columns <ArrowRight className="h-4 w-4 ml-2" />
          </Button>
        </div>
      </CardContent>
    </Card>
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
    <Card data-testid="card-mapping">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" /> Step 2 — Map columns
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button variant="outline" className="w-full" onClick={() => autoMap.mutate()} disabled={autoMap.isPending} data-testid="button-auto-map">
          {autoMap.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
          Auto-map with AI
        </Button>
        <div className="space-y-2">
          {CANONICAL_FIELDS.map((f) => {
            const cur = mapping[f.key];
            const conf = cur?.confidence ?? 0;
            const confLabel = conf >= 0.85 ? "high" : conf >= 0.5 ? "med" : conf > 0 ? "low" : "none";
            const confColor = conf >= 0.85 ? "bg-green-500/20 text-green-400" : conf >= 0.5 ? "bg-amber-500/20 text-amber-400" : conf > 0 ? "bg-orange-500/20 text-orange-400" : "bg-muted text-muted-foreground";
            return (
              <div key={f.key} className="flex items-center gap-2" data-testid={`row-mapping-${f.key}`}>
                <div className="w-32 shrink-0">
                  <p className="text-xs font-medium">{f.label}{f.required && <span className="text-red-400 ml-0.5">*</span>}</p>
                </div>
                <Select value={cur?.sourceColumn ?? "__none__"} onValueChange={(v) => setField(f.key, v === "__none__" ? null : v)}>
                  <SelectTrigger className="flex-1 h-9 text-xs" data-testid={`select-mapping-${f.key}`}>
                    <SelectValue placeholder="(unmapped)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">(unmapped)</SelectItem>
                    {headers.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Badge className={`text-[9px] h-5 px-1.5 ${confColor}`} data-testid={`badge-confidence-${f.key}`}>{confLabel}</Badge>
              </div>
            );
          })}
        </div>
        {!requiredOk && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-2 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <p className="text-xs text-red-400">First Name and Phone are required to send magic-link SMS.</p>
          </div>
        )}
        <div className="flex justify-between">
          <Button variant="outline" onClick={onBack} data-testid="button-step2-back"><ArrowLeft className="h-4 w-4 mr-2" /> Back</Button>
          <Button onClick={() => save.mutate()} disabled={!requiredOk || save.isPending} data-testid="button-step2-next">
            {save.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            Next: Schedule <ArrowRight className="h-4 w-4 ml-2" />
          </Button>
        </div>
      </CardContent>
    </Card>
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

  const submit = useMutation({
    mutationFn: async () => apiRequest("POST", `/api/coach/imports/${importId}/schedule`, {
      template,
      groups: {
        A: { scheduledAt: new Date(groups.A).toISOString() },
        B: { scheduledAt: new Date(groups.B).toISOString() },
        C: { scheduledAt: new Date(groups.C).toISOString() },
      },
    }),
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
    .replace(/\{url\}/g, "https://app.volt.fit/m/EXAMPLE"), [template, previewRow, detail.import.brandName]);

  return (
    <Card data-testid="card-schedule">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" /> Step 3 — Stagger your sends
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">Rows are split into 3 waves so you can react to early replies before everyone gets pinged.</p>
        {(["A", "B", "C"] as const).map((g) => (
          <div key={g} className="flex items-center gap-2">
            <div className="w-12 shrink-0">
              <Badge variant="outline" className="text-xs font-bold">Wave {g}</Badge>
            </div>
            <Input
              type="datetime-local"
              value={groups[g]}
              onChange={(e) => setGroups((s) => ({ ...s, [g]: e.target.value }))}
              data-testid={`input-group-${g}`}
            />
          </div>
        ))}

        <div className="space-y-2">
          <p className="text-xs font-medium">SMS template (variables: {"{firstName} {brandName} {url}"})</p>
          <Textarea
            rows={3}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            data-testid="input-sms-template"
          />
          <div className="rounded-lg border border-border/30 bg-muted/30 p-3">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Preview</p>
            <p className="text-xs" data-testid="text-sms-preview">{previewBody}</p>
          </div>
        </div>

        <div className="flex justify-between">
          <Button variant="outline" onClick={onBack} data-testid="button-step3-back"><ArrowLeft className="h-4 w-4 mr-2" /> Back</Button>
          <Button onClick={() => submit.mutate()} disabled={submit.isPending} data-testid="button-step3-next">
            {submit.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
            Queue sends
          </Button>
        </div>
      </CardContent>
    </Card>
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
        {(["scheduled", "sent", "opened", "activated", "failed", "skipped"] as const).map((k) => (
          <Card key={k} data-testid={`card-stat-${k}`}>
            <CardContent className="p-3 text-center">
              <p className="text-2xl font-black tabular-nums" data-testid={`text-count-${k}`}>{counts[k] ?? 0}</p>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{k}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex justify-between">
        <Button variant="outline" size="sm" onClick={() => flush.mutate()} disabled={flush.isPending} data-testid="button-flush">
          {flush.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RotateCw className="h-4 w-4 mr-2" />}
          Flush due now
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose} data-testid="button-close-status">Done</Button>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Roster ({detail.rows.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 max-h-96 overflow-y-auto">
          {detail.rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2 py-1.5 border-b border-border/20 last:border-0" data-testid={`row-status-${r.id}`}>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium truncate">{r.firstName || "—"} {r.lastName || ""}</p>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  {r.phone && <span className="flex items-center gap-0.5"><PhoneIcon className="h-2.5 w-2.5" />{r.phone}</span>}
                  {r.email && <span className="flex items-center gap-0.5"><Mail className="h-2.5 w-2.5" />{r.email}</span>}
                </div>
              </div>
              {r.group && <Badge variant="outline" className="text-[9px] h-4 px-1.5">{r.group}</Badge>}
              <Badge className={`text-[9px] h-5 px-1.5 ${STATUS_COLOR[r.status] || ""}`}>{r.status}</Badge>
              {r.smsError && <Eye className="h-3 w-3 text-red-400" aria-label={r.smsError} />}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
