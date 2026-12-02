# Aithos design system

Status: **documented from the code as it stands (2026-12-01)**; consolidation is WP1.1. Founder acceptance is required for identity decisions.

## Principles
Restraint over decoration (no glass, glow stacks or gradient soup — founder removed glass styling). Every element earns its space. Numbers are the hero on data screens. One clear primary action per screen. Built for one hand, sweat and bad light: 44px+ targets, high contrast, big numerals in the workout logger.

## Themes (user-selectable, keep all four)
Defined in `client/src/lib/skins.ts`, rendered by `client/src/aithos/screens.tsx`:
- **Signature** (default) — near-black ink, warm gold accent, editorial serif sub-heads.
- **Atlas**, **Ember**, **Clinic** — alternative directions sharing the same screen data (`aithos/data.tsx`) and primitives (`aithos/honest.tsx`).
Light mode overrides tokens in `client/src/index.css`.

## Tokens (CSS variables, `client/src/index.css`; JS handles in `client/src/lib/volt.tsx` → `C`)
| Role | Token |
|---|---|
| Surfaces | `--void`, `--ink`, `--ink-2` … `--ink-5` (raised surfaces step up) |
| Hairlines | `--seam`, `--seam-b` |
| Text | `--t1` (primary) … `--t5` (faint) |
| Accent | `--volt`, `--volt-mid`, `--volt-deep`, `--volt-fog` (skin-defined; gold in Signature) |
| Semantic | `--emerald` success/fit · `--amber` rest/caution · `--crimson` danger/pain · `--sapphire` info · `--orchid` secondary |
| Type | `--font-display`, `--font-sans`, `--font-mono` (mono for eyebrows/labels: 11px, 0.14em tracking, uppercase) |
Mix tints with `tint(color, pct)` rather than hard-coded rgba.

## Type scale (current usage)
Display 28–34px/700/-0.02em (screen titles) · Section eyebrow 10–11px mono uppercase · Body 13–15px · Numerals tabular-nums, 18–28px in logger and stats.

## Components (canonical sources)
- Panels / labels / buttons for designed tabs: `aithos/honest.tsx` (`Panel`, `Label`, `Btn`, `Body`, `Num`).
- Icons: `Ic` in `lib/volt.tsx` (`PATHS`; 1.6 stroke).
- Chips & tiles: Quick Workout (`pages/micro-session.tsx`) — to be promoted to shared components in WP1.1.
- Full-screen sheet pattern: `components/equipment-scanner.tsx` (header with eyebrow, scroll body, sticky footer CTA, safe-area padding, body scroll lock).

## Interaction standards
Immediate feedback on every tap (pressed/selected state or progress). Non-destructive repeat actions are one tap (log set); high-impact actions confirm inline (finish early, end workout). Never claim "saved" unless the server confirmed; say "couldn't sync" otherwise. Rest timers persist across exercise navigation. Respect `prefers-reduced-motion`.

## States
Loading: skeletons sized like the content. Empty: say what's missing and the one action that fills it (never sample data). Error: what happened + retry + an alternative path.

## Reference screens (approved candidates — need founder sign-off)
Today (Signature), Train quick start, Program library with filters, Quick Workout setup/preview/run, Space scanner review, Coach client detail. Screens captured in `E2E_EVIDENCE` runs.
