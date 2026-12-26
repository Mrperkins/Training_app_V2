// Voice/cue settings sheet shared by AI Video Coach and assessment screens.
// Toggles mute + per-channel cues, picks voice/speed, and lets the user
// edit, mute or add cue lines for the current context.

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger, SheetFooter } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Volume2, VolumeX, Settings2, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useUpdateVoicePrefs } from "@/lib/cue-engine";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { CueLibraryEntry, CueOverride, CueVoicePrefs, CueChannel } from "@shared/schema";

// OpenAI TTS voice catalog (gpt-4o-mini-tts). We expose all six options
// so users can match the cadence/tone they want; defaults to "nova".
const VOICE_OPTIONS = [
  { id: "alloy",   label: "Alloy — neutral, balanced" },
  { id: "ash",     label: "Ash — warm, clear" },
  { id: "ballad",  label: "Ballad — soft, encouraging" },
  { id: "coral",   label: "Coral — upbeat, friendly" },
  { id: "echo",    label: "Echo — measured, steady" },
  { id: "fable",   label: "Fable — bright, expressive" },
  { id: "nova",    label: "Nova — calm, focused (default)" },
  { id: "onyx",    label: "Onyx — deep, grounded" },
  { id: "sage",    label: "Sage — gentle, instructive" },
  { id: "shimmer", label: "Shimmer — energetic, vivid" },
];

interface VoiceSettingsSheetProps {
  // The cue contexts active on this screen. The library editor only shows
  // cues from these contexts to keep the UI focused on what's playing now.
  contextKeys: string[];
  // Optional human label for the page, e.g. "NASM OPT" or "Squat" — used
  // in the sheet header.
  pageLabel?: string;
  // Render-prop trigger so callers can theme the open button. Defaults
  // to a small icon button.
  trigger?: React.ReactNode;
}

interface CuesResponse {
  entries: CueLibraryEntry[];
  overrides: CueOverride[];
  coachOverrides: CueOverride[];
}

