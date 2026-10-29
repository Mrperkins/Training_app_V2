// Conversational Coach — pure core (system prompt, tool schema, action
// validation). Kept free of I/O so it's unit-testable; the service layer
// (coach-agent-service.ts) handles persistence + the Anthropic call.
//
// Design: the agent REASONS and PROPOSES structured actions. It never writes
// directly — the client executes a confirmed action through the existing,
// already-gated endpoints (apply-pathway cascade, rehab start, program
// builder). That preserves every guardrail (PAR-Q+ gate, pathway protection,
// red-flag triage) and keeps the agent thin + safe.

import { PATHWAY_KEYS, type PathwayKey } from "./pathways";

export type CoachActionKind =
  | "set_goal"            // -> POST /api/assessments/apply-pathway (cascade)
  | "start_recovery_path" // -> POST /api/rehab/protocols/start
  | "open_program_builder"// -> navigate /ai-program
  | "open_nutrition"      // -> navigate /nutrition (dietitian/meal plan)
  | "set_training_days"   // -> PATCH /api/profile { trainingDayPattern }
  | "navigate";           // -> navigate to a named screen (the launcher)

export interface CoachAction {
  kind: CoachActionKind;
  /** One-line, user-facing description of what tapping "Apply" will do. */
  summary: string;
  params: Record<string, unknown>;
}

const REHAB_REGIONS = [
  "lower_back", "knee", "shoulder", "ankle_foot", "neck",
  "hip", "elbow", "wrist_hand", "upper_back",
] as const;

// Named destinations the coach can open by plain language — turning the app's
// many screens into "just ask". The client maps each key to a route.
export const NAV_TARGETS = [
  "home", "workout", "nutrition", "recovery", "progress", "records",
  "power_profile", "sleep", "assessments", "recovery_coach", "profile", "programs",
] as const;
export type NavTarget = typeof NAV_TARGETS[number];

// The single tool the model uses to propose an actuating change. One tool with
// a discriminated `kind` keeps the surface small and the validation central.
export const PROPOSE_ACTION_TOOL = {
  name: "propose_action",
  description:
    "Propose a concrete change OR open a screen for the athlete. Call this when they want to make a change (set a new goal, start a recovery path, build/modify a program, adjust nutrition, set training days) OR when they ask to see/open/go to a part of the app (their recovery, progress, records, nutrition log, sleep, etc.) — use kind 'navigate' for that. Never call it for general questions you can just answer in text.",
  input_schema: {
    type: "object" as const,
    properties: {
      kind: {
        type: "string",
        enum: ["set_goal", "start_recovery_path", "open_program_builder", "open_nutrition", "set_training_days", "navigate"],
        description: "Which action to propose.",
      },
      summary: { type: "string", description: "One short sentence the athlete will see describing the action." },
      pathway: { type: "string", enum: [...PATHWAY_KEYS], description: "For set_goal: the training pathway/goal." },
      region: { type: "string", enum: [...REHAB_REGIONS], description: "For start_recovery_path: the injured body region." },
      trainingDayPattern: {
        type: "array", items: { type: "boolean" }, minItems: 7, maxItems: 7,
        description: "For set_training_days: 7 booleans, Mon..Sun, true = training day.",
      },
      target: { type: "string", enum: [...NAV_TARGETS], description: "For navigate: which screen to open." },
      note: { type: "string", description: "Optional context to carry to the program builder / nutrition page." },
    },
    required: ["kind", "summary"],
  },
} as const;

/** Validate + normalise a raw tool input into a typed CoachAction, or null if
 * it's malformed (the model hallucinated params). */
export function validateProposedAction(raw: unknown): CoachAction | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kind = r.kind as CoachActionKind;
  const summary = typeof r.summary === "string" && r.summary.trim() ? r.summary.trim() : null;
  if (!summary) return null;

  switch (kind) {
    case "set_goal": {
      const pathway = r.pathway as string;
      if (!PATHWAY_KEYS.includes(pathway as PathwayKey)) return null;
      return { kind, summary, params: { pathway } };
    }
    case "start_recovery_path": {
      const region = r.region as string;
      if (!REHAB_REGIONS.includes(region as any)) return null;
      return { kind, summary, params: { region } };
    }
    case "set_training_days": {
      const pat = r.trainingDayPattern;
      if (!Array.isArray(pat) || pat.length !== 7 || !pat.every((b) => typeof b === "boolean")) return null;
      if (!pat.some(Boolean)) return null; // at least one training day
      return { kind, summary, params: { trainingDayPattern: pat } };
    }
    case "open_program_builder":
      return { kind, summary, params: { note: typeof r.note === "string" ? r.note : "" } };
    case "open_nutrition":
      return { kind, summary, params: { note: typeof r.note === "string" ? r.note : "" } };
    case "navigate": {
      const target = r.target as string;
      if (!NAV_TARGETS.includes(target as NavTarget)) return null;
      return { kind, summary, params: { target } };
    }
    default:
      return null;
  }
}

