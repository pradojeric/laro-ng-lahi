# Dodge Ball (*Batuhang Bola*) — Design & Implementation Plan

## Overview

Add **Dodge Ball** (*Batuhang Bola*) as the 7th playable game in *Laro ng Lahi*, integrated into the walkable 3D barangay hub, main menu, best-score/star tracker, and HUD.

The game follows classic Filipino **Batuhang Bola** rules: two throwers stand on opposite ends of a street court while dodgers move inside the center zone. Both playable roles feature **three distinct action buttons** rendered as clickable/tappable on-screen HUD buttons paired with keyboard hotkeys and live cooldown/active feedback.

## Modes & Core Rules

### 1. Dodger Mode (`standard`)
- **Setup:** You play as a dodger in the center zone alongside 2 AI fellow dodgers (for lively barangay street energy) while 2 AI throwers on opposite baselines (`z = -9` and `z = +9`) pass the rubber ball back and forth and fire throws into the middle.
- **Lives & Win Condition:** You start with **3 lives**. Survive the **60-second** timer to win! Losing all 3 lives ends the round early.
- **Scoring & Stars:**
  - Points earned for clean evasions (dodging a throw directed near you with the matching move gives bonus points) + survival time bonus + remaining lives bonus.
  - Stars (1–3) awarded on survival (1★ survive with 1 life, 2★ survive with 2 lives or strong dodge score, 3★ survive with all 3 lives or high dodge streak).
- **Three Action Buttons (HUD + Hotkeys):**
  1. **Duck** (`Q` / `1` / Button 1) — Crouch low for `0.50s` (cooldown `0.85s`). Passes safely under **High Throws**. Movement slows slightly while crouched.
  2. **Jump** (`Space` / `2` / Button 2) — Leap vertically for `0.52s` (cooldown `0.90s`). Clears **Low Throws** cleanly.
  3. **Dash** (`E` / `3` / Button 3) — Quick directional burst (`0.26s`, cooldown `1.35s`) with brief evasion window to slip out of **Fastballs** and reposition.

### 2. Thrower Mode (`it`)
- **Setup:** You control the south baseline thrower (`z = +9`) with an AI partner thrower on the north baseline (`z = -9`). Together you face **3 AI dodgers** in the center zone, each with **3 lives** (9 total hits to eliminate all dodgers).
- **Ball Flow:** Only one ball is live at a time. When you throw, the ball travels across the middle toward your aimed direction; if it crosses the north baseline, your AI partner catches it and throws back (or passes cleanly back to you if it goes wide), keeping the rally fast and continuous.
- **Win Condition:** Eliminate all 3 dodgers before the **60-second** timer runs out.
- **Scoring & Stars:**
  - Points for hits, eliminations, and remaining time bonus.
  - 1★ for eliminating all dodgers (or strong hit count), 2★ for winning with ≥12s left, 3★ for winning with ≥25s left.
- **Three Action Buttons (HUD + Hotkeys):**
  1. **High Throw** (`Q` / `1` / Button 1) — Overhead chest/head-height throw aimed at the mouse cursor (or nearest dodger if no aim). Beats standing and **Jumping** dodgers; countered by **Duck**.
  2. **Low Throw** (`Space` / `2` / Button 2) — Fast ankle-height skimmer throw. Beats standing and **Ducking** dodgers; countered by **Jump**.
  3. **Fastball** (`E` / `3` / Button 3) — Blazing straight power throw (short extra cooldown `1.6s`). Beats both **Duck** and **Jump**; dodgers must **Dash** or sidestep to evade.

## Counter Triangle & Readability

| Throw Type | Flight Height | Countered By | Visual Telegraph in 3D |
| --- | --- | --- | --- |
| **High Throw** | `y = 1.15` (head/chest) | **Duck** | Warm crimson-orange ball trail + overhead arc & high shadow offset |
| **Low Throw** | `y = 0.28` (ankle/ground) | **Jump** | Golden-teal ground-skimming trail + tight shadow directly underneath |
| **Fastball** | `y = 0.72` (torso) | **Dash** / sidestep | Bright cream-gold windup flash + high-speed streak ring |

Throwers perform a brief, readable windup (`0.38s`–`0.45s`) with a distinct pose and color-coded ground indicator before releasing the ball, giving Dodger players fair reaction time to press **Duck**, **Jump**, or **Dash**.

## UI: Three-Button Action Bar

