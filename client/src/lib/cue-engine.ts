// Audio cue engine for AI Video Coach + camera-based assessments.
// Loads the merged catalog (system→coach→user) for the given context
// keys, resolves a runtime trigger to a line, and plays it on the
// appropriate channel (browser SpeechSynthesis for instant cues,
// cached OpenAI TTS for tone-sensitive lines). Honours per-user voice
// prefs and debounces repeats. React glue is in `useVoiceCues`.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "./queryClient";
import type {
  CueLibraryEntry, CueOverride, CueChannel, CueVoicePrefs,
} from "@shared/schema";

// ---------- Types -----------------------------------------------------------------------------

export type CueTriggerString = string; // "setup" | "start" | "rep" | "compensation:<k>" | "step:<n>" | …

// Channel kinds the engine can mute independently. These map to the boolean
// fields on `cueVoicePrefs` so the same toggles drive both. Maintained
// separately from CueChannel because some kinds (rep counts vs motivational)
// share a channel ("browser") but are gated by different switches.
export type CueKind =
  | "rep-count"           // "1, 2, 3" during a set
  | "countdown"           // "3, 2, 1"
  | "form-reminder"       // compensation cues
  | "motivational"        // generic encouragement
  | "ai-tip"              // setup/start/complete from coach voice
  | "system";             // always plays unless master mute

export interface PlayOptions {
  // Override the channel resolved from the cue catalog (e.g. force browser
  // for an emergency stop announcement).
  forceChannel?: CueChannel;
  // Substitution map — engine replaces ${key} in cue text with vars[key].
  vars?: Record<string, string | number>;
  // CueKind for prefs gating. Defaults to a sensible value derived from
  // the trigger when not supplied.
  kind?: CueKind;
  // Bypass the per-trigger debounce window (default 6s).
  immediate?: boolean;
  // Cancel anything currently playing before this line.
  preempt?: boolean;
}

export interface MergedCue {
  contextKey: string;
  trigger: string;
  sequence: number;
  text: string;
  channel: CueChannel;
  enabled: boolean;
  cueKey: string | null;
  // The catalog row that contributed this resolved value (system entry
  // unless an override won).
  source: "system" | "coach" | "user";
}

interface CueCatalog {
  // Map: `${contextKey}|${trigger}` → ordered enabled lines.
  byTrigger: Map<string, MergedCue[]>;
  contexts: string[];
}

// ---------- Helpers ---------------------------------------------------------------------------

function buildCatalog(
  contextKeys: string[],
  entries: CueLibraryEntry[],
  userOverrides: CueOverride[],
  coachOverrides: CueOverride[],
): CueCatalog {
  // Slot key uniquely identifies a cue position within a context.
  const slot = (c: { contextKey: string; trigger: string; sequence: number }) =>
    `${c.contextKey}|${c.trigger}|${c.sequence}`;
  const triggerKey = (c: { contextKey: string; trigger: string }) =>
    `${c.contextKey}|${c.trigger}`;

  // Start with system entries.
  const merged = new Map<string, MergedCue>();
  for (const e of entries) {
    merged.set(slot(e), {
      contextKey: e.contextKey,
      trigger: e.trigger,
      sequence: e.sequence,
      text: e.text,
      channel: e.channel,
      enabled: e.enabled,
      cueKey: e.cueKey,
      source: "system",
    });
  }
  // Apply coach overrides (more general). Sort so coach-wide rows
  // (clientUserId IS NULL) are applied first and per-client coach rows
  // override them at the same slot. Without this, the merge winner
  // depends on database return order which is not deterministic.
  const sortedCoach = [...coachOverrides].sort((a, b) => {
    const aWide = a.clientUserId == null ? 0 : 1;
    const bWide = b.clientUserId == null ? 0 : 1;
    if (aWide !== bWide) return aWide - bWide;
    return a.id - b.id;
  });
  for (const o of sortedCoach) {
    const key = slot(o);
    const existing = merged.get(key);
    const text = o.text ?? existing?.text ?? "";
    const channel = (o.channel ?? existing?.channel ?? "browser") as CueChannel;
    if (!text) {
      // No text and no parent → nothing to play; still respect enabled flag.
      merged.set(key, {
        contextKey: o.contextKey,
        trigger: o.trigger,
        sequence: o.sequence,
        text,
        channel,
        enabled: o.enabled,
        cueKey: o.cueKey ?? existing?.cueKey ?? null,
        source: "coach",
      });
      continue;
    }
    merged.set(key, {
      contextKey: o.contextKey,
      trigger: o.trigger,
      sequence: o.sequence,
      text,
      channel,
      enabled: o.enabled,
      cueKey: o.cueKey ?? existing?.cueKey ?? null,
      source: "coach",
    });
  }
  // User overrides win last.
  for (const o of userOverrides) {
    const key = slot(o);
    const existing = merged.get(key);
    const text = o.text ?? existing?.text ?? "";
    const channel = (o.channel ?? existing?.channel ?? "browser") as CueChannel;
    merged.set(key, {
      contextKey: o.contextKey,
      trigger: o.trigger,
      sequence: o.sequence,
      text,
      channel,
      enabled: o.enabled,
      cueKey: o.cueKey ?? existing?.cueKey ?? null,
      source: "user",
    });
  }
  // Bucket into trigger arrays, sorted by sequence, dropping disabled/empty.
  const byTrigger = new Map<string, MergedCue[]>();
  for (const cue of merged.values()) {
    if (!cue.enabled || !cue.text) continue;
    const key = triggerKey(cue);
    const arr = byTrigger.get(key) ?? [];
    arr.push(cue);
    byTrigger.set(key, arr);
  }
  for (const arr of byTrigger.values()) arr.sort((a, b) => a.sequence - b.sequence);
  return { byTrigger, contexts: contextKeys };
}

