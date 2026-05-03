// Task #421 — Tactical Audio Cues.
//
// Real-time event bus + priority scheduler that pushes pose/velocity
// events into hands-free spoken cues during an active set. The bus is
// transport-agnostic so a future visual/HUD channel can subscribe to
// the same stream.
//
// Design:
//   • Producers (pose loop, BarSpeedEstimator, doming detector) call
//     `emitTacticalEvent({ kind, ... })`. Events are pure data.
//   • The scheduler maintains a priority queue. At any time at most one
//     cue is being spoken; new high-priority events preempt low-priority
//     ones, never the reverse.
//   • A latency budget (default 400ms) drops stale rep/velocity events
//     so audio never falls behind reality. Safety-critical events
//     (form-fault) bypass the budget — they always speak, even if late.
//   • Audio session keepalive (silent looping <audio>) keeps the iOS /
//     Android browser audio session warm so a Bluetooth headset doesn't
//     stop playing when the screen locks.

import { useEffect, useRef } from "react";
import type { CueEngine } from "./cue-engine";
import { pickBrowserVoice } from "./cue-engine";
import type { CueVoicePrefs } from "@shared/schema";

// ---------- Event types ---------------------------------------------------

export type TacticalEventKind =
  | "rep-complete"
  | "form-fault"
  | "set-complete";

export interface RepCompleteEvent {
  kind: "rep-complete";
  /** Sequential rep number within the current set (1-indexed). */
  repNumber: number;
  /** Mean concentric velocity, m/s. */
  velocityMps?: number;
  /** Optional velocity drop (% from baseline). */
  velocityDropPct?: number;
  /** When the underlying physical event occurred (performance.now()). */
  occurredAt: number;
}

export interface FormFaultEvent {
  kind: "form-fault";
  /** Short machine label, e.g. "knees-in", "depth", "bar-path", "doming". */
  fault: string;
  /** Athlete-facing one-liner the scheduler can pass to TTS. */
  message: string;
  /** "warn" speaks calmly; "stop" preempts everything and bypasses budget. */
  severity: "warn" | "stop";
  occurredAt: number;
}

export interface SetCompleteEvent {
  kind: "set-complete";
  reps: number;
  /** Average mean concentric velocity over the set, m/s. */
  avgVelocityMps?: number;
  /** Worst form fault label observed during the set, if any. */
  worstFault?: string | null;
  occurredAt: number;
}

export type TacticalEvent = RepCompleteEvent | FormFaultEvent | SetCompleteEvent;

// ---------- Tiny event bus ------------------------------------------------

type Listener = (e: TacticalEvent) => void;
const listeners = new Set<Listener>();

export function subscribeTacticalEvents(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function emitTacticalEvent(event: TacticalEvent): void {
  listeners.forEach((fn) => {
    try { fn(event); } catch { /* swallow — one bad subscriber must not break others */ }
  });
}

// ---------- Priority + scheduler -----------------------------------------

// Higher number = higher priority. Form-stop preempts everything; warn
// preempts rep counts; rep counts preempt velocity callouts; summaries
// run at the lowest priority (only when nothing else is queued).
export const PRIORITIES = {
  formStop: 100,
  formWarn: 80,
  repCount: 50,
  velocity: 40,
  summary: 20,
} as const;

export const DEFAULT_LATENCY_BUDGET_MS = 400;

interface QueueItem {
  /** Speaker invoked when this item gets the floor. Returns when speech ends. */
  speak: () => Promise<void>;
  priority: number;
  enqueuedAt: number;
  /** When the underlying physical event occurred. Drives the latency drop. */
  occurredAt: number;
  /** Skip the latency-budget drop (form faults always speak). */
  bypassBudget: boolean;
  /** Telemetry tag — surfaced in dropped/spoken counters. */
  label: string;
}

export interface SchedulerTelemetry {
  spoken: number;
  droppedStale: number;
  preempted: number;
  byLabel: Record<string, { spoken: number; dropped: number }>;
}

export class TacticalCueScheduler {
  private queue: QueueItem[] = [];
  private current: QueueItem | null = null;
  private currentAbort: (() => void) | null = null;
  private telemetry: SchedulerTelemetry = {
    spoken: 0, droppedStale: 0, preempted: 0, byLabel: {},
  };
  private budgetMs: number;

  constructor(opts: { latencyBudgetMs?: number } = {}) {
    this.budgetMs = opts.latencyBudgetMs ?? DEFAULT_LATENCY_BUDGET_MS;
  }

  /** Enqueue a cue. If higher priority than `current`, preempt it. */
  enqueue(item: Omit<QueueItem, "enqueuedAt">): void {
    const full: QueueItem = { ...item, enqueuedAt: performance.now() };
    if (!this.telemetry.byLabel[full.label]) {
      this.telemetry.byLabel[full.label] = { spoken: 0, dropped: 0 };
    }
    if (this.current && full.priority > this.current.priority) {
      this.telemetry.preempted += 1;
      // True preemption — cancel any in-flight browser-TTS utterance so
      // the higher-priority safety cue speaks immediately rather than
      // waiting for the current cue to finish.
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      }
      this.currentAbort?.();
      // Push the new item to the front; current speaker will resolve and
      // drainNext picks it up.
      this.queue.unshift(full);
    } else {
      this.queue.push(full);
      this.queue.sort((a, b) => b.priority - a.priority || a.enqueuedAt - b.enqueuedAt);
    }
    void this.drainNext();
  }

  private async drainNext(): Promise<void> {
    if (this.current) return; // already speaking
    while (this.queue.length > 0) {
      const next = this.queue.shift()!;
      const age = performance.now() - next.occurredAt;
      if (!next.bypassBudget && age > this.budgetMs) {
        this.telemetry.droppedStale += 1;
        this.telemetry.byLabel[next.label].dropped += 1;
        continue;
      }
      this.current = next;
      let aborted = false;
      this.currentAbort = () => { aborted = true; };
      try {
        await next.speak();
        if (!aborted) {
          this.telemetry.spoken += 1;
          this.telemetry.byLabel[next.label].spoken += 1;
        }
      } catch {
        // ignore — keep draining
      }
      this.current = null;
      this.currentAbort = null;
    }
  }

  /** Snapshot for logging / set summary. */
  getTelemetry(): SchedulerTelemetry {
    return {
      spoken: this.telemetry.spoken,
      droppedStale: this.telemetry.droppedStale,
      preempted: this.telemetry.preempted,
      byLabel: { ...this.telemetry.byLabel },
    };
  }

  resetTelemetry(): void {
    this.telemetry = { spoken: 0, droppedStale: 0, preempted: 0, byLabel: {} };
  }

  clear(): void {
    this.queue = [];
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
    this.currentAbort?.();
    this.current = null;
    this.currentAbort = null;
  }
}