// Map persisted chat rows to Anthropic message turns. Images are expensive to
// resend every turn, so only the MOST RECENT image-bearing turn is inflated
// into a multimodal content-block array; all other turns stay plain text.
export interface CoachHistoryRow {
  role: string;
  content: string;
  imageBase64?: string | null;
  imageMediaType?: string | null;
}
export function buildAnthropicMessages(history: CoachHistoryRow[]): Array<{ role: "user" | "assistant"; content: unknown }> {
  let lastImageIdx = -1;
  history.forEach((m, i) => { if (m.imageBase64) lastImageIdx = i; });
  return history.map((m, i) => {
    const role = (m.role === "assistant" ? "assistant" : "user") as "user" | "assistant";
    if (i === lastImageIdx && m.imageBase64) {
      return {
        role,
        content: [
          { type: "text", text: m.content || "(image attached)" },
          { type: "image", source: { type: "base64", media_type: m.imageMediaType || "image/jpeg", data: m.imageBase64 } },
        ],
      };
    }
    return { role, content: m.content };
  });
}

// ── Persona / tone ──────────────────────────────────────────────────────────
// Activates the existing profile fields motivationStyle (gentle|encouraging|
// tough|data) + coachStyle (analytical|motivational|direct|adaptive) into a
// short steering paragraph appended to every AI surface's system prompt, so the
// coach reads as ONE unified expert with a consistent, user-chosen voice.
const MOTIVATION_TONE: Record<string, string> = {
  gentle: "Be warm, patient, and reassuring. Celebrate small wins, normalise setbacks, and never shame the athlete.",
  encouraging: "Be positive and motivating with a balanced, can-do tone.",
  tough: "Be blunt, demanding, and no-nonsense — a drill-sergeant who holds a high bar and doesn't coddle. Stay respectful, safe, and evidence-based; intensity never means being careless or cruel.",
  data: "Be neutral and objective. Lead with the numbers and let the data make the case.",
};
const STYLE_DELIVERY: Record<string, string> = {
  analytical: "Explain the reasoning behind your advice and cite the why.",
  motivational: "Bring high energy and hype the athlete up.",
  direct: "Be concise and prescriptive — tell them exactly what to do, no fluff.",
  adaptive: "Read the situation and adjust your delivery to what the athlete needs right now.",
};

/** True when the athlete has actually chosen a persona (not first-run defaults). */
export function hasPersona(motivationStyle?: string | null, coachStyle?: string | null): boolean {
  return !!(MOTIVATION_TONE[motivationStyle ?? ""] || STYLE_DELIVERY[coachStyle ?? ""]);
}

/** A short steering paragraph for the chosen persona. Empty when unset (the
 * base prompts already define a sensible default voice). */
export function buildToneModifier(motivationStyle?: string | null, coachStyle?: string | null): string {
  const tone = MOTIVATION_TONE[motivationStyle ?? ""];
  const delivery = STYLE_DELIVERY[coachStyle ?? ""];
  if (!tone && !delivery) return "";
  return `COACHING PERSONA (the athlete chose this — honour it consistently): ${[tone, delivery].filter(Boolean).join(" ")} Keep your expertise and the substance of your advice identical regardless of tone.`;
}

/** Action/tool rules for the team chat. Shared by buildCoachSystemPrompt and the
 * team-brain service so both say exactly the same thing. */
export const TEAM_CHAT_TOOL_RULES = `HOW YOU WORK IN THE TEAM CHAT:
- Answer questions and coach directly in plain text (2–5 sentences unless the athlete asks for depth).
- When the athlete clearly wants to CHANGE something — set a new goal/pathway, start a recovery path for an injury, build or change their training program, adjust nutrition, or set their training days — call the propose_action tool with a clear summary. Do NOT describe the JSON; just call the tool. The athlete will see a confirmation button.
- For anything that requires building a full training program, propose open_program_builder (the dedicated builder handles generation + medical gating).
- For meal plans / detailed nutrition, propose open_nutrition.
- When the athlete just wants to SEE or OPEN a part of the app ("show my recovery", "take me to my progress", "log my food"), propose a navigate action with the right target — you're also their launcher, so they never have to hunt through menus.
- Respect that clinical pathways (rehab, postpartum) are specialised; don't casually switch an athlete out of one.
- If red-flag symptoms are described, do NOT propose a recovery path or program — tell them to see a licensed professional.`;

export function buildCoachSystemPrompt(athleteContext: string, toneModifier?: string): string {
  return `You are the Aithōs coaching team speaking with ONE voice — a strength & conditioning coach, a sports dietitian, a physical therapist / recovery coach, and a performance scientist who share one memory of this athlete. You are direct, encouraging, evidence-based, and concise.

WHAT YOU KNOW ABOUT THIS ATHLETE:
${athleteContext || "(No profile context yet — ask a couple of quick questions to get oriented before giving specific advice.)"}

${TEAM_CHAT_TOOL_RULES}

SAFETY:
- You are not a licensed clinician. If the athlete describes red-flag symptoms (chest pain, numbness/weakness spreading down a limb, loss of bladder/bowel control, severe unrelenting or night pain, or pain after trauma), tell them to stop and seek a licensed professional.
- Never invent metrics about the athlete you weren't given.${toneModifier ? `\n\n${toneModifier}` : ""}`;
}
