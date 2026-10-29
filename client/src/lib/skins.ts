// Aithos.Fit theme directions — from the claude.ai/design handoff
// (project/redesign: atlas.jsx / ember.jsx / clinic.jsx token functions).
// Three directions, each with a light and dark mode. Every legacy CSS var
// (--ink*, --seam*, --volt*, --t1..5, status accents, shadcn HSL triples)
// is derived from the direction palette so the entire app — athlete, coach,
// legacy pages — retints from one source of truth.

import { brandAccents, isHexColor } from "@shared/white-label";

export type SkinId = "volt" | "signature" | "atlas" | "ember" | "clinic";
export type SkinMode = "light" | "dark";

interface DirectionPalette {
  bg: string; surface: string; surface2: string;
  line: string;
  t1: string; t2: string; t3: string;
  accent: string; accent2: string;
  pos: string; warn: string; alert: string;
  info: string;   // sapphire slot — informational/biometric
  premium: string; // orchid slot — coach/premium
  chip: string;
}

interface DirectionFonts {
  display: string;
  displayStyle: "normal" | "italic";
  displayWeight: number;
  body: string;
  data: string;
}

export interface SkinDef {
  id: Exclude<SkinId, "volt">;
  label: string;
  description: string;
  /** Default mode when themePreference is "system"/unset. */
  defaultMode: SkinMode;
  /** @deprecated kept for old call sites that read `mode` — equals defaultMode. */
  mode: SkinMode;
  preview: { bg: string; accent: string; surface: string };
  fonts: DirectionFonts;
  palette: Record<SkinMode, DirectionPalette>;
}

// ─── Direction palettes (verbatim from the handoff token functions) ────────

// The approved premium direction (Noir home + Atelier workout prototype):
// obsidian, champagne gold, bone. The default for every athlete.
const SIGNATURE: SkinDef = {
  id: "signature",
  label: "Signature",
  description: "Obsidian, champagne gold and bone. The Aithōs look.",
  defaultMode: "dark",
  mode: "dark",
  preview: { bg: "#07070A", accent: "#CDB27C", surface: "#0E0E12" },
  fonts: {
    display: "'Hanken Grotesk', -apple-system, system-ui, sans-serif",
    displayStyle: "normal",
    displayWeight: 800,
    body: "'Hanken Grotesk', -apple-system, system-ui, sans-serif",
    data: "'IBM Plex Mono', ui-monospace, monospace",
  },
  palette: {
    dark: {
      bg: "#07070A", surface: "#0E0E12", surface2: "#16161B",
      line: "rgba(243,241,236,0.085)",
      t1: "#F3F1EC", t2: "#A6A3AB", t3: "#6E6B74",
      accent: "#CDB27C", accent2: "#E2CDA0",
      pos: "#8BD3A4", warn: "#D8AE66", alert: "#DB7A6E",
      info: "#8FB0D2", premium: "#CDB27C",
      chip: "rgba(243,241,236,0.06)",
    },
    light: {
      bg: "#F3F1EC", surface: "#FBFAF7", surface2: "#ECE9E2",
      line: "rgba(7,7,10,0.09)",
      t1: "#07070A", t2: "#55525B", t3: "#85818B",
      accent: "#8C6F38", accent2: "#B0915A",
      pos: "#3D8A5C", warn: "#A87A2E", alert: "#B5493D",
      info: "#3F6890", premium: "#8C6F38",
      chip: "rgba(7,7,10,0.05)",
    },
  },
};

const ATLAS: SkinDef = {
  id: "atlas",
  label: "Atlas",
  description: "Clinical data, restrained. Porcelain + midnight obsidian + steel blue.",
  defaultMode: "light",
  mode: "light",
  preview: { bg: "#F2F4F7", accent: "#3C6FA8", surface: "#FFFFFF" },
  fonts: {
    display: "'Geist', -apple-system, system-ui, sans-serif",
    displayStyle: "normal",
    displayWeight: 600,
    body: "'Geist', -apple-system, system-ui, sans-serif",
    data: "'Geist Mono', 'JetBrains Mono', ui-monospace, monospace",
  },
  palette: {
    light: {
      bg: "#F2F4F7", surface: "#FFFFFF", surface2: "#F7F8FA",
      line: "rgba(11,19,32,0.08)",
      t1: "#0B1320", t2: "#5D6776", t3: "#8E96A4",
      accent: "#3C6FA8", accent2: "#7AA0CC",
      pos: "#3F8F69", warn: "#B5862E", alert: "#C45653",
      info: "#3C6FA8", premium: "#7E6A94",
      chip: "rgba(11,19,32,0.05)",
    },
    dark: {
      bg: "#0A0E15", surface: "#101620", surface2: "#161D29",
      line: "rgba(232,236,243,0.07)",
      t1: "#E8ECF3", t2: "#94A0B2", t3: "#5C6878",
      accent: "#82A9D6", accent2: "#A6C5E3",
      pos: "#62B894", warn: "#D9B070", alert: "#D87979",
      info: "#82A9D6", premium: "#A995C4",
      chip: "rgba(232,236,243,0.06)",
    },
  },
};

