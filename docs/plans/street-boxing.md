# Street Boxing (*Boksing sa Kanto*) — Design & Implementation Plan

## Overview

Add **Street Boxing** (*Boksing sa Kanto*) as the 8th playable game in *Laro ng Lahi*, integrated into the walkable 3D barangay hub, main menu, best-score/star tracker, and HUD.

Both fighters always face each other along a 1D street-ring fight line inside a makeshift barangay rope-and-chalk ring. Players control range with **Forward / Back** footwork, weave punches with **Left / Right Slip**, and throw **Jab**, **Straight**, or **Guard / Parry** via keyboard hotkeys or tactile on-screen HUD buttons.

## Modes & Match Format

### 1. 1v1 Bout (`standard`)
- **Format:** 3-round boxing match, **45 seconds per round**, with a brief round-transition bell between rounds.
- **Knockdowns & KO:** Dropping a fighter's HP to 0 scores a **Knockdown** (`+150` pts, brief 3-count recovery with restored partial HP). Scoring **3 knockdowns** in the bout (or 2 in one round) wins immediately by **TKO / KO**.
- **Points Decision:** If all 3 rounds finish without a KO, the fighter with the higher bout score (clean hits, parries, slip-counters, knockdowns) wins by decision.
- **Scoring & Stars:**
  - Points for landed jabs, straights, parries, slip-counters, knockdowns, and KO/remaining-HP bonus.
  - 1★ Win by decision or close KO, 2★ Win with strong score or 0 knockdowns suffered, 3★ Win by KO/TKO with high style score (parries/counters) and clean defense.

### 2. Barangay Gauntlet (`it`)
- **Format:** Fight through **4 escalating single-round KO challengers** (60 seconds per bout). Winning a bout restores a portion of your HP (`+35%`) and immediately rings the bell for the next challenger.
- **Challenger Roster:**
  1. **Totoy "Mabilis"** — Light, rhythmic jabber with clear windups.
  2. **Kuya Bato** — Heavy guard & powerful straights (rewards slipping and parrying).
  3. **Ate Kidlat** — Fast 1-2 combinations and quick step-ins (rewards range control and parries).
  4. **Mang Kanor "Hari ng Kanto"** — Barangay champion who mixes jabs, straights, guards, and counter-punches.
- **Win Condition & Stars:** Defeat all 4 challengers to win the belt. 1★ Defeat 2+ challengers (or win with low HP), 2★ Clear all 4 challengers, 3★ Clear all 4 challengers with a high score (clean parries, slip-counters, and fast KOs).

## Controls & Core Combat Mechanics

Both fighters remain locked facing each other along the ring axis (angled cleanly for the isometric camera so both fighters, gloves, and slips read clearly):

| Input | Action | Behavior |
| --- | --- | --- |
| `W` / `ArrowUp` | **Step Forward** | Close distance toward opponent into Jab / Straight range. |
| `S` / `ArrowDown` | **Step Back** | Retreat along the fight line to bait whiffs and recover stamina. |
| `A` / `ArrowLeft` | **Slip Left** | Quick lateral weave (`0.32s`, cooldown `0.48s`, light stamina cost). |
| `D` / `ArrowRight` | **Slip Right** | Quick lateral weave (`0.32s`, cooldown `0.48s`, light stamina cost). |
| `J` / `1` / Button 1 | **Jab** | Fast lead-hand punch (short windup `0.15s`, medium reach, low stamina). Interrupts opponent windup; great for combos & counters. |
| `K` / `2` / Button 2 | **Straight** | Heavy rear-hand cross (telegraphed windup `0.30s`, longer reach, high damage & guard pressure). Punishes staggered/parried opponents. |
| `L` / `Space` / `3` / Button 3 | **Guard / Parry** | **Tap** just before impact (`0.22s` window) to **Parry**; **Hold** to **Guard**. |

### Combat Interactions
- **Parry (Tap Guard):** Timing the guard press within `0.22s` of an incoming hit negates all damage, refunds stamina, flashes a gold spark + hitstop, and **staggers** the attacker for `0.85s` (your next punch deals `1.5×` counter damage).
- **Guard (Hold Guard):** Reduces incoming damage by `75%` and drains stamina on impact. If a blocked hit empties stamina, the defender suffers a **Guard Break** (`0.75s` stagger).
- **Slip / Weave (Left / Right):** Cleanly dodges **Straight** punches and reduces **Jab** tracking (narrower hit check). Evading an attack with a slip opens a `0.45s` **Slip Counter** window where your next Jab or Straight deals `1.35×` damage and awards bonus points.
- **Stamina:** Regenerates passively when not punching, slipping, or holding guard (faster when stepping back / idle). Running dry prevents heavy attacks and exposes you to Guard Break.

## Visuals & Readability