// ---------- Spoken-text formatters ---------------------------------------

export type Verbosity = "minimal" | "standard" | "verbose";

export function formatVelocityCue(v: number, verbosity: Verbosity): string {
  const rounded = v.toFixed(2);
  if (verbosity === "minimal") return rounded;
  if (verbosity === "standard") return `${rounded} meters per second`;
  return `Bar speed ${rounded} meters per second`;
}

export function formatRepCountCue(n: number, verbosity: Verbosity): string {
  if (verbosity === "minimal") return String(n);
  return `Rep ${n}`;
}

export function formatSetSummary(e: SetCompleteEvent, verbosity: Verbosity): string {
  const parts: string[] = [];
  if (verbosity === "verbose") {
    parts.push(`Set complete. ${e.reps} reps`);
  } else {
    parts.push(`${e.reps} reps`);
  }
  if (e.avgVelocityMps !== undefined && e.avgVelocityMps > 0) {
    parts.push(`average ${e.avgVelocityMps.toFixed(2)}`);
  }
  if (e.worstFault) {
    parts.push(verbosity === "verbose" ? `watch your ${e.worstFault}` : e.worstFault);
  }
  return parts.join(", ");
}

// ---------- Audio session keepalive (mobile background audio) -------------

// Many mobile browsers (Safari, some Chrome builds) will stop the
// SpeechSynthesis / Audio output a few seconds after the screen locks
// unless an active audio session is held. Looping a tiny silent <audio>
// keeps the session alive so Bluetooth headsets don't stutter.

let keepaliveAudio: HTMLAudioElement | null = null;
let keepaliveRefs = 0;

// 1s of stereo PCM silence packaged as a data: URI WAV. Tiny enough to
// inline; loops continuously so the audio output stream stays open.
const SILENT_WAV_DATA_URL =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

export function acquireAudioKeepalive(): void {
  if (typeof window === "undefined") return;
  keepaliveRefs += 1;
  if (keepaliveAudio) return;
  try {
    const a = new Audio(SILENT_WAV_DATA_URL);
    a.loop = true;
    a.volume = 0.001;
    a.preload = "auto";
    // play() may reject when the page hasn't had a user gesture yet —
    // we simply retry on the next acquire.
    void a.play().catch(() => {});
    keepaliveAudio = a;
  } catch {
    // ignore — keepalive is best-effort.
  }
}

export function releaseAudioKeepalive(): void {
  keepaliveRefs = Math.max(0, keepaliveRefs - 1);
  if (keepaliveRefs > 0) return;
  if (keepaliveAudio) {
    try { keepaliveAudio.pause(); keepaliveAudio.src = ""; } catch {}
    keepaliveAudio = null;
  }
}

// ---------- React hook: wire bus → scheduler → CueEngine ------------------

export interface UseTacticalAudioArgs {
  cues: CueEngine;
  /** When false, the hook installs no listeners — disables tactical audio. */
  active: boolean;
}

