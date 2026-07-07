// Conversational Coach — service layer. Loads athlete context + chat history,
// calls Claude with the propose_action tool, and returns the reply plus any
// proposed (unexecuted) action. Writes are never performed here — the client
// confirms and calls the existing gated endpoints.

import Anthropic from "@anthropic-ai/sdk";
import { storage } from "./storage";
import { buildMemoryContext } from "./coaching-memory-service";
import {
  PROPOSE_ACTION_TOOL, buildCoachSystemPrompt, validateProposedAction,
  buildAnthropicMessages, buildToneModifier, type CoachAction,
} from "@shared/coach-agent";

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
});

const COACH_MODEL = "claude-sonnet-4-6";

/** Compose the athlete context block: coaching-memory + a couple of live signals. */
async function buildAthleteContext(userId: string): Promise<string> {
  const parts: string[] = [];
  try {
    const mem = await buildMemoryContext(userId);
    if (mem) parts.push(mem);
  } catch { /* best-effort */ }
  try {
    const profile = await storage.getUserProfile(userId);
    if (profile?.pathway) parts.push(`- current_pathway: ${profile.pathway}`);
    if (Array.isArray(profile?.trainingDayPattern)) {
      const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
      const on = (profile!.trainingDayPattern as boolean[]).map((b, i) => b ? days[i] : null).filter(Boolean);
      if (on.length) parts.push(`- training_days: ${on.join(", ")}`);
    }
  } catch { /* best-effort */ }
  try {
    const active = await storage.getActiveRehabProtocol(userId);
    if (active) parts.push(`- active_recovery_path: ${active.region} (${active.phase} phase)`);
  } catch { /* best-effort */ }
  return parts.join("\n");
}

export interface CoachAgentTurn {
  reply: string;
  action: CoachAction | null;
}

// Optional per-turn "specialist" steer from the in-chat coach-hub chips. The
// coach stays ONE unified voice (see buildCoachSystemPrompt) — this just asks it
// to foreground a given area of its expertise for this reply, so tapping
// "Nutritionist" visibly makes the one brain wear that hat.
export const COACH_FOCUS_STEER: Record<string, string> = {
  trainer: "For this reply, foreground your strength & conditioning coaching expertise (training, load, technique).",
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
  return [
    "You are Aithos Coach — the athlete's single unified voice coach, drawing on strength & conditioning, sports nutrition, physical therapy/recovery, and performance science. Speak naturally and concisely, like a coach on the phone.",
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
  // Persist the user's message first (with any attached image).
  await storage.addCoachAgentMessage({
    userId, role: "user", content: userMessage || (image ? "(image attached)" : ""),
    action: null,
    imageBase64: image ?? null,
    imageMediaType: image ? (mediaType ?? "image/jpeg") : null,
  });

  // Recent history (already chronological), mapped to Anthropic turns. We cap
  // to the last ~20 to bound tokens; only the newest image-bearing turn is sent
  // as multimodal content (buildAnthropicMessages handles that).
  const history = await storage.getCoachAgentMessages(userId, 20);
  const messages = buildAnthropicMessages(history) as any;

  const profile = await storage.getUserProfile(userId);
  const tone = buildToneModifier(profile?.motivationStyle, profile?.coachStyle);
  let system = buildCoachSystemPrompt(await buildAthleteContext(userId), tone);
  const steer = focus ? COACH_FOCUS_STEER[focus] : undefined;
  if (steer) system += `\n\n${steer} You remain one unified coach — don't announce a handoff.`;

  let reply = "";
  let action: CoachAction | null = null;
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
    reply = "I'm having trouble reaching my coaching brain right now. Try again in a moment.";
  }

  await storage.addCoachAgentMessage({
    userId, role: "assistant", content: reply,
    action: action ? (action as unknown as Record<string, unknown>) : null,
  });
  return { reply, action };
}