- Extend `Hud` (`src/ui/hud.ts`) with an optional `setActionButtons(buttons: HudActionButton[] | null)` API, automatically cleared on `hud.reset()` so existing games remain unaffected.
- Positioned at bottom-center above the help line, styled to match the existing fiesta HUD (`#fff8e8` solid cream cards, `3px solid #2b1d0e` border, crisp offset shadow, `#ffd23f` active/hover accent, solid cooldown progress bar — no gradients or neon glow).
- Each button shows:
  - Action name (`Duck` / `Jump` / `Dash` or `High Throw` / `Low Throw` / `Fastball`)
  - Hotkey badge (`Q` / `Space` / `E`)
  - Live state: `ready`, `active` (highlighted while move is playing), `cooldown` (fill bar draining to ready), or `disabled` (e.g. in Thrower mode while the AI partner holds the ball).
- Clicking/tapping a button queues the exact same trigger as its keyboard hotkey (`pointerdown` with `stopPropagation` so clicking a button doesn't fire stray canvas pointer events).

## Architecture & File Plan

All game logic follows the existing decoupled pattern (pure TypeScript simulation with zero Three.js/DOM imports):

- `src/core/types.ts` — Add `'dodge-ball'` to `GameId`.
- `src/core/input.ts` — Add `KeyQ`, `Digit1`, `Digit2`, `Digit3` to `GAME_KEYS` (and expose clean key-press sampling via existing `consumePressed` or direct action trigger queue in the scene).
- `src/ui/hud.ts` & `src/style.css` — Add the 3-button action bar component and styling.
- `src/games/catalog.ts` — Register `'dodge-ball'` (`title: 'Dodge Ball'`, color `0xff6b35`, roles: `Dodger` and `Thrower`).
- `src/games/registry.ts` — Register `'dodge-ball': createDodgeBall`.
- `src/hub/hub-layout.ts` — Place the `'dodge-ball'` portal pad in an open collider-free spot in South Barangay / Fiesta Talipapa (e.g. `{ x: 0, z: 20.5 }`, verified by `hub-layout.test.ts`) and add a signpost blade.
- `src/games/dodge-ball/`:
  - `types.ts` — Court constants, throw kinds (`'high' | 'low' | 'fast'`), evasion states (`'none' | 'duck' | 'jump' | 'dash'`), actor/ball/state/event types.
  - `sim.ts` — Pure simulation: movement, baseline clamping, throw windup & release, ball physics & height-vs-evasion collision resolution, clean-dodge detection, lives/elimination, scoring & stars.
  - `ai.ts` — `ThrowerBrain` (picks varied throw types, aims with lead, passes across court) and `DodgerBrain` (moves in center zone, reacts to incoming throws with Duck/Jump/Dash with fair human-like reaction accuracy).
  - `scenery.ts` — Street *Batuhang Bola* court with chalk baselines, center zone markings, and barangay surroundings.
  - `view.ts` — Three.js scene, character animations for Duck/Jump/Dash/windup, rubber ball mesh with height-coded trail & ground target/telegraph rings, floating hearts/life pips over dodgers.
  - `feedback.ts` — Audio SFX (`whoosh`, `thud`, `tag`, `point`, `go`, `win`, `lose`), HUD toasts, camera shake, hitstop, particle bursts.
  - `index.ts` — `createDodgeBall(ctx, role)` wiring keyboard hotkeys + 3 clickable HUD buttons + mouse aim + `OcclusionCutout`.
  - `sim.test.ts` — Vitest unit tests for all evasion counters, throw types, lives, win/lose conditions, cooldowns, and scoring.
- `src/core/best-scores.test.ts` — Update catalog fixture & max star count (`45` stars across 7 games / 15 modes).
- `README.md` — Add Dodge Ball to the games table and project structure.

## Implementation Checklist

- [x] Add `'dodge-ball'` to `GameId` (`src/core/types.ts`), catalog (`src/games/catalog.ts`), and update `src/core/best-scores.test.ts`.
- [x] Add the 3-button action bar to `Hud` (`src/ui/hud.ts`) and styles (`src/style.css`), plus key handling in `src/core/input.ts`.
- [x] Implement pure simulation (`src/games/dodge-ball/types.ts`, `src/games/dodge-ball/sim.ts`) and AI (`src/games/dodge-ball/ai.ts`).
- [x] Write unit tests (`src/games/dodge-ball/sim.test.ts`) and verify with `npm test`.
- [x] Build 3D scenery, view, feedback, and scene wiring (`scenery.ts`, `view.ts`, `feedback.ts`, `index.ts`) and register in `src/games/registry.ts`.
- [x] Add the Dodge Ball portal pad and signpost to `src/hub/hub-layout.ts` and verify `hub-layout.test.ts`.
- [x] Update `README.md` and run `npm run typecheck`, `npm test`, and `npm run build`.
