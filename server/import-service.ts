/**
 * server/import-service.ts
 *
 * Coach onboarding: imports historical client programs from CSV/PDF, normalizes them, and stages translated rows for review.
 */

import { readSheet } from "read-excel-file/node";
import Papa from "papaparse";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { askClaude, claudeConfigured } from "./claude";
import { HttpError } from "./http-errors";
import { CLIENT_IMPORT_FIELDS, type ClientImportField } from "@shared/schema";


const JWT_SECRET: string = (() => {
  const s = process.env.SESSION_SECRET ?? process.env.MAGIC_LINK_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET (>=16 chars) is required in production for magic-link signing");
  }
  console.warn("[import:magic-link] SESSION_SECRET missing — using ephemeral dev secret. DO NOT USE IN PRODUCTION.");
  return crypto.randomBytes(48).toString("hex");
})();
const MAGIC_LINK_TTL_MS = 72 * 60 * 60 * 1000; // 72h
export interface ParsedSheet {
  headers: string[];
  rows: Record<string, string>[];
}
export function parseCsv(buf: Buffer): ParsedSheet {
  const text = buf.toString("utf-8");
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  const headers = (result.meta.fields ?? []).map((f) => String(f));
  const rows = (result.data as Record<string, string>[]).map((r) => {
    const out: Record<string, string> = {};
    for (const h of headers) out[h] = String(r[h] ?? "").trim();
    return out;
  });
  return { headers, rows };
}
export async function parseXlsx(buf: Buffer): Promise<ParsedSheet> {
  const cell = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ?? "");
  const aoa: unknown[][] = (await readSheet(buf)).map((row) => row.map(cell));
  if (aoa.length === 0) return { headers: [], rows: [] };
  const headers = (aoa[0] as unknown[]).map((h) => String(h ?? "").trim());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < aoa.length; i++) {
    const r = aoa[i] as unknown[];
    if (!r || r.every((c) => String(c ?? "").trim() === "")) continue;
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = String(r[idx] ?? "").trim();
    });
    rows.push(row);
  }
  return { headers, rows };
}

