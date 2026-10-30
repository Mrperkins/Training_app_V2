/**
 * BodyMap — the app's one muscle map (front/back, male/female).
 *
 * Artwork: MuscleMap (MIT), vendored in ./diagrams.ts with body photos in
 * /img/musclemap. Two looks:
 *   - "photo": grayscale body photo clipped to the silhouette, muscles tinted
 *     in the brand accent by value (premium; used at hero sizes)
 *   - "vector": flat silhouette with filled muscle shapes (compact sizes)
 *
 * Values are 0..1 per muscle group. `highlight` outlines groups (optionally on
 * one side of the body) for selection. `hotspots` places tappable joint
 * markers (neck, elbows, knees…) that the muscle shapes don't cover.
 */
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { C } from "@/lib/volt";
import type { MuscleDiagram, MuscleGroup, PersonSide } from "./types";

export type { MuscleGroup, PersonSide } from "./types";

type Diagrams = Record<"male_front" | "male_back" | "female_front" | "female_back", MuscleDiagram>;
let cache: Diagrams | null = null;
let pending: Promise<Diagrams> | null = null;
function loadDiagrams(): Promise<Diagrams> {
  if (cache) return Promise.resolve(cache);
  pending ??= import("./diagrams").then((m) => {
    cache = { male_front: m.MALE_FRONT, male_back: m.MALE_BACK, female_front: m.FEMALE_FRONT, female_back: m.FEMALE_BACK };
    return cache;
  });
  return pending;
}
function useDiagrams(): Diagrams | null {
  const [d, setD] = useState<Diagrams | null>(cache);
  useEffect(() => {
    if (!d) loadDiagrams().then(setD).catch(() => {});
  }, [d]);
  return d;
}

/** Screen side → the person's side for a given view. */
function personSide(view: "front" | "back", screen: "L" | "R"): PersonSide {
  return view === "front" ? (screen === "R" ? "left" : "right") : (screen === "L" ? "left" : "right");
}

export interface BodyMapHighlight { group: MuscleGroup; side?: PersonSide }
export interface BodyMapHotspot { id: string; label: string; active?: boolean; testId?: string }

export interface BodyMapProps {
  view?: "front" | "back" | "both";
  sex?: "male" | "female";
  variant?: "photo" | "vector";
  values?: Partial<Record<MuscleGroup, number>>;
  highlight?: BodyMapHighlight[];
  onSelect?: (group: MuscleGroup, side: PersonSide) => void;
  /** Labels for tappable muscle groups (accessible names); a group without one isn't focusable. */
  groupLabels?: Partial<Record<MuscleGroup, string>>;
  hotspots?: BodyMapHotspot[];
  onHotspot?: (id: string) => void;
  /** Height of each figure in px. */
  height?: number;
  showViewLabels?: boolean;
  ariaLabel?: string;
  testIdPrefix?: string;
}

/** Map a body-sex string from a profile ("female", "F", …) to the diagram set. */
export function bodyMapSex(s?: string | null): "male" | "female" {
  return /^f/i.test(String(s || "")) ? "female" : "male";
}