export function VoiceSettingsSheet({ contextKeys, pageLabel, trigger }: VoiceSettingsSheetProps) {
  const [open, setOpen] = useState(false);
  const sortedKeys = useMemo(() => [...contextKeys].sort(), [contextKeys.join("|")]);

  const prefsQuery = useQuery<CueVoicePrefs>({
    queryKey: ["/api/voice-prefs"],
    enabled: open,
  });
  const updatePrefs = useUpdateVoicePrefs();

  const cuesQuery = useQuery<CuesResponse>({
    queryKey: ["/api/cues", { context: sortedKeys }],
    queryFn: async () => {
      const params = new URLSearchParams();
      for (const k of sortedKeys) params.append("context", k);
      const res = await fetch(`/api/cues?${params.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("cues fetch failed");
      return res.json();
    },
    enabled: open && sortedKeys.length > 0,
  });

  const prefs = prefsQuery.data;
  const muted = prefs && !prefs.enabled;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger ?? (
          <Button variant="ghost" size="icon" data-testid="button-voice-settings-open"
                  aria-label="Voice cue settings">
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </Button>
        )}
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Settings2 className="h-4 w-4" />
            Voice cues{pageLabel ? ` — ${pageLabel}` : ""}
          </SheetTitle>
          <SheetDescription>
            Pick your voice, mute kinds you don&apos;t want, and personalise the lines this screen
            speaks.
          </SheetDescription>
        </SheetHeader>

        {!prefs ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
        ) : (
          <div className="space-y-6 py-4">
            {/* Master + per-kind toggles */}
            <section className="space-y-3">
              <ToggleRow
                label="Voice on"
                description="Master switch for every audio cue."
                checked={prefs.enabled}
                onChange={(v) => updatePrefs.mutate({ enabled: v })}
                testId="switch-voice-enabled"
              />
              <Separator />
              <ToggleRow
                label="AI tips (setup, form, motivation)"
                description="Coach voice for setup, form reminders, and pep talk."
                checked={prefs.aiTipEnabled}
                disabled={!prefs.enabled}
                onChange={(v) => updatePrefs.mutate({ aiTipEnabled: v })}
                testId="switch-voice-ai-tip"
              />
              <ToggleRow
                label="Form reminders"
                checked={prefs.formRemindersEnabled}
                disabled={!prefs.enabled}
                onChange={(v) => updatePrefs.mutate({ formRemindersEnabled: v })}
                testId="switch-voice-form"
              />
              <ToggleRow
                label="Motivational lines"
                checked={prefs.motivationalEnabled}
                disabled={!prefs.enabled}
                onChange={(v) => updatePrefs.mutate({ motivationalEnabled: v })}
                testId="switch-voice-motivational"
              />
              <ToggleRow
                label="Rep counts"
                checked={prefs.repCountsEnabled}
                disabled={!prefs.enabled}
                onChange={(v) => updatePrefs.mutate({ repCountsEnabled: v })}
                testId="switch-voice-rep-count"
              />
              <ToggleRow
                label="Countdowns (3, 2, 1…)"
                checked={prefs.countdownEnabled}
                disabled={!prefs.enabled}
                onChange={(v) => updatePrefs.mutate({ countdownEnabled: v })}
                testId="switch-voice-countdown"
              />
            </section>

            {/* Task #421 — Tactical Audio (during-set, hands-free). */}
            <Separator />
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-medium">Tactical Audio</h4>
                <Badge variant="outline" className="font-normal">During sets</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Spoken velocity and form callouts while you&apos;re lifting — designed for Bluetooth
                headphones with the screen off.
              </p>
              <ToggleRow
                label="Tactical audio"
                description="Master switch for in-set velocity + form callouts."
                checked={prefs.tacticalAudioEnabled}
                disabled={!prefs.enabled}
                onChange={(v) => updatePrefs.mutate({ tacticalAudioEnabled: v })}
                testId="switch-tactical-enabled"
              />
              <ToggleRow
                label="Per-rep bar speed"
                description="Speak velocity (m/s) after every rep."
                checked={prefs.velocityCalloutsEnabled}
                disabled={!prefs.enabled || !prefs.tacticalAudioEnabled}
                onChange={(v) => updatePrefs.mutate({ velocityCalloutsEnabled: v })}
                testId="switch-tactical-velocity"
              />
              <ToggleRow
                label="Post-set summary"
                description="Brief recap (reps, avg velocity, worst fault)."
                checked={prefs.postSetSummaryEnabled}
                disabled={!prefs.enabled || !prefs.tacticalAudioEnabled}
                onChange={(v) => updatePrefs.mutate({ postSetSummaryEnabled: v })}
                testId="switch-tactical-summary"
              />
              <div className="space-y-2">
                <Label className="text-sm">Verbosity</Label>
                <Select
                  value={prefs.tacticalVerbosity}
                  onValueChange={(v) => updatePrefs.mutate({ tacticalVerbosity: v })}
                  disabled={!prefs.enabled || !prefs.tacticalAudioEnabled}
                >
                  <SelectTrigger aria-label="How much it says" data-testid="select-tactical-verbosity">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minimal" data-testid="option-tactical-verbosity-minimal">
                      Minimal — numbers only ("0.62")
                    </SelectItem>
                    <SelectItem value="standard" data-testid="option-tactical-verbosity-standard">
                      Standard — number + label
                    </SelectItem>
                    <SelectItem value="verbose" data-testid="option-tactical-verbosity-verbose">
                      Verbose — full sentences
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </section>

            {/* Voice + speed */}
            <section className="space-y-3">
              <h4 className="text-sm font-medium">Voice</h4>
              <Select value={prefs.voice} onValueChange={(v) => updatePrefs.mutate({ voice: v })}>
                <SelectTrigger aria-label="Voice" data-testid="select-voice-name">
                  <SelectValue placeholder="Pick a voice" />
                </SelectTrigger>
                <SelectContent>
                  {VOICE_OPTIONS.map((v) => (
                    <SelectItem key={v.id} value={v.id} data-testid={`option-voice-${v.id}`}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span>Speed</span>
                  <span className="tabular-nums text-muted-foreground" data-testid="text-voice-speed">
                    {prefs.speed.toFixed(2)}×
                  </span>
                </div>
                <Slider
                  min={0.7} max={1.3} step={0.05}
                  value={[prefs.speed]}
                  onValueChange={([v]) => updatePrefs.mutate({ speed: v })}
                  data-testid="slider-voice-speed"
                />
              </div>
            </section>

            <Separator />

            {/* Cue library editor */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-medium">Cue library</h4>
                <Badge variant="outline" className="font-normal">
                  {cuesQuery.data?.entries.length ?? 0} default lines
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Edit any line to personalise the wording, or mute lines you don&apos;t want.
              </p>
              {cuesQuery.isLoading ? (
                <div className="text-sm text-muted-foreground">Loading library…</div>
              ) : (
                <CueList
                  entries={cuesQuery.data?.entries ?? []}
                  userOverrides={cuesQuery.data?.overrides ?? []}
                  coachOverrides={cuesQuery.data?.coachOverrides ?? []}
                />
              )}
            </section>
          </div>
        )}

        <SheetFooter />
      </SheetContent>
    </Sheet>
  );
}

function ToggleRow({
  label, description, checked, onChange, disabled, testId,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  testId: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex-1">
        <div className="text-sm font-medium">{label}</div>
        {description ? <div className="text-xs text-muted-foreground">{description}</div> : null}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-label={label}
        data-testid={testId}
      />
    </div>
  );
}

// ---------- Cue line list + editor -------------------------------------------------------------

function CueList({
  entries, userOverrides, coachOverrides,
}: {
  entries: CueLibraryEntry[];
  userOverrides: CueOverride[];
  coachOverrides: CueOverride[];
}) {
  // Build a flat list of "slots" so editing keeps the UI stable. A slot
  // is identified by (contextKey|trigger|sequence). We render system
  // entries plus any coach-or-user-authored slots that don't yet have a
  // system row (custom additions).
  const userSlot = new Map(userOverrides.map((o) => [`${o.contextKey}|${o.trigger}|${o.sequence}`, o]));
  const coachSlot = new Map(coachOverrides.map((o) => [`${o.contextKey}|${o.trigger}|${o.sequence}`, o]));
  const seen = new Set<string>();
  const slots: Array<{
    contextKey: string; trigger: string; sequence: number;
    base?: CueLibraryEntry; coach?: CueOverride; user?: CueOverride;
  }> = [];
  for (const e of entries) {
    const k = `${e.contextKey}|${e.trigger}|${e.sequence}`;
    seen.add(k);
    slots.push({
      contextKey: e.contextKey, trigger: e.trigger, sequence: e.sequence,
      base: e, coach: coachSlot.get(k), user: userSlot.get(k),
    });
  }
  for (const o of [...coachOverrides, ...userOverrides]) {
    const k = `${o.contextKey}|${o.trigger}|${o.sequence}`;
    if (seen.has(k)) continue;
    seen.add(k);
    slots.push({
      contextKey: o.contextKey, trigger: o.trigger, sequence: o.sequence,
      coach: coachSlot.get(k), user: userSlot.get(k),
    });
  }
  // Group by context → trigger so the UI shows clean section headers.
  const grouped = new Map<string, typeof slots>();
  for (const s of slots) {
    const arr = grouped.get(s.contextKey) ?? [];
    arr.push(s);
    grouped.set(s.contextKey, arr);
  }
  return (
    <div className="space-y-4">
      {[...grouped.entries()].map(([ctx, list]) => (
        <div key={ctx} className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            {labelForContext(ctx)}
          </div>
          {list.sort(triggerSort).map((s) => (
            <CueLineEditor key={`${s.contextKey}|${s.trigger}|${s.sequence}`} slot={s} />
          ))}
          <AddCustomCueRow
            contextKey={ctx}
            existingSlots={list.map((s) => ({ trigger: s.trigger, sequence: s.sequence }))}
          />
        </div>
      ))}
    </div>
  );
}

// Lets the user author a brand-new cue line for the current context — e.g.
// add their own motivational line for "Squat" without touching coach defaults.
// We pick the next free `sequence` for the chosen trigger so the new row
// slots in after the existing ones rather than overwriting them.
function AddCustomCueRow({
  contextKey, existingSlots,
}: {
  contextKey: string;
  existingSlots: Array<{ trigger: string; sequence: number }>;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState<string>("motivational");
  const [channel, setChannel] = useState<CueChannel>("ai");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  const reset = () => { setText(""); setOpen(false); };

  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    setSaving(true);
    try {
      const sequence = existingSlots
        .filter((s) => s.trigger === trigger)
        .reduce((max, s) => Math.max(max, s.sequence), -1) + 1;
      await apiRequest("POST", "/api/cues/user", {
        contextKey,
        trigger,
        sequence,
        parentEntryId: null,
        text: t,
        channel,
        enabled: true,
        cueKey: null,
      });
      await queryClient.invalidateQueries({ queryKey: ["/api/cues"] });
      reset();
    } catch (e: any) {
      toast({ title: "Could not add cue", description: e?.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen(true)}
        className="text-muted-foreground hover:text-foreground"
        data-testid={`button-cue-add-${contextKey}`}
      >
        <Plus className="h-3 w-3 mr-1" /> Add your own line
      </Button>
    );
  }

  return (
    <div className="rounded-md border bg-card/50 p-3 space-y-2"
         data-testid={`row-cue-add-${contextKey}`}>
      <div className="flex items-center gap-2">
        <Label className="text-xs">When:</Label>
        <Select value={trigger} onValueChange={setTrigger}>
          <SelectTrigger aria-label="Add cue" className="h-8 text-xs flex-1"
                         data-testid={`select-cue-add-trigger-${contextKey}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="setup">On setup</SelectItem>
            <SelectItem value="start">On start</SelectItem>
            <SelectItem value="motivational">Motivational</SelectItem>
            <SelectItem value="form-reminder">Form reminder</SelectItem>
            <SelectItem value="rest-end">When rest ends</SelectItem>
            <SelectItem value="complete">On complete</SelectItem>
          </SelectContent>
        </Select>
        <Select value={channel} onValueChange={(v) => setChannel(v as CueChannel)}>
          <SelectTrigger aria-label="Cue channel" className="h-8 text-xs w-28"
                         data-testid={`select-cue-add-channel-${contextKey}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ai">AI voice</SelectItem>
            <SelectItem value="browser">Browser</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        placeholder="Say this exactly…"
        data-testid={`input-cue-add-text-${contextKey}`}
      />
      <div className="flex items-center gap-2 justify-end">
        <Button variant="ghost" size="sm" onClick={reset}>Cancel</Button>
        <Button size="sm" onClick={submit} disabled={saving || !text.trim()}
                data-testid={`button-cue-add-save-${contextKey}`}>
          Add cue
        </Button>
      </div>
    </div>
  );
}

function labelForContext(key: string): string {
  if (key.startsWith("exercise:")) return key.replace("exercise:", "").replace(/-/g, " ");
  if (key.startsWith("assessment:fms:")) return `FMS — ${key.split(":").pop()}`;
  if (key === "assessment:nasm_opt") return "NASM OPT scan";
  if (key === "assessment:fms") return "FMS — overall";
  if (key === "assessment:y_balance") return "Y-Balance";
  if (key === "assessment:rom") return "Range of motion";
  return key;
}

function triggerSort(
  a: { trigger: string; sequence: number },
  b: { trigger: string; sequence: number },
): number {
  // Stable, human-readable order: setup → start → step:n → rep → final-rep
  // → compensation → motivational → complete → outro.
  const order = (t: string): number => {
    if (t === "setup") return 0;
    if (t === "intro") return 1;
    if (t === "start") return 2;
    if (t.startsWith("step:")) return 3;
    if (t === "rep") return 4;
    if (t === "final-rep") return 5;
    if (t.startsWith("compensation:")) return 6;
    if (t === "motivational") return 7;
    if (t === "rest-end") return 8;
    if (t === "complete") return 9;
    if (t === "outro") return 10;
    return 11;
  };
  const oa = order(a.trigger), ob = order(b.trigger);
  if (oa !== ob) return oa - ob;
  return a.sequence - b.sequence;
}

function CueLineEditor({
  slot,
}: {
  slot: {
    contextKey: string; trigger: string; sequence: number;
    base?: CueLibraryEntry; coach?: CueOverride; user?: CueOverride;
  };
}) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const baselineText = slot.user?.text ?? slot.coach?.text ?? slot.base?.text ?? "";
  const baselineEnabled = slot.user?.enabled ?? slot.coach?.enabled ?? slot.base?.enabled ?? true;
  const baselineChannel = (slot.user?.channel ?? slot.coach?.channel ?? slot.base?.channel ?? "browser") as CueChannel;
  const [draft, setDraft] = useState(baselineText);

  const persist = async (patch: { text?: string | null; enabled?: boolean; channel?: CueChannel | null }) => {
    try {
      await apiRequest("POST", "/api/cues/user", {
        contextKey: slot.contextKey,
        trigger: slot.trigger,
        sequence: slot.sequence,
        parentEntryId: slot.base?.id ?? null,
        text: patch.text === undefined ? slot.user?.text ?? null : patch.text,
        channel: patch.channel === undefined ? slot.user?.channel ?? null : patch.channel,
        enabled: patch.enabled === undefined ? baselineEnabled : patch.enabled,
        cueKey: slot.base?.cueKey ?? slot.user?.cueKey ?? null,
      });
      await queryClient.invalidateQueries({ queryKey: ["/api/cues"] });
      setEditing(false);
    } catch (e: any) {
      toast({ title: "Could not save cue", description: e?.message, variant: "destructive" });
    }
  };

  const reset = async () => {
    if (!slot.user) { setEditing(false); return; }
    try {
      await apiRequest("DELETE", `/api/cues/user/${slot.user.id}`);
      await queryClient.invalidateQueries({ queryKey: ["/api/cues"] });
      setEditing(false);
    } catch (e: any) {
      toast({ title: "Could not reset cue", description: e?.message, variant: "destructive" });
    }
  };

  return (
    <div className="rounded-md border bg-card/50 p-3 space-y-2"
         data-testid={`row-cue-${slot.contextKey}-${slot.trigger}-${slot.sequence}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" className="font-mono text-[10px]">{slot.trigger}</Badge>
          {baselineChannel === "ai" ? <Badge variant="outline">AI voice</Badge> : <Badge variant="outline">Browser</Badge>}
          {slot.coach ? <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300">Coach</Badge> : null}
          {slot.user ? <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">You</Badge> : null}
        </div>
        <div className="flex items-center gap-1">
          <Switch aria-label="Cue on"
            checked={baselineEnabled}
            onCheckedChange={(v) => persist({ enabled: v })}
            data-testid={`switch-cue-enabled-${slot.contextKey}-${slot.trigger}-${slot.sequence}`}
          />
        </div>
      </div>
      {editing ? (
        <div className="space-y-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            data-testid={`input-cue-text-${slot.contextKey}-${slot.trigger}-${slot.sequence}`}
          />
          <div className="flex items-center gap-2 justify-end">
            {slot.user ? (
              <Button variant="ghost" size="sm" onClick={reset}
                      data-testid={`button-cue-reset-${slot.contextKey}-${slot.trigger}-${slot.sequence}`}>
                <RotateCcw className="h-3 w-3 mr-1" />Reset
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={() => { setEditing(false); setDraft(baselineText); }}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => persist({ text: draft })}
                    data-testid={`button-cue-save-${slot.contextKey}-${slot.trigger}-${slot.sequence}`}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => { setDraft(baselineText); setEditing(true); }}
          className="block w-full text-left text-sm hover:underline focus:outline-none focus:ring-2 focus:ring-ring rounded"
          data-testid={`button-cue-edit-${slot.contextKey}-${slot.trigger}-${slot.sequence}`}
        >
          <span className={baselineEnabled ? "" : "line-through text-muted-foreground"}>
            {baselineText || <span className="italic text-muted-foreground">No text</span>}
          </span>
        </button>
      )}
    </div>
  );
}