function interpolate(text: string, vars: Record<string, string | number> | undefined): string {
  if (!vars) return text;
  return text.replace(/\$\{(\w+)\}/g, (_m, k) => String(vars[k] ?? ""));
}

// Default kind heuristic derived from trigger name. Kept here so callers
// don't have to specify `kind:` every time.
function defaultKindFor(trigger: string): CueKind {
  if (trigger === "rep" || trigger === "final-rep") return "rep-count";
  if (trigger.startsWith("compensation:")) return "form-reminder";
  if (trigger === "motivational") return "motivational";
  if (trigger === "setup" || trigger === "start" || trigger === "complete"
      || trigger === "rest-end" || trigger === "intro" || trigger === "outro"
      || trigger.startsWith("step:")) return "ai-tip";
  return "system";
}

function kindAllowed(kind: CueKind, prefs: CueVoicePrefs): boolean {
  if (!prefs.enabled) return false;
  switch (kind) {
    case "rep-count":     return prefs.repCountsEnabled;
    case "countdown":     return prefs.countdownEnabled;
    case "form-reminder": return prefs.formRemindersEnabled;
    case "motivational":  return prefs.motivationalEnabled;
    case "ai-tip":        return prefs.aiTipEnabled;
    case "system":        return true;
  }
}

// ---------- Browser TTS singleton ------------------------------------------------------------

let cachedBrowserVoices: SpeechSynthesisVoice[] | null = null;
function getBrowserVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  if (cachedBrowserVoices && cachedBrowserVoices.length > 0) return cachedBrowserVoices;
  cachedBrowserVoices = window.speechSynthesis.getVoices();
  return cachedBrowserVoices;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  // Voices populate asynchronously on Chrome.
  window.speechSynthesis.onvoiceschanged = () => {
    cachedBrowserVoices = window.speechSynthesis.getVoices();
  };
}

export function pickBrowserVoice(prefName: string): SpeechSynthesisVoice | null {
  const voices = getBrowserVoices();
  if (voices.length === 0) return null;
  // First try exact name match (lets users align with their AI voice).
  const exact = voices.find((v) => v.name.toLowerCase().includes(prefName.toLowerCase()));
  if (exact) return exact;
  // Prefer en-US default.
  return voices.find((v) => v.default && v.lang.startsWith("en"))
      ?? voices.find((v) => v.lang.startsWith("en"))
      ?? voices[0];
}

// ---------- AI audio fetch + cache -----------------------------------------------------------

const audioObjectUrlCache = new Map<string, string>(); // text|voice|speed → blob: url

async function fetchAiAudioUrl(text: string, voice: string, speed: number): Promise<string> {
  const cacheKey = `${text}|${voice}|${speed.toFixed(2)}`;
  const existing = audioObjectUrlCache.get(cacheKey);
  if (existing) return existing;
  const res = await apiRequest("POST", "/api/cues/tts", { text, voice, speed });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  audioObjectUrlCache.set(cacheKey, url);
  return url;
}

