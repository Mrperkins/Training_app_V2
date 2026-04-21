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

const STEPS = ["Source", "Mapping", "Translate", "Schedule", "Status"] as const;

function defaultGroupTimes(): Record<"A" | "B" | "C", string> {
  // Spec staggered defaults — Wave A is "now" (immediate canaries),
  // Wave B is +2 days, Wave C is +4 days.
  const now = Date.now();
  // datetime-local input expects local-time string; correct for tz offset.
  const fmt = (ms: number) => {
    const d = new Date(now + ms);
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tz).toISOString().slice(0, 16);
  };
  return {
    A: fmt(60 * 1000),                          // ~now
    B: fmt(2 * 24 * 60 * 60 * 1000),           // +2d
    C: fmt(4 * 24 * 60 * 60 * 1000),           // +4d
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
              {stepIdx === 2 && <TranslateStep detail={detail.data} onBack={() => setStepIdx(1)} onNext={() => setStepIdx(3)} />}
              {stepIdx === 3 && <ScheduleStep detail={detail.data} onBack={() => setStepIdx(2)} onNext={() => setStepIdx(4)} />}
              {stepIdx === 4 && <StatusStep detail={detail.data} onClose={() => setActiveId(null)} />}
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
            Next: Translate <ArrowRight className="h-4 w-4 ml-2" />
          </Button>
        </div>
      </CardContent>
    </Card>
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
    <Card data-testid="card-translate">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" /> Step 3 of 5 — Translate historical programs (optional)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Rows with historical workout notes can be converted into structured VOLT programs and attached to each client on activation. Skip this step if your import has none.
        </p>

        <Card className="border-border/30 bg-muted/20" data-testid="card-paste-historical">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-primary" /> Paste notes for one client
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-[10px] text-muted-foreground">
              Have program notes in a Doc, email, or training journal? Paste them here and we'll translate them into a structured VOLT program for that client.
            </p>
            <select
              className="w-full text-xs bg-background border border-border/40 rounded px-2 py-1.5"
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
              data-testid="input-paste-historical"
            />
            <Button
              size="sm"
              onClick={() => pasteHistorical.mutate()}
              disabled={pasteHistorical.isPending || !pasteRowId || !pasteText.trim()}
              data-testid="button-attach-paste"
            >
              {pasteHistorical.isPending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 mr-1.5" />}
              Attach & translate
            </Button>
          </CardContent>
        </Card>

        {withProgram.length === 0 ? (
          <div className="rounded-lg border border-border/30 bg-muted/30 p-3 text-center" data-testid="text-no-historical">
            <p className="text-xs text-muted-foreground">No imported rows have historical program text. Use the paste box above to attach notes for individual clients, or move on.</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
              <div>
                <p className="text-xs font-bold" data-testid="text-translate-summary">{translated.length} of {withProgram.length} translated</p>
                <p className="text-[10px] text-muted-foreground">Across {candidates.length} mapped clients</p>
              </div>
              <Button size="sm" onClick={() => translateAll.mutate()} disabled={translateAll.isPending} data-testid="button-translate-all">
                {translateAll.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Sparkles className="h-3.5 w-3.5 mr-1.5" />}
                Translate all
              </Button>
            </div>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {withProgram.map((r) => {
                const isTranslated = !!(r as unknown as { translatedProgramJson?: unknown }).translatedProgramJson;
                return (
                  <div key={r.id} className="flex items-center gap-2 py-1.5 border-b border-border/20 last:border-0" data-testid={`row-translate-${r.id}`}>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{r.firstName || "—"} {r.lastName || ""}</p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {((r as unknown as { historicalProgram?: string | null }).historicalProgram || "").slice(0, 80)}
                      </p>
                    </div>
                    {isTranslated ? (
                      <Badge className="text-[9px] h-5 px-1.5 bg-green-500/20 text-green-400" data-testid={`badge-translated-${r.id}`}>
                        <CheckCircle2 className="h-2.5 w-2.5 mr-0.5" /> done
                      </Badge>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => translateOne.mutate(r.id)} disabled={translateOne.isPending} data-testid={`button-translate-${r.id}`}>
                        {translateOne.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="flex justify-between">
          <Button variant="outline" onClick={onBack} data-testid="button-step-translate-back"><ArrowLeft className="h-4 w-4 mr-2" /> Back</Button>
          <Button onClick={onNext} data-testid="button-step-translate-next">
            {withProgram.length === 0 ? "Skip" : "Next"}: Schedule <ArrowRight className="h-4 w-4 ml-2" />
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
    .replace(/\{url\}/g, "https://app.volt.fit/m/EXAMPLE"), [template, previewRow, detail.import.brandName]);

  return (
    <Card data-testid="card-schedule">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" /> Step 4 of 5 — Stagger your sends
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

        <Card className="border-border/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold">Per-client overrides</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 max-h-72 overflow-y-auto">
            <p className="text-[10px] text-muted-foreground">Leave on Auto to use the round-robin assignment, or pin a specific wave / skip a client.</p>
            {detail.rows.map((r) => (
              <div key={r.id} className="flex items-center gap-2 py-1 border-b border-border/20 last:border-0" data-testid={`row-override-${r.id}`}>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium truncate">{r.firstName || "—"} {r.lastName || ""}</p>
                  <p className="text-[10px] text-muted-foreground truncate">{r.phone || r.email || "no contact"}</p>
                </div>
                <select
                  className="text-[10px] bg-background border border-border/40 rounded px-1.5 py-1"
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
          </CardContent>
        </Card>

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

      {detail.rows.some((r) => !!(r as unknown as { previewBody?: string | null }).previewBody) && (
        <Card className="border-amber-500/30 bg-amber-500/5" data-testid="card-sms-preview-banner">
          <CardContent className="p-3 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="text-xs font-bold text-amber-400">SMS preview mode</p>
              <p className="text-[10px] text-muted-foreground">Twilio is not configured. Messages below are shown for you to copy-paste manually until you connect a sender.</p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold">Roster ({detail.rows.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 max-h-96 overflow-y-auto">
          {detail.rows.map((r) => {
            const previewBody = (r as unknown as { previewBody?: string | null }).previewBody ?? null;
            return (
              <div key={r.id} className="py-1.5 border-b border-border/20 last:border-0" data-testid={`row-status-${r.id}`}>
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{r.firstName || "—"} {r.lastName || ""}</p>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                      {r.phone && <span className="flex items-center gap-0.5"><PhoneIcon className="h-2.5 w-2.5" />{r.phone}</span>}
                      {r.email && <span className="flex items-center gap-0.5"><Mail className="h-2.5 w-2.5" />{r.email}</span>}
                    </div>
                  </div>
                  {r.group && <Badge variant="outline" className="text-[9px] h-4 px-1.5">{r.group}</Badge>}
                  <Badge className={`text-[9px] h-5 px-1.5 ${STATUS_COLOR[r.status] || ""}`}>{r.status}</Badge>
                  {r.smsError && <span title={r.smsError}><Eye className="h-3 w-3 text-red-400" /></span>}
                </div>
                {previewBody && (
                  <div className="mt-1.5 ml-1 rounded-md border border-amber-500/20 bg-amber-500/5 px-2 py-1.5 flex items-start gap-2" data-testid={`text-preview-body-${r.id}`}>
                    <Send className="h-3 w-3 text-amber-400 shrink-0 mt-0.5" />
                    <p className="text-[10px] text-amber-200 break-words flex-1">{previewBody}</p>
                    <Button size="sm" variant="ghost" className="h-5 px-1.5 text-[9px]" onClick={() => navigator.clipboard.writeText(previewBody)} data-testid={`button-copy-preview-${r.id}`}>copy</Button>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