const EMBER: SkinDef = {
  id: "ember",
  label: "Ember",
  description: "Hardware luxury, lived in. Bone + warm obsidian + ember + brass.",
  defaultMode: "light",
  mode: "light",
  preview: { bg: "#F6F1E8", accent: "#C24A1F", surface: "#FFFCF6" },
  fonts: {
    display: "'Newsreader', 'Source Serif Pro', Georgia, serif",
    displayStyle: "italic",
    displayWeight: 500,
    body: "'Hanken Grotesk', -apple-system, system-ui, sans-serif",
    data: "'JetBrains Mono', ui-monospace, monospace",
  },
  palette: {
    light: {
      bg: "#F6F1E8", surface: "#FFFCF6", surface2: "#F0E9DC",
      line: "rgba(26,20,16,0.10)",
      t1: "#1A1410", t2: "#5A4E40", t3: "#8C7E6C",
      accent: "#C24A1F", accent2: "#E07A4F",
      pos: "#5E7A4F", warn: "#B5862E", alert: "#A8392A",
      info: "#9B7A3F", premium: "#7E6A94",
      chip: "rgba(26,20,16,0.06)",
    },
    dark: {
      bg: "#0B0907", surface: "#15110C", surface2: "#1E1813",
      line: "rgba(240,228,206,0.08)",
      t1: "#F0E4CE", t2: "#B5A78F", t3: "#6E6353",
      accent: "#E55A2B", accent2: "#F08B5C",
      pos: "#94B07A", warn: "#D9B070", alert: "#D87063",
      info: "#C9A96E", premium: "#A995C4",
      chip: "rgba(240,228,206,0.06)",
    },
  },
};

const CLINIC: SkinDef = {
  id: "clinic",
  label: "Clinic",
  description: "The lab report, edited. Warm paper + ink + sage + camel.",
  defaultMode: "dark",
  mode: "dark",
  preview: { bg: "#13110E", accent: "#A0B58A", surface: "#1C1915" },
  fonts: {
    display: "'Instrument Serif', 'Cormorant Garamond', Georgia, serif",
    displayStyle: "italic",
    displayWeight: 400,
    body: "'Hanken Grotesk', -apple-system, system-ui, sans-serif",
    data: "'IBM Plex Mono', ui-monospace, monospace",
  },
  palette: {
    light: {
      bg: "#F2EDE3", surface: "#FAF6EC", surface2: "#E9E2D2",
      line: "rgba(26,22,18,0.10)",
      t1: "#1A1612", t2: "#5A4F40", t3: "#8A7E69",
      accent: "#5E7A4F", accent2: "#7A9668",
      pos: "#5E7A4F", warn: "#A8855A", alert: "#A8392A",
      info: "#A8855A", premium: "#7E6A94",
      chip: "rgba(26,22,18,0.05)",
    },
    dark: {
      bg: "#13110E", surface: "#1C1915", surface2: "#252118",
      line: "rgba(239,231,215,0.10)",
      t1: "#EFE7D6", t2: "#A89C84", t3: "#6F6450",
      accent: "#A0B58A", accent2: "#B8C9A6",
      pos: "#A0B58A", warn: "#D4B084", alert: "#C97B6D",
      info: "#D4B084", premium: "#A995C4",
      chip: "rgba(239,231,215,0.07)",
    },
  },
};

export const SKINS: SkinDef[] = [SIGNATURE, ATLAS, EMBER, CLINIC];

export const SKIN_MAP: Record<SkinId, SkinDef> = {
  signature: SIGNATURE,
  atlas: ATLAS,
  ember: EMBER,
  clinic: CLINIC,
  // Legacy id from the pre-redesign skin system.
  volt: SIGNATURE,
};

// ─── CSS var generation ─────────────────────────────────────────────────────