export function BodyMap({
  view = "both", sex = "male", variant = "photo", values = {}, highlight = [],
  onSelect, groupLabels = {}, hotspots = [], onHotspot, height = 360,
  showViewLabels = view === "both", ariaLabel, testIdPrefix = "bodymap",
}: BodyMapProps) {
  const diagrams = useDiagrams();
  const views: Array<"front" | "back"> = view === "both" ? ["front", "back"] : [view];
  const width = Math.round(height * 0.5);

  if (!diagrams) {
    return (
      <div aria-busy="true" style={{ display: "flex", gap: 12, justifyContent: "center" }}>
        {views.map((v) => (
          <div key={v} style={{ width, height, borderRadius: 16, background: C.ink2 }} />
        ))}
      </div>
    );
  }

  return (
    <div role="group" aria-label={ariaLabel ?? "Muscle map"} style={{ display: "flex", gap: view === "both" ? 8 : 0, justifyContent: "center", alignItems: "flex-end" }}>
      {views.map((v) => (
        <figure key={v} style={{ margin: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <Figure
            diagram={diagrams[`${sex}_${v}` as keyof Diagrams]}
            sex={sex} variant={variant} values={values} highlight={highlight}
            onSelect={onSelect} groupLabels={groupLabels}
            hotspots={hotspots} onHotspot={onHotspot}
            height={height} width={width} testIdPrefix={testIdPrefix}
          />
          {showViewLabels && (
            <figcaption style={{ fontFamily: "var(--font-data, ui-monospace, monospace)", fontSize: 11, letterSpacing: "0.14em", color: C.t3 }}>
              {v === "front" ? "FRONT" : "BACK"}
            </figcaption>
          )}
        </figure>
      ))}
    </div>
  );
}

function Figure({ diagram, sex, variant, values, highlight, onSelect, groupLabels, hotspots, onHotspot, height, width, testIdPrefix }: {
  diagram: MuscleDiagram; sex: "male" | "female"; variant: "photo" | "vector";
  values: Partial<Record<MuscleGroup, number>>; highlight: BodyMapHighlight[];
  onSelect?: (g: MuscleGroup, s: PersonSide) => void; groupLabels: Partial<Record<MuscleGroup, string>>;
  hotspots: BodyMapHotspot[]; onHotspot?: (id: string) => void;
  height: number; width: number; testIdPrefix: string;
}) {
  const uid = useId().replace(/:/g, "");
  const [vx, vy, vw, vh] = diagram.viewBox;
  const isHighlighted = useMemo(() => {
    return (g: MuscleGroup, s: PersonSide) => highlight.some((h) => h.group === g && (!h.side || h.side === s));
  }, [highlight]);
  const photo = variant === "photo";
  // Hotspot and stroke sizes are in source units (1024 × 1536 space).
  const r = 26;

  const keyActivate = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); }
  };

  return (
    <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} width={width} height={height} style={{ display: "block", overflow: "visible" }}
      role="img" aria-label={`${diagram.view === "front" ? "Front" : "Back"} view`}>
      <defs>
        <clipPath id={`body-${uid}`}>
          {diagram.outline.map((d, i) => <path key={`o${i}`} d={d} />)}
          {diagram.muscles.map(([, , d], i) => <path key={`m${i}`} d={d} />)}
        </clipPath>
        <filter id={`mono-${uid}`} colorInterpolationFilters="sRGB">
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncR type="linear" slope="0.62" intercept="-0.04" />
            <feFuncG type="linear" slope="0.62" intercept="-0.04" />
            <feFuncB type="linear" slope="0.66" intercept="-0.03" />
          </feComponentTransfer>
        </filter>
      </defs>

      {photo ? (
        <g clipPath={`url(#body-${uid})`}>
          <image href={`/img/musclemap/${sex}-${diagram.view}.webp`} x={0} y={0} width={1024} height={1536} filter={`url(#mono-${uid})`} preserveAspectRatio="none" />
        </g>
      ) : (
        diagram.outline.map((d, i) => <path key={`o${i}`} d={d} fill={C.ink3} />)
      )}

      {(() => { const seen = new Set<string>(); return diagram.muscles.map(([group, screen, d], i) => {
        const side = personSide(diagram.view, screen);
        // One tab stop per group and side; extra pieces of the same muscle stay clickable.
        const key = `${group}-${side}`;
        const first = !seen.has(key);
        seen.add(key);
        const v = Math.max(0, Math.min(1, values[group] ?? 0));
        const hl = isHighlighted(group, side);
        const label = groupLabels[group];
        const clickable = !!onSelect && !!label;
        const interactive = clickable && first;
        const fillOpacity = v > 0 ? (photo ? 0.08 + 0.87 * v : 0.18 + 0.82 * v) : (photo ? 0 : 1);
        const fill = v > 0 ? C.volt : (photo ? "transparent" : C.ink5);
        return (
          <path
            key={i}
            d={d}
            fill={hl && v === 0 ? C.volt : fill}
            fillOpacity={hl && v === 0 ? (photo ? 0.55 : 0.9) : fillOpacity}
            stroke={hl ? C.volt : C.ink}
            strokeOpacity={hl ? 1 : photo ? 0.55 : 1}
            strokeWidth={hl ? 6 : photo ? 1.6 : 3}
            style={clickable ? { cursor: "pointer", outline: "none" } : undefined}
            onClick={clickable ? () => onSelect!(group, side) : undefined}
            onKeyDown={interactive ? keyActivate(() => onSelect!(group, side)) : undefined}
            tabIndex={interactive ? 0 : undefined}
            role={interactive ? "button" : undefined}
            aria-label={interactive ? `${label}${/SHOULDER/.test(group) ? `, ${side}` : ""}` : undefined}
            aria-pressed={interactive ? hl : undefined}
            data-testid={interactive ? `${testIdPrefix}-${group.toLowerCase()}-${side}` : undefined}
          />
        );
      }); })()}

      {hotspots.map((h) => {
        const p = diagram.hotspots[h.id];
        if (!p) return null;
        const activate = () => onHotspot?.(h.id);
        return (
          <g key={h.id} role="button" tabIndex={0} aria-label={h.label} aria-pressed={!!h.active}
            onClick={activate} onKeyDown={keyActivate(activate)} style={{ cursor: "pointer", outline: "none" }}
            data-testid={h.testId}>
            <circle cx={p[0]} cy={p[1]} r={r + 18} fill="transparent" />
            <circle cx={p[0]} cy={p[1]} r={r} fill={h.active ? C.volt : C.ink}
              fillOpacity={h.active ? 1 : 0.72} stroke={C.volt} strokeOpacity={h.active ? 1 : 0.7} strokeWidth={4} />
            {!h.active && <circle cx={p[0]} cy={p[1]} r={7} fill={C.volt} fillOpacity={0.9} />}
          </g>
        );
      })}
    </svg>
  );
}
