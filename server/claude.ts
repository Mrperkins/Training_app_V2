import Anthropic from "@anthropic-ai/sdk";
import { HttpError } from "./http-errors";

/**
 * Every text and photo AI feature goes through here, so there is one key, one
 * model and one set of rules. Voice (spoken cues, live voice) is separate and
 * needs an OpenAI key.
 *
 * claude-sonnet-4-5, which half of these features named, was retired on
 * 2026-11-30: each of them would have failed on the first real request.
 */
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-6";

const apiKey = () => process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY;
export const claudeConfigured = (): boolean => !!apiKey();

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  const key = apiKey();
  if (!key) throw new Error("No Claude API key is set (ANTHROPIC_API_KEY)");
  return (client ??= new Anthropic({ apiKey: key, baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL || undefined }));
}

/**
 * The model always thinks a little before answering, and that counts toward
 * max_tokens. Callers say how long the answer may be; this is added on top so
 * thinking never eats the answer.
 */
const THINKING_ROOM = 1500;
const LONG_ANSWER = 2000;
const LONG_THINKING_ROOM = 6000;

export interface ClaudeParams {
  /** Longest answer, in tokens (thinking is allowed for separately). */
  max_tokens: number;
  system?: string;
  messages: Anthropic.MessageParam[];
  tools?: Anthropic.Tool[];
}

export function requestBody(p: ClaudeParams) {
  // The API wants her first; a thread can open with something the coach said.
  const first = p.messages.findIndex((m) => m.role === "user");
  return {
    model: CLAUDE_MODEL,
    max_tokens: p.max_tokens + (p.max_tokens >= LONG_ANSWER ? LONG_THINKING_ROOM : THINKING_ROOM),
    ...(p.system ? { system: p.system } : {}),
    ...(p.tools ? { tools: p.tools } : {}),
    messages: p.messages.slice(Math.max(0, first)),
    // Low effort keeps replies quick; these are short, well-specified jobs.
    output_config: { effort: "low" },
  };
}

/** One reply. Thinking blocks are dropped, and a refusal is an error like any other failed call. */
export async function askClaude(p: ClaudeParams, opts?: { timeout?: number }): Promise<{ content: Array<Anthropic.TextBlock | Anthropic.ToolUseBlock> }> {
  const res = (await anthropic().messages.create(requestBody(p) as any, opts)) as Anthropic.Message;
  if ((res.stop_reason as string) === "refusal") throw new HttpError(502, "The model declined this request");
  return { content: res.content.filter((b): b is Anthropic.TextBlock | Anthropic.ToolUseBlock => b.type === "text" || b.type === "tool_use") };
}

export function textOf(message: { content: Array<{ type: string; text?: string }> }): string {
  return message.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
}

export async function claudeText(p: ClaudeParams, opts?: { timeout?: number }): Promise<string> {
  return textOf(await askClaude(p, opts)).trim();
}

/** The JSON object in a reply, without the code fence or sentence some replies put around it. */
export function jsonSlice(text: string): string {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : text;
}

/** Streams a reply's text as it is written. */
export async function* streamClaude(p: ClaudeParams): AsyncGenerator<string> {
  const stream = (await anthropic().messages.create({ ...requestBody(p), stream: true } as any)) as unknown as AsyncIterable<any>;
  for await (const ev of stream) {
    if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") yield ev.delta.text as string;
    if (ev.type === "message_delta" && ev.delta?.stop_reason === "refusal") throw new HttpError(502, "The model declined this request");
  }
}

/** A photo as the API takes it: from a data URL, or by address. */
export function imageBlock(url: string): Anthropic.ImageBlockParam {
  const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/s.exec(url);
  if (m) return { type: "image", source: { type: "base64", media_type: m[1] as "image/jpeg", data: m[2] } };
  if (/^https:\/\//.test(url)) return { type: "image", source: { type: "url", url } };
  throw new HttpError(400, "Unsupported photo format");
}
