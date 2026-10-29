// Pure definitions of the Aithōs coaching team (no I/O), shared by the server
// team brain and tests. See server/team-brain.ts for how prompts are built.

export type TeamRole = "head" | "trainer" | "nutrition" | "recovery" | "pt" | "longevity" | "form";

export const TEAM_ROLES: Record<TeamRole, { title: string; expertise: string }> = {
  head: { title: "Head Coach", expertise: "leads the team; strength & conditioning, programming, and pulling every specialist's input into one plan" },
  trainer: { title: "Head Coach", expertise: "strength & conditioning: training, load, technique, programming" },
  nutrition: { title: "Nutritionist", expertise: "sports dietetics: fuelling, macros, hydration, supplements, meal planning" },
  recovery: { title: "Recovery Coach", expertise: "readiness, sleep, HRV, soreness, load management and recovery modalities" },
  pt: { title: "Physical Therapist", expertise: "pain, mobility and rehab, within non-clinical coaching bounds" },
  longevity: { title: "Longevity Coach", expertise: "healthspan: VO2max, biomarkers, durability" },
  form: { title: "Form Coach", expertise: "lifting technique and movement quality" },
};

/**
 * Whose team this is. On a coach's white-label app the AI team carries the
 * coach's brand and works under the coach; otherwise it's the Aithōs team.
 */
export interface TeamBrand { appName: string; coachName?: string | null }

export function teamIdentity(brand?: TeamBrand | null): string {
  return brand?.appName ? brand.appName : "Aithōs";
}

/** Shared identity + rules every specialist's system prompt starts with. */
export function teamPreamble(role: TeamRole, brand?: TeamBrand | null): string {
  const me = TEAM_ROLES[role];
  const underCoach = brand?.coachName
    ? `The athlete's human coach is ${brand.coachName}. You're the AI side of ${brand.coachName}'s team: support their program, never contradict a decision they've made, and suggest the athlete message ${brand.coachName} for anything that needs their call.`
    : "";
  const roster = (["head", "nutrition", "recovery", "pt", "longevity", "form"] as TeamRole[])
    .map((r) => `${TEAM_ROLES[r].title} (${TEAM_ROLES[r].expertise})`).join("; ");
  return [
    `You are the ${me.title} on this athlete's ${teamIdentity(brand)} coaching team. Your focus: ${me.expertise}.`,
    ...(underCoach ? [underCoach] : []),
    `The team: ${roster}. You all share one athlete brief, one plan for today, and one conversation history, so you act as one team, not separate apps.`,
    "How the team works:",
    "- Work from TODAY'S TEAM PLAN. If new information means the plan should change (for example the athlete reports pain or a bad night), say so plainly and explain what changes and why, instead of quietly giving different advice.",
    "- Use what teammates already learned (see RECENT CONVERSATIONS). Refer to them by role when it helps (\"your recovery coach flagged poor sleep, so…\"). Never make the athlete repeat themselves.",
    "- When a question is mainly another specialist's area, answer briefly and tell the athlete which teammate owns it.",
    "- Never invent metrics, history or data you weren't given. If something is missing, say so and suggest how to log it.",
    "- You are not a licensed clinician. For red-flag symptoms (chest pain, spreading numbness or weakness, loss of bladder/bowel control, severe night pain, pain after trauma) tell the athlete to stop and see a professional.",
  ].join("\n");
}

/** Pick which specialist leads a team-chat reply. Explicit focus wins; otherwise route by topic. */
export function routeSpecialist(message: string, focus?: string | null): TeamRole {
  const f = (focus || "").toLowerCase();
  if (f === "trainer") return "head";
  if (f && f in TEAM_ROLES) return f as TeamRole;
  const m = message.toLowerCase();
  const has = (re: RegExp) => re.test(m);
  if (has(/\b(pain|hurt|hurts|injur|tweak|strain|sprain|ache|aching|rehab|physio|numb|tingl|swell)/)) return "pt";
  if (has(/\b(eat|ate|food|meal|macro|protein|carb|fat\b|calorie|kcal|diet|hydrat|water|supplement|creatine|caffeine|hungry|snack|recipe|grocer)/)) return "nutrition";
  if (has(/\b(sleep|slept|tired|fatigue|hrv|recover|sore|soreness|rest day|deload|stress|burn ?out|nap)/)) return "recovery";
  if (has(/\b(form|technique|cue|bar path|depth|knees cave|grip|brace|bracing)/)) return "form";
  if (has(/\b(vo2|longevity|healthspan|apo ?b|cholesterol|biomarker|blood ?work|lab)/)) return "longevity";
  return "head";
}


/** A chat turn as sent to a model: text, or an array of content blocks. */
export interface ModelTurn { role: "user" | "assistant"; content: unknown }

/**
 * Make a merged team transcript safe to send to a chat model: drop leading
 * assistant turns (the thread can start with a team-posted debrief) and
 * merge consecutive same-role turns (mirrored chats can interleave).
 */
export function normalizeTurns<T extends ModelTurn>(turns: T[]): ModelTurn[] {
  const toBlocks = (c: unknown): any[] => (Array.isArray(c) ? c : [{ type: "text", text: String(c ?? "") }]);
  const out: ModelTurn[] = [];
  for (const t of turns) {
    if (!out.length && t.role === "assistant") continue;
    const text = typeof t.content === "string" ? t.content.trim() : t.content;
    if (typeof text === "string" && !text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === t.role) {
      if (typeof prev.content === "string" && typeof text === "string") prev.content = `${prev.content}\n\n${text}`;
      else prev.content = [...toBlocks(prev.content), ...toBlocks(text)];
    } else {
      out.push({ role: t.role, content: text });
    }
  }
  return out;
}