/**
 * Wires the tactical event bus to the supplied CueEngine. The hook reads
 * the user's CueVoicePrefs to decide which cue kinds to speak, applies
 * the verbosity setting, and routes everything through a single
 * scheduler so cues never overlap.
 */
export function useTacticalAudio({ cues, active }: UseTacticalAudioArgs): {
  scheduler: TacticalCueScheduler;
} {
  const schedRef = useRef<TacticalCueScheduler | null>(null);
  if (!schedRef.current) schedRef.current = new TacticalCueScheduler();

  // Keep the latest cue engine + prefs in a ref so the bus listener
  // (installed once) always reads fresh values.
  const cuesRef = useRef(cues);
  useEffect(() => { cuesRef.current = cues; }, [cues]);

  // Keep the keepalive ref-counted by the user's master switch, not
  // just by `active`. When tactical audio is off there's no reason to
  // hold a silent looping audio element open.
  const keepaliveActive = active && !!cues.prefs?.tacticalAudioEnabled;
  useEffect(() => {
    if (!keepaliveActive) return;
    acquireAudioKeepalive();
    return () => { releaseAudioKeepalive(); };
  }, [keepaliveActive]);

  useEffect(() => {
    if (!active) return;
    const sched = schedRef.current!;
    const off = subscribeTacticalEvents((event) => {
      const prefs: CueVoicePrefs | null = cuesRef.current.prefs;
      if (!prefs || !prefs.enabled || !prefs.tacticalAudioEnabled) return;
      const verbosity = (prefs.tacticalVerbosity ?? "standard") as Verbosity;

      if (event.kind === "rep-complete") {
        // Rep count cue (always part of the rep event).
        if (prefs.repCountsEnabled) {
          const text = formatRepCountCue(event.repNumber, verbosity);
          sched.enqueue({
            label: "rep-count",
            priority: PRIORITIES.repCount,
            occurredAt: event.occurredAt,
            bypassBudget: false,
            speak: () => speakInline(cuesRef.current, text),
          });
        }
        // Velocity callout, if we have a velocity number.
        if (prefs.velocityCalloutsEnabled && typeof event.velocityMps === "number" && event.velocityMps > 0) {
          const text = formatVelocityCue(event.velocityMps, verbosity);
          sched.enqueue({
            label: "velocity",
            priority: PRIORITIES.velocity,
            occurredAt: event.occurredAt,
            bypassBudget: false,
            speak: () => speakInline(cuesRef.current, text),
          });
        }
        return;
      }

      if (event.kind === "form-fault") {
        if (!prefs.formRemindersEnabled) return;
        sched.enqueue({
          label: `form-${event.fault}`,
          priority: event.severity === "stop" ? PRIORITIES.formStop : PRIORITIES.formWarn,
          occurredAt: event.occurredAt,
          // Safety cues bypass the latency budget — speak even if late.
          bypassBudget: true,
          speak: () => speakInline(cuesRef.current, event.message),
        });
        return;
      }

      if (event.kind === "set-complete") {
        if (!prefs.postSetSummaryEnabled) return;
        const text = formatSetSummary(event, verbosity);
        sched.enqueue({
          label: "set-summary",
          priority: PRIORITIES.summary,
          occurredAt: event.occurredAt,
          bypassBudget: true, // summary is post-set; no real-time deadline
          speak: () => speakInline(cuesRef.current, text),
        });
        const tel = sched.getTelemetry();
        // Lightweight telemetry — visible in the workout console for QA.
        // Cheap; a future task can ship this to /api/telemetry.
        // eslint-disable-next-line no-console
        console.info("[tactical-audio] set telemetry", tel);
        sched.resetTelemetry();
      }
    });

    return () => {
      off();
      sched.clear();
    };
  }, [active]);

  return { scheduler: schedRef.current };
}

// Speak an arbitrary line through the engine's browser-TTS path. We use
// the browser channel so latency is sub-100ms (no network round-trip),
// which matters for tactical cues. We wire this through the cue engine
// so it serializes against any catalog-driven cues already in flight.
async function speakInline(engine: CueEngine, text: string): Promise<void> {
  if (!text) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const prefs = engine.prefs;
  await new Promise<void>((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = prefs ? Math.max(0.5, Math.min(1.5, prefs.speed)) : 1.0;
    u.pitch = 1.0;
    u.volume = 1.0;
    // Reuse the user's selected voice from prefs (same voice the cue
    // engine uses for browser-channel cues). Falls back to the system
    // default English voice when no match is available.
    if (prefs?.voice) {
      const matched = pickBrowserVoice(prefs.voice);
      if (matched) {
        u.voice = matched;
        u.lang = matched.lang;
      }
    }
    const done = () => resolve();
    u.onend = done;
    u.onerror = done;
    try { window.speechSynthesis.speak(u); } catch { done(); }
    setTimeout(done, 8_000); // hard cap so a stuck utterance can't wedge the queue
  });
}