/** Convert a Google Sheets share URL into its CSV export URL. */
export function googleSheetCsvUrl(url: string): string | null {
  const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (!m) return null;
  const id = m[1];
  const gidMatch = url.match(/[#&]gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : "0";
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`;
}
export async function fetchGoogleSheet(url: string): Promise<ParsedSheet> {
  const csvUrl = googleSheetCsvUrl(url);
  if (!csvUrl) throw new HttpError(400, "Invalid Google Sheet URL");
  const r = await fetch(csvUrl);
  if (!r.ok) throw new HttpError(400, `Sheet fetch failed (${r.status}). Make sure it is shared as 'Anyone with link can view'.`);
  const text = await r.text();
  return parseCsv(Buffer.from(text, "utf-8"));
}
export interface FieldMapping {
  sourceColumn: string | null;
  confidence: number; // 0..1
}
export type ImportMapping = Partial<Record<ClientImportField, FieldMapping>>;

function extractAnthropicText(message: { content: Array<{ type: string; text?: string }> }): string {
  return message.content
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("");
}

/** Heuristic mapping fallback used when Claude is unavailable or invalid. */
export function heuristicMap(headers: string[]): ImportMapping {
  const map: ImportMapping = {};
  const lookups: Record<ClientImportField, RegExp[]> = {
    firstName: [/^first([\s_-]?name)?$/i, /^given$/i, /^fname$/i],
    lastName: [/^last([\s_-]?name)?$/i, /^surname$/i, /^lname$/i, /^family$/i],
    fullName: [/^name$/i, /^full[\s_-]?name$/i, /^client$/i, /^athlete$/i],
    email: [/^e[\s_-]?mail$/i, /email/i],
    phone: [/^phone([\s_-]?(number|no\.?|#))?$/i, /mobile/i, /cell/i, /tel/i, /sms/i],
    goal: [/goal/i, /objective/i],
    notes: [/notes?/i, /comments?/i],
    historicalProgram: [/program/i, /workout/i, /history/i, /past/i, /current/i],
  };
  for (const field of CLIENT_IMPORT_FIELDS) {
    let best: { col: string; conf: number } | null = null;
    for (const h of headers) {
      for (const re of lookups[field]) {
        if (re.test(h.trim())) {
          const conf = re.source.includes("^") && re.source.includes("$") ? 0.9 : 0.7;
          if (!best || conf > best.conf) best = { col: h, conf };
        }
      }
    }
    if (best) map[field] = { sourceColumn: best.col, confidence: best.conf };
  }
  return map;
}
export async function aiMapColumns(
  headers: string[],
  sampleRows: Record<string, string>[],
): Promise<ImportMapping> {
  if (headers.length === 0) return {};
  if (!claudeConfigured()) return heuristicMap(headers);
  try {
    const completion = await askClaude({
      max_tokens: 800,
      messages: [
        {
          role: "user",
          content: `You map spreadsheet columns to canonical client-roster fields for a fitness coaching app.
Canonical fields (return only these keys you find): ${CLIENT_IMPORT_FIELDS.join(", ")}.
Headers: ${JSON.stringify(headers)}
Sample rows: ${JSON.stringify(sampleRows.slice(0, 5))}

Respond with ONLY a JSON object of the form:
{"firstName":{"sourceColumn":"First","confidence":0.95}, "email":{"sourceColumn":"Email","confidence":0.99}}
Use null sourceColumn and confidence 0 for fields you cannot map. Confidence is 0..1. No commentary.`,
        },
      ],
    });
    const raw = extractAnthropicText(completion).trim();
    const json = raw.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(json) as Record<string, unknown>;
    const out: ImportMapping = {};
    for (const field of CLIENT_IMPORT_FIELDS) {
      const v = parsed[field];
      if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        const col = typeof o.sourceColumn === "string" && headers.includes(o.sourceColumn) ? o.sourceColumn : null;
        const conf = typeof o.confidence === "number" ? Math.max(0, Math.min(1, o.confidence)) : 0;
        if (col) out[field] = { sourceColumn: col, confidence: conf };
      }
    }
    // Merge with heuristic for any unmapped
    const heur = heuristicMap(headers);
    for (const field of CLIENT_IMPORT_FIELDS) {
      if (!out[field] && heur[field]) out[field] = heur[field];
    }
    return out;
  } catch {
    return heuristicMap(headers);
  }
}
export interface TranslatedExercise {
  name: string;
  sets: number;
  reps: string;
  rpe: number | null;
  notes: string;
}
export interface TranslatedDay {
  dayLabel: string;
  exercises: TranslatedExercise[];
}
export interface TranslatedProgram {
  name: string;
  notes: string;
  days: TranslatedDay[];
}
export async function translateHistoricalProgram(text: string): Promise<TranslatedProgram | null> {
  if (!text || !text.trim()) return null;
  if (!claudeConfigured()) return null;
  try {
    const completion = await askClaude({
      max_tokens: 1500,
      messages: [{
        role: "user",
        content: `Translate the following free-form workout description into a normalized program JSON.
Respond ONLY with JSON of shape:
{"name":"...","notes":"...","days":[{"dayLabel":"Push","exercises":[{"name":"Bench Press","sets":4,"reps":"8-10","rpe":7.5,"notes":""}]}]}

Input:
"""${text.slice(0, 4000)}"""`,
      }],
    });
    const raw = extractAnthropicText(completion).trim();
    const json = raw.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
    return JSON.parse(json) as TranslatedProgram;
  } catch {
    return null;
  }
}
export interface MagicLinkPayload {
  jti: string;
  importRowId: number;
  coachUserId: string;
  exp: number;
}
export function issueMagicLink(importRowId: number, coachUserId: string, baseUrl: string): { token: string; jti: string; expiresAt: Date; url: string } {
  const jti = crypto.randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MS);
  const token = jwt.sign(
    { jti, importRowId, coachUserId },
    JWT_SECRET,
    { expiresIn: Math.floor(MAGIC_LINK_TTL_MS / 1000) },
  );
  return { token, jti, expiresAt, url: `${baseUrl.replace(/\/$/, "")}/m/${token}` };
}
export function verifyMagicLink(token: string): MagicLinkPayload | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as MagicLinkPayload;
    if (!decoded.jti || !decoded.importRowId) return null;
    return decoded;
  } catch {
    return null;
  }
}

// ---------- Twilio (graceful no-op when creds missing) ----------

interface SendResult {
  ok: boolean;
  preview: boolean;
  sid?: string;
  error?: string;
}

let twilioClientCache: unknown = null;
async function getTwilioClient(): Promise<unknown | null> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const tok = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !tok) return null;
  if (twilioClientCache) return twilioClientCache;
  const mod = await import("twilio");
  const factory = (mod as unknown as { default: (sid: string, tok: string) => unknown }).default;
  twilioClientCache = factory(sid, tok);
  return twilioClientCache;
}
export async function sendSms(to: string, body: string): Promise<SendResult> {
  const from = process.env.TWILIO_FROM;
  const client = await getTwilioClient();
  if (!client || !from) {
    console.log(`[import:sms-preview] to=${to} body=${body}`);
    return { ok: true, preview: true };
  }
  try {
    const msgClient = client as { messages: { create: (args: { body: string; from: string; to: string }) => Promise<{ sid: string }> } };
    const msg = await msgClient.messages.create({ to, from, body });
    return { ok: true, preview: false, sid: msg.sid };
  } catch (e) {
    return { ok: false, preview: false, error: smsFailure(e) };
  }
}

/**
 * What the coach's import row stores when a text fails (2026-12-30). Twilio's
 * own text was stored and shown on the coach's migration screen; it can name
 * the account, the sending number and the number that failed ("The 'To'
 * number +1555… is not a valid phone number"). A known Twilio code becomes a
 * sentence she can act on; anything else is a fixed line. The error is logged.
 */
const SMS_FAILURES: Record<number, string> = {
  21211: "That number isn't a valid phone number.",
  21217: "That number isn't a valid phone number.",
  21614: "That number can't receive texts (it isn't a mobile number).",
  21610: "This number has opted out of texts (it replied STOP).",
  21408: "Texts can't be sent to that number's country yet.",
  21612: "Texts can't be sent to that number's carrier or country.",
};
export function smsFailure(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  console.error(`[import:sms] send failed: ${typeof code === "number" ? code : "error"} ${e instanceof Error ? e.message : String(e)}`);
  return (typeof code === "number" && SMS_FAILURES[code]) || "The text couldn't be sent. Try again later.";
}
export function renderSmsTemplate(template: string, vars: { firstName: string; brandName: string; url: string }): string {
  return template
    .replace(/\{firstName\}/g, vars.firstName || "there")
    .replace(/\{brandName\}/g, vars.brandName || "your coach")
    .replace(/\{url\}/g, vars.url);
}
export const DEFAULT_SMS_TEMPLATE =
  "Hi {firstName}! {brandName} has moved your training to Aithos.Fit. Tap to activate (link expires in 72h): {url}";
export function normalizePhone(input: string): string | null {
  if (!input) return null;
  const digits = input.replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) return digits;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return digits.startsWith("+") ? digits : `+${digits}`;
}
