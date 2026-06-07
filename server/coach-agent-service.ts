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

/** Run one turn of the conversation. Persists both the user message and the
 * assistant reply (with any proposed action). Returns the assistant turn. */
export async function runCoachAgentTurn(
  userId: string,
  userMessage: string,
  image?: string,
  mediaType?: string,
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
  const system = buildCoachSystemPrompt(await buildAthleteContext(userId), tone);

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