function hexToHslTriple(hex: string): string {
  const m = hex.replace("#", "");
  const n = m.length === 3 ? m.split("").map(c => c + c).join("") : m;
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const dlt = max - min;
    s = l > 0.5 ? dlt / (2 - max - min) : dlt / (max + min);
    if (max === r) h = ((g - b) / dlt + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / dlt + 2) / 6;
    else h = ((r - g) / dlt + 4) / 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function relLuma(hex: string): number {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const mix = (a: string, pct: number, b: string) =>
  `color-mix(in srgb, ${a} ${pct}%, ${b})`;

// A white-label coach's brand colour replaces the direction's accent,
// adjusted per mode so it stays readable (shared/white-label.ts).
let brandColor: string | null = null;
export function setBrandColor(hex: string | null): void { brandColor = isHexColor(hex) ? hex : null; }
export function getBrandColor(): string | null { return brandColor; }

export function buildSkinVars(def: SkinDef, skinMode: SkinMode): Record<string, string> {
  const base = def.palette[skinMode];
  const p = brandColor ? { ...base, ...brandAccents(brandColor, base.bg) } : base;
  const f = def.fonts;
  const onAccent = relLuma(p.accent) > 0.55 ? "#101010" : "#FFFFFF";
  const isLight = skinMode === "light";

  return {
    // Surfaces
    "--void": isLight ? p.bg : mix("#000000", 35, p.bg),
    "--ink": p.bg,
    "--ink-2": p.surface,
    "--ink-3": p.surface2,
    "--ink-4": mix(p.t1, 7, p.surface2),
    "--ink-5": mix(p.t1, 12, p.surface2),
    "--seam": p.line,
    "--seam-b": mix(p.t1, 18, "transparent"),

    // Brand accent (legacy name --volt drives every accent in the app)
    "--volt": p.accent,
    "--volt-mid": p.accent2,
    "--volt-deep": mix(p.accent, 55, p.bg),
    "--volt-fog": mix(p.accent, 7, "transparent"),
    "--on-volt": onAccent,

    // Text ramp
    "--t1": p.t1,
    "--t2": p.t2,
    "--t3": p.t3,
    "--t4": mix(p.t3, 72, p.bg),
    "--t5": mix(p.t3, 45, p.bg),

    // Status accents
    "--emerald": p.pos,
    "--emerald-dim": mix(p.pos, 10, "transparent"),
    "--amber": p.warn,
    "--amber-dim": mix(p.warn, 10, "transparent"),
    "--orange": p.warn,
    "--orange-dim": mix(p.warn, 10, "transparent"),
    "--crimson": p.alert,
    "--crimson-dim": mix(p.alert, 10, "transparent"),
    "--sapphire": p.info,
    "--sapphire-dim": mix(p.info, 10, "transparent"),
    "--orchid": p.premium,
    "--orchid-dim": mix(p.premium, 10, "transparent"),
    "--chip": p.chip,

    // Typography
    "--font-display": f.display,
    "--font-display-style": f.displayStyle,
    "--font-display-weight": String(f.displayWeight),
    "--font-sans": f.body,
    "--font-data": f.data,
    "--font-mono": f.data,
    "--font-serif": "'Bodoni Moda', 'Didot', Georgia, serif",
    // Primary call to action: bone on obsidian for Signature, the accent elsewhere.
    "--cta": def.id === "signature" ? p.t1 : p.accent,
    "--on-cta": def.id === "signature" ? p.bg : onAccent,
    "--display-case": def.id === "signature" ? "uppercase" : "none",

    // shadcn HSL triples
    "--background": hexToHslTriple(p.bg),
    "--foreground": hexToHslTriple(p.t1),
    "--card": hexToHslTriple(p.surface),
    "--card-foreground": hexToHslTriple(p.t1),
    "--popover": hexToHslTriple(p.surface2),
    "--popover-foreground": hexToHslTriple(p.t1),
    "--primary": hexToHslTriple(p.accent),
    "--primary-foreground": hexToHslTriple(onAccent),
    "--secondary": hexToHslTriple(p.surface2),
    "--secondary-foreground": hexToHslTriple(p.t1),
    "--muted": hexToHslTriple(p.surface2),
    "--muted-foreground": hexToHslTriple(p.t3),
    "--accent": hexToHslTriple(p.surface2),
    "--accent-foreground": hexToHslTriple(p.t1),
    "--destructive": hexToHslTriple(p.alert),
    "--destructive-foreground": hexToHslTriple(isLight ? "#FFFFFF" : p.bg),
    "--border": hexToHslTriple(isLight ? "#DCDFE4" : mix1(p.t1, 12, p.bg)),
    // Tailwind's `border-card-border` reads --card-border. It was never set
    // here, so every shadcn <Card> kept index.css's dark default and rendered
    // a near-black outline on light skins — the hard-bordered "legacy" look.
    "--card-border": hexToHslTriple(isLight ? "#E3E6EB" : mix1(p.t1, 12, p.bg)),
    "--input": hexToHslTriple(isLight ? "#DCDFE4" : mix1(p.t1, 12, p.bg)),
    "--ring": hexToHslTriple(p.accent),
    "--chart-1": hexToHslTriple(p.accent),
    "--chart-2": hexToHslTriple(p.pos),
    "--chart-3": hexToHslTriple(p.warn),
    "--chart-4": hexToHslTriple(p.info),
    "--chart-5": hexToHslTriple(p.alert),
  };
}

// Static hex mix for the few places that need a resolved hex (hexToHslTriple
// can't parse color-mix()). Linear sRGB-space approximation is fine here.
function mix1(hexA: string, pct: number, hexB: string): string {
  const pa = pct / 100;
  const na = hexA.replace("#", ""), nb = hexB.replace("#", "");
  const ch = (i: number) => Math.round(
    parseInt(na.slice(i, i + 2), 16) * pa + parseInt(nb.slice(i, i + 2), 16) * (1 - pa),
  ).toString(16).padStart(2, "0");
  return `#${ch(0)}${ch(2)}${ch(4)}`;
}

/** Resolve a stored preference id (may be legacy "volt") to a real direction. */
export function resolveSkinId(id: string | null | undefined): Exclude<SkinId, "volt"> {
  const def = SKIN_MAP[(id as SkinId) ?? "signature"] ?? SIGNATURE;
  return def.id;
}