// ---------- Imperative engine ----------------------------------------------------------------

export interface CueEngine {
  catalog: CueCatalog | null;
  prefs: CueVoicePrefs | null;
  loading: boolean;
  // Play the next cue for the given trigger (round-robins on subsequent calls).
  play: (trigger: CueTriggerString, opts?: PlayOptions) => Promise<void>;
  // Get the resolved next cue text without playing it (for previews/UI).
  peek: (trigger: CueTriggerString) => MergedCue | null;
  // Stop anything in flight (cancels both browser TTS and ai audio).
  stop: () => void;
}

interface UseVoiceCuesArgs {
  contextKeys: string[];
  // Forced disable (e.g. "video voice off" elsewhere on the page).
  enabled?: boolean;
}

export function useVoiceCues({ contextKeys, enabled = true }: UseVoiceCuesArgs): CueEngine {
  // Stable caller-supplied order (most-specific first) — drives playback
  // resolution. We re-derive it only when the joined identity changes so
  // hook deps stay shallow.
  const orderedKeys = useMemo(
    () => [...contextKeys],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contextKeys.join("|")],
  );
  // Separate sorted derivation used purely as the React Query cache key
  // so two callers asking for the same set in different order share cache.
  const cacheKey = useMemo(() => [...orderedKeys].sort(), [orderedKeys]);

  const cuesQuery = useQuery<{
    entries: CueLibraryEntry[];
    overrides: CueOverride[];
    coachOverrides: CueOverride[];
  }>({
    queryKey: ["/api/cues", { context: cacheKey }],
    queryFn: async () => {
      const params = new URLSearchParams();
      for (const k of cacheKey) params.append("context", k);
      const res = await fetch(`/api/cues?${params.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("cues fetch failed");
      return res.json();
    },
    enabled: cacheKey.length > 0,
    staleTime: 5 * 60_000,
  });

  const prefsQuery = useQuery<CueVoicePrefs>({
    queryKey: ["/api/voice-prefs"],
    staleTime: 5 * 60_000,
  });

  const catalog = useMemo(() => {
    if (!cuesQuery.data) return null;
    return buildCatalog(
      orderedKeys,
      cuesQuery.data.entries,
      cuesQuery.data.overrides,
      cuesQuery.data.coachOverrides,
    );
  }, [cuesQuery.data, orderedKeys]);

  // Engine state — round-robin index per trigger key, last-fired timestamps,
  // active audio handle for stop(), and a pointer to the prefs the most
  // recent play() saw (so handlers can read fresh values).
  const stateRef = useRef({
    rrIndex: new Map<string, number>(),
    lastFired: new Map<string, number>(),
    currentAudio: null as HTMLAudioElement | null,
    currentUtterance: null as SpeechSynthesisUtterance | null,
    // Promise chain — each play() awaits the prior so different triggers
    // (e.g. several NASM compensation cues fired in the same loop) don't
    // overlap. preempt:true clears the chain by calling stop() first.
    chain: Promise.resolve() as Promise<void>,
    enabled,
  });
  stateRef.current.enabled = enabled;

  const stop = useCallback(() => {
    const s = stateRef.current;
    if (s.currentAudio) {
      try { s.currentAudio.pause(); s.currentAudio.currentTime = 0; } catch {}
      s.currentAudio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    s.currentUtterance = null;
    s.chain = Promise.resolve();
  }, []);

  const peek = useCallback((trigger: CueTriggerString): MergedCue | null => {
    if (!catalog) return null;
    for (const ctx of catalog.contexts) {
      const arr = catalog.byTrigger.get(`${ctx}|${trigger}`);
      if (arr && arr.length > 0) {
        const idx = stateRef.current.rrIndex.get(`${ctx}|${trigger}`) ?? 0;
        return arr[idx % arr.length];
      }
    }
    return null;
  }, [catalog]);

  const play = useCallback(async (trigger: CueTriggerString, opts: PlayOptions = {}) => {
    if (!stateRef.current.enabled) return;
    const prefs = prefsQuery.data;
    if (!prefs) return; // not loaded yet — drop the cue rather than queue forever
    const kind = opts.kind ?? defaultKindFor(trigger);
    if (!kindAllowed(kind, prefs)) return;
    if (!catalog) return;

    // Pick the matching cue: walk contexts in priority order (most-specific
    // first, since we never re-sort them) and grab the next round-robin
    // entry. Fall back to "exercise:default" / catalog tail if nothing
    // direct matches.
    let chosen: MergedCue | null = null;
    let chosenKey = "";
    for (const ctx of catalog.contexts) {
      const k = `${ctx}|${trigger}`;
      const arr = catalog.byTrigger.get(k);
      if (arr && arr.length > 0) {
        const idx = stateRef.current.rrIndex.get(k) ?? 0;
        chosen = arr[idx % arr.length];
        chosenKey = k;
        stateRef.current.rrIndex.set(k, idx + 1);
        break;
      }
    }
    if (!chosen) return;

    // Per-trigger debounce — same trigger can't fire faster than 6s unless
    // the caller sets immediate=true. Rep counts are exempt because they
    // arrive at rep cadence which is already paced by the user.
    const now = Date.now();
    const debounceWindowMs = trigger === "rep" || trigger === "final-rep" ? 0 : 6_000;
    if (!opts.immediate && debounceWindowMs > 0) {
      const last = stateRef.current.lastFired.get(chosenKey) ?? 0;
      if (now - last < debounceWindowMs) return;
    }
    stateRef.current.lastFired.set(chosenKey, now);

    const channel = opts.forceChannel ?? chosen.channel;
    const text = interpolate(chosen.text, opts.vars);
    if (!text) return;
    if (opts.preempt) stop();

    // Chain the actual playback so concurrent play() calls serialize and
    // never overlap. Each task awaits its turn, then resolves once the
    // utterance finishes (or after a hard cap so a stuck SpeechSynthesis
    // can't wedge the chain).
    const task = stateRef.current.chain.then(async () => {
      if (channel === "ai") {
        try {
          const url = await fetchAiAudioUrl(text, prefs.voice, prefs.speed);
          await playAudioUntilDone(url);
        } catch (e) {
          // AI synth failed (offline, rate-limited) — fall back to browser TTS
          // so the user still hears something. Better mediocre than silent.
          // eslint-disable-next-line no-console
          console.warn("[cue-engine] AI synth failed, falling back to browser:", e);
          await playBrowserUntilDone(text, prefs);
        }
      } else {
        await playBrowserUntilDone(text, prefs);
      }
    }).catch(() => {/* never break the chain */});
    stateRef.current.chain = task;
    await task;
  }, [catalog, prefsQuery.data, stop]);

  const playAudioUntilDone = useCallback((url: string) => {
    return new Promise<void>((resolve) => {
      const audio = new Audio(url);
      audio.preload = "auto";
      stateRef.current.currentAudio = audio;
      const done = () => {
        if (stateRef.current.currentAudio === audio) stateRef.current.currentAudio = null;
        resolve();
      };
      audio.onended = done;
      audio.onerror = done;
      audio.play().catch(() => done());
      // Hard timeout (45s) so a stuck audio element can't deadlock the chain.
      setTimeout(done, 45_000);
    });
  }, []);

  const playBrowserUntilDone = useCallback((text: string, prefs: CueVoicePrefs) => {
    return new Promise<void>((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        resolve();
        return;
      }
      const u = new SpeechSynthesisUtterance(text);
      const v = pickBrowserVoice(prefs.voice);
      if (v) u.voice = v;
      u.rate = Math.max(0.5, Math.min(1.5, prefs.speed));
      u.pitch = 1.0;
      u.volume = 1.0;
      stateRef.current.currentUtterance = u;
      const done = () => {
        if (stateRef.current.currentUtterance === u) stateRef.current.currentUtterance = null;
        resolve();
      };
      u.onend = done;
      u.onerror = done;
      try { window.speechSynthesis.speak(u); } catch { done(); }
      // Hard timeout (45s) — SpeechSynthesis is known to silently drop
      // utterance end events on some browsers; don't deadlock the chain.
      setTimeout(done, 45_000);
    });
  }, []);

  // Cancel anything in-flight on unmount.
  useEffect(() => stop, [stop]);

  return {
    catalog,
    prefs: prefsQuery.data ?? null,
    loading: cuesQuery.isLoading || prefsQuery.isLoading,
    play,
    peek,
    stop,
  };
}

// ---------- Voice prefs mutation hook --------------------------------------------------------

export function useUpdateVoicePrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<CueVoicePrefs>) => {
      const res = await apiRequest("PATCH", "/api/voice-prefs", patch);
      return res.json() as Promise<CueVoicePrefs>;
    },
    onSuccess: (data) => {
      qc.setQueryData(["/api/voice-prefs"], data);
    },
  });
}

// Helpers for `assessment:` context resolution. Each assessment screen
// passes one or more keys, with the most-specific first so play() prefers
// per-pattern lines over the parent assessment's defaults.
export function fmsContextKeys(pattern?: string | null): string[] {
  return pattern
    ? [`assessment:fms:${pattern}`, "assessment:fms"]
    : ["assessment:fms"];
}

export function assessmentContextKeys(kind: "nasm_opt" | "fms" | "y_balance" | "rom"): string[] {
  return [`assessment:${kind}`];
}

// Map exercise names from the workout / video-coach config to library
// context keys. Names from configs come in many capitalisations; the
// library uses kebab-case ids so we normalise on the way in.
export function exerciseContextKeys(exerciseName?: string | null): string[] {
  if (!exerciseName) return ["exercise:default"];
  const normalized = exerciseName
    .toLowerCase().trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, "-");
  // Aliases — keeping the seed file lean by mapping common synonyms to a
  // canonical key. Order matters: more-specific keys first so the engine
  // prefers them when fetching.
  const aliasMap: Record<string, string[]> = {
    "back-squat": ["exercise:squat"],
    "front-squat": ["exercise:squat"],
    "goblet-squat": ["exercise:squat"],
    "barbell-squat": ["exercise:squat"],
    "bench": ["exercise:bench-press"],
    "dumbbell-bench-press": ["exercise:bench-press"],
    "incline-bench-press": ["exercise:bench-press"],
    "ohp": ["exercise:overhead-press"],
    "shoulder-press": ["exercise:overhead-press"],
    "press": ["exercise:overhead-press"],
    "romanian-deadlift": ["exercise:rdl"],
    "single-leg-rdl": ["exercise:rdl"],
    "conventional-deadlift": ["exercise:deadlift"],
    "sumo-deadlift": ["exercise:deadlift"],
    "trap-bar-deadlift": ["exercise:deadlift"],
    "barbell-row": ["exercise:row"],
    "dumbbell-row": ["exercise:row"],
    "seated-row": ["exercise:row"],
    "pull-up": ["exercise:pullup"],
    "chin-up": ["exercise:pullup"],
    "pullup": ["exercise:pullup"],
    "push-up": ["exercise:push-up"],
    "pushup": ["exercise:push-up"],
    "walking-lunge": ["exercise:lunge"],
    "reverse-lunge": ["exercise:lunge"],
    "forward-lunge": ["exercise:lunge"],
    "split-squat": ["exercise:split-squat"],
    "bulgarian-split-squat": ["exercise:bulgarian-split-squat"],
    "rear-foot-elevated-split-squat": ["exercise:bulgarian-split-squat"],
    "barbell-hip-thrust": ["exercise:hip-thrust"],
    "hip-thrust": ["exercise:hip-thrust"],
    "glute-bridge": ["exercise:glute-bridge"],
    "calf-raise": ["exercise:calf-raise"],
    "standing-calf-raise": ["exercise:calf-raise"],
    "seated-calf-raise": ["exercise:calf-raise"],
    "lateral-raise": ["exercise:lateral-raise"],
    "side-lateral-raise": ["exercise:lateral-raise"],
    "bicep-curl": ["exercise:curl"],
    "barbell-curl": ["exercise:curl"],
    "dumbbell-curl": ["exercise:curl"],
    "hammer-curl": ["exercise:curl"],
    "curl": ["exercise:curl"],
    "tricep-extension": ["exercise:triceps-extension"],
    "triceps-extension": ["exercise:triceps-extension"],
    "skullcrusher": ["exercise:triceps-extension"],
    "step-up": ["exercise:step-up"],
    "stepup": ["exercise:step-up"],
    "plank": ["exercise:plank"],
    "side-plank": ["exercise:plank"],
    "hanging-leg-raise": ["exercise:hanging-leg-raise"],
    "leg-raise": ["exercise:hanging-leg-raise"],
  };
  const keys = aliasMap[normalized] ?? [`exercise:${normalized}`];
  // Always fall back to the catch-all default at the tail so unknown
  // exercises still get rep counts + completion lines.
  return [...keys, "exercise:default"];
}
