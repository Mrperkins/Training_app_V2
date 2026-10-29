// Conversational Coach — service layer. Loads athlete context + chat history,
// calls Claude with the propose_action tool, and returns the reply plus any
// proposed (unexecuted) action. Writes are never performed here — the client
// confirms and calls the existing gated endpoints.

import Anthropic from "@anthropic-ai/sdk";
import { storage } from "./storage";
import {
  PROPOSE_ACTION_TOOL, TEAM_CHAT_TOOL_RULES, validateProposedAction,
  buildAnthropicMessages, buildToneModifier, type CoachAction,
} from "@shared/coach-agent";
import { buildTeamBrief, buildTeamSystemPrompt, routeSpecialist, TEAM_ROLES, type TeamRole } from "./team-brain";
import { normalizeTurns } from "@shared/team";

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
});

const COACH_MODEL = "claude-sonnet-4-6";

/** The shared team brief (memory, live signals, today's plan, team log). */
async function buildAthleteContext(userId: string): Promise<string> {
  const parts: string[] = [];
  try { parts.push(await buildTeamBrief(userId, { channel: "team" })); } catch { /* best-effort */ }
  try {
    const active = await storage.getActiveRehabProtocol(userId);
    if (active) parts.push(`- active_recovery_path: ${active.region} (${active.phase} phase)`);
  } catch { /* best-effort */ }
  return parts.filter(Boolean).join("\n");
}

export interface CoachAgentTurn {
  reply: string;
  action: CoachAction | null;
  /** True when the AI provider couldn't be reached (fallback text; not metered). */
  degraded?: boolean;
  /** Which team member led this reply. */
  specialist: TeamRole;
  specialistTitle: string;
}

// Optional per-turn "specialist" steer from the in-chat coach-hub chips. The
// coach stays ONE unified voice (see buildCoachSystemPrompt) — this just asks it
// to foreground a given area of its expertise for this reply, so tapping
// "Nutritionist" visibly makes the one brain wear that hat.
export const COACH_FOCUS_STEER: Record<string, string> = {
  trainer: "For this reply, foreground your strength & conditioning coaching expertise (training, load, technique).",
  head: "For this reply, foreground your strength & conditioning coaching expertise (training, load, technique).",
  nutrition: "For this reply, foreground your sports-dietitian expertise (fuelling, macros, food choices).",
  recovery: "For this reply, foreground your recovery-coach expertise (readiness, sleep, HRV, load management).",
  pt: "For this reply, foreground your physical-therapist expertise (pain, mobility, rehab), staying within non-clinical coaching bounds.",
  longevity: "For this reply, foreground your longevity/healthspan expertise (VO₂max, biomarkers, durability).",
};

/** Instructions seeded into a realtime (live voice) session so the spoken coach
 * stays on-persona and context-aware. Live mode reasons on the realtime audio
 * model, so plan-changing actions are deferred to the text chat (where Claude +
 * the propose_action tools + confirmation gating live). */
export async function buildRealtimeInstructions(userId: string): Promise<string> {
  const profile = await storage.getUserProfile(userId);
  const tone = buildToneModifier(profile?.motivationStyle, profile?.coachStyle);
  const ctx = await buildAthleteContext(userId);
  const brand = await import("./white-label").then((m) => m.teamBrandFor(userId)).catch(() => null);
  return [
    `You are the athlete's ${brand?.appName ?? "Aithōs"} coaching team on a live voice call — Head Coach, Nutritionist, Recovery Coach and Physical Therapist sharing one memory and one plan for today. Speak as one team, naturally and concisely, like a coach on the phone.`,
    brand?.coachName ? `You work alongside ${brand.coachName}, the athlete's human coach: support their program and suggest the athlete message ${brand.coachName} for anything that needs their call.` : "",
    tone,
    ctx ? `What you know about this athlete:\n${ctx}` : "",
    "You are not a licensed clinician: if they describe red-flag symptoms (chest pain, spreading numbness/weakness, loss of bladder/bowel control, severe night pain, or pain after trauma), tell them to stop and see a professional.",
    "If they want to actually change their program, goal, or nutrition, tell them to use the text chat — those changes are confirmed and applied there.",
  ].filter(Boolean).join("\n\n");
}

/** Run one turn of the conversation. Persists both the user message and the
 * assistant reply (with any proposed action). Returns the assistant turn. */
export async function runCoachAgentTurn(
  userId: string,
  userMessage: string,
  image?: string,
  mediaType?: string,
  focus?: string,
): Promise<CoachAgentTurn> {
  // The team decides who leads this reply (explicit chip wins, else topic).
  const specialist = routeSpecialist(userMessage || "", focus);

  // Persist the user's message first (with any attached image), tagged with
  // the specialist it was addressed to so the shared log reads naturally.
  await storage.addCoachAgentMessage({
    userId, role: "user", content: userMessage || (image ? "(image attached)" : ""),
    action: null, specialist,
    imageBase64: image ?? null,
    imageMediaType: image ? (mediaType ?? "image/jpeg") : null,
  });

  // Recent history (already chronological), mapped to Anthropic turns. We cap
  // to the last ~20 to bound tokens; only the newest image-bearing turn is sent
  // as multimodal content (buildAnthropicMessages handles that).
  const history = await storage.getCoachAgentMessages(userId, 20);
  // The thread also holds mirrored specialist-workspace turns and team
  // debriefs, so normalise it into strictly alternating model turns.
  const messages = normalizeTurns(buildAnthropicMessages(history) as any) as any;

  let system = await buildTeamSystemPrompt(userId, specialist, { channel: "team" });
  try {
    const active = await storage.getActiveRehabProtocol(userId);
    if (active) system += `\n- active_recovery_path: ${active.region} (${active.phase} phase)`;
  } catch { /* best-effort */ }
  system += `\n\n${TEAM_CHAT_TOOL_RULES}`;
  const steer = focus ? COACH_FOCUS_STEER[focus] : undefined;
  if (steer) system += `\n\n${steer}`;

  let reply = "";
  let action: CoachAction | null = null;
  let degraded = false;
  try {
    const resp = await anthropic.messages.create({
      model: COACH_MODEL,
      max_tokens: 700,
      system,
      tools: [PROPOSE_ACTION_TOOL as any],
      messages,
    });
    for (const block of resp.content) {
      if (block.type === "text") reply += block.text;
      else if (block.type === "tool_use" && block.name === "propose_action") {
        action = validateProposedAction(block.input);
      }
    }
    if (!reply.trim()) {
      reply = action
        ? `Here's what I'd suggest — confirm below and I'll set it up.`
        : `I'm here — tell me what you'd like to work on.`;
    }
  } catch (err) {
    console.error("[coach-agent] Claude call failed:", (err as Error).message);
    reply = "Your team couldn't be reached just now. Try again in a moment.";
    degraded = true;
  }

  await storage.addCoachAgentMessage({
    userId, role: "assistant", content: reply,
    action: action ? (action as unknown as Record<string, unknown>) : null,
    specialist,
  });
  return { reply, action, degraded, specialist, specialistTitle: TEAM_ROLES[specialist].title };
}