- **Setting (*Boksing sa Kanto*):** Makeshift street boxing ring on barangay asphalt — chalk ring boundary, 4 timber corner posts with red/blue corner pads, taut hemp ropes, folding chairs, fiesta buntings, and animated low-poly barangay spectators cheering on hits and knockdowns.
- **Fighters:** Custom low-poly boxing rigs (using `CharacterRig` extended or paired with oversized colored boxing gloves — crimson for player, distinct challenger colors for AI).
- **Telegraphs & Feedback:**
  - **Jab telegraph:** Quick lead-glove draw-back + subtle pale-blue flash.
  - **Straight telegraph:** Deep rear-shoulder coil + warm amber-red glove glint + ground lunge indicator.
  - **Parry / Guard:** Raised gloves in front of face; brief gold ring pulse during active parry window.
  - **Hit / Counter / Knockdown:** Impact sparks, directional knockback, camera shake, micro-hitstop, floating HUD toasts (`PARRY!`, `SLIP COUNTER!`, `GUARD BREAK!`, `KNOCKDOWN!`).
- **HUD:**
  - Top-left status card showing Round / Challenger, Timer, Player HP & Stamina, Opponent HP & Stamina, and Score.
  - Bottom-center 3-button action bar (`Jab`, `Straight`, `Guard / Parry`) reusing `Hud.setActionButtons`, extended with optional `onRelease` so holding the Guard/Parry button on mouse/touch works identically to holding `L` / `Space` / `3`.

## Architecture & File Plan

All combat rules and AI live in pure TypeScript modules with zero Three.js/DOM imports:

- `src/core/types.ts` — Add `'street-boxing'` to `GameId`.
- `src/core/input.ts` — Add `KeyJ`, `KeyK`, `KeyL` to `GAME_KEYS` and expose a clean `isHeld(...codes)` helper so scenes can poll held action keys (like Guard) without bypassing `InputDevice`.
- `src/ui/hud.ts` — Add optional `onRelease?: () => void` to `HudActionButton` for holdable buttons (`pointerup` / `pointercancel` / `pointerleave`).
- `src/games/catalog.ts` — Register `'street-boxing'` (`title: 'Street Boxing'`, color `0xd62828`, roles: `1v1 Bout` and `Barangay Gauntlet`).
- `src/games/registry.ts` — Register `'street-boxing': createStreetBoxing`.
- `src/hub/hub-layout.ts` — Add the `'street-boxing'` portal pad in an open collider-free spot (e.g. Barangay Hall plaza `{ x: -14, z: -16.5 }`, verified by `hub-layout.test.ts`) and signpost entry.
- `src/games/street-boxing/`:
  - `types.ts` — Ring constants, fighter state, attack/slip/guard/parry/stagger/knockdown enums, challenger profiles, bout state, and simulation event types.
  - `sim.ts` — Pure fixed-timestep simulation: 1D footwork & distance clamping, jab/straight startup/active/recovery frames, parry window vs guard chip & guard break, slip evasion & slip-counter bonus, stamina regen, knockdowns, 3-round timer / decision, 4-challenger gauntlet progression, scoring & stars.
  - `ai.ts` — Configurable `BoxerBrain` driven by challenger profiles (range management, jab/straight mixups, defensive guard/slip reactions, fair telegraphed attack cadence).
  - `scenery.ts` — Makeshift barangay street boxing ring (ropes, corner posts, chalk mat, spectators, neighborhood props).
  - `view.ts` — Three.js fighters with boxing gloves, procedural punch/slip/guard/stagger/knockdown animations, telegraph glints, overhead/ring health & stamina bars, impact VFX.
  - `feedback.ts` — Web Audio SFX (`whoosh`, `thud`, `tag`, `point`, `go`, `win`, `lose`), HUD toasts, flashes, camera shake, hitstop.
  - `index.ts` — `createStreetBoxing(ctx, role)` wiring `WASD`/Arrows, `J`/`K`/`L`/`1`/`2`/`3`/`Space`, clickable/holdable HUD buttons, and isometric boxing camera.
  - `sim.test.ts` — Vitest unit tests covering range/footwork, jab vs straight, parry stagger & counter multiplier, guard chip & guard break, slip dodging straight & slip-counter bonus, 3-round decision/TKO, and 4-challenger gauntlet progression.
- `src/core/best-scores.test.ts` — Update catalog fixture & max star count (`51` stars across 8 games / 17 modes).
- `README.md` — Document Street Boxing in the games table and project structure.

## Implementation Checklist

- [x] Add `'street-boxing'` to `GameId` (`src/core/types.ts`), catalog (`src/games/catalog.ts`), and update `src/core/best-scores.test.ts`.
- [x] Add `KeyJ`/`KeyK`/`KeyL` + `isHeld` to `src/core/input.ts` and optional `onRelease` hold support to `HudActionButton` (`src/ui/hud.ts`).
- [x] Implement pure simulation (`src/games/street-boxing/types.ts`, `src/games/street-boxing/sim.ts`) and AI (`src/games/street-boxing/ai.ts`).
- [x] Write unit tests (`src/games/street-boxing/sim.test.ts`) and verify with `npm test`.
- [x] Build 3D ring scenery, fighter view/animations, feedback, and scene wiring (`scenery.ts`, `view.ts`, `feedback.ts`, `index.ts`) and register in `src/games/registry.ts`.
- [x] Add the Street Boxing portal pad and signpost to `src/hub/hub-layout.ts` and verify `hub-layout.test.ts`.
- [x] Update `README.md` and run `npm run typecheck`, `npm test`, and `npm run build`.
