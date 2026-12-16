# Street Boxing — Fight Night-style update

Make Street Boxing look and feel like a simplified Fight Night: a close broadcast camera, two-handed punching with head/body targeting, a health-vs-damage model, haymakers, flash knockdowns with slow-mo replays, and judges' scorecards. All original art and names; only the genre feel is borrowed.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Camera | Low, close perspective "broadcast" side camera that tightens on exchanges |
| Controls | Two hands + hold modifiers (J lead, K rear) |
| Keys | A/D step out/in (matches the side camera), W/S slip, Shift = hook, guard held = uppercut, Ctrl held = body shot, hold punch = haymaker |
| Touch | Full support: every punch reachable from HUD buttons |
| Systems | Health vs damage, haymaker, flash KO + slow-mo replay, judges' scorecards |
| Presentation | Light polish: round banners, hit-stop, flashes, sound. No intro or corner screen |
| Gauntlet | Rounds everywhere: each challenger becomes a 2-round fight judged on cards |
| WIP arms | Committed first (`854ff4d`) |

## Defaults I chose (tell me if any are wrong)

| Topic | Default |
| --- | --- |
| Stance | Orthodox for everyone: lead = left hand, rear = right hand. Hook side comes from the hand, not the slip. Lead hooks and uppercuts wind up 12% faster and hit 15% lighter than rear ones. |
| Slip + punch | Still throws a hook (from the hand pressed) as a counter shortcut, so the current slip→hook flow survives. |
| Haymaker input | A punch fires on press. If its button is still held when the windup ends, it charges (up to 0.45s; it fires on its own at max) and releases as a haymaker; under 0.12s of charge it's a normal punch. Jabs never charge. Full charge: +80% damage, +60% guard drain, +50% knockback, +50% stamina cost, +0.25s recovery. Any clean hit breaks a charge (counts as an interrupt). The AI never parries a charge: it jabs to break it, covers up, or backs out of range. An orange ground ring pulses while charging, since the player's rear glove is hidden behind the body from the side camera. |
| Body key | Ctrl (moved off S when movement became A/D and slips W/S). On macOS, Ctrl + Space may switch input source, so L is the safer guard key for a low guard there. |
| Health vs damage | HP regenerates at 3/s toward a ceiling after 1.5s without a clean hit (blocked chip doesn't reset the wait). Each clean head hit lowers the ceiling by 35% of its damage, never below 25% of max HP; body shots don't. Round breaks restore 10 ceiling; each gauntlet challenger starts a fresh ceiling. Get-up HP is capped at the ceiling. |
| Body shots | ×0.7 HP damage, drain 1.6× base damage from stamina, and lower max stamina by 0.35× base damage for the fight (floor 50; the player's resets per gauntlet challenger). Blocked only by a *low* guard (guard + Ctrl), which leaves the head open. The stamina bar fills against 100, so lost max stamina shows. |
| Flash KO | A clean counter (parry or slip), a haymaker, or a hit that breaks the defender's haymaker charge, landing on a fighter who was under 20% of max HP *before* the hit, knocks them down at once regardless of the hit's damage. Plain jab interrupts of a windup don't count: with them, blind jab/straight mashing beat the Bout 5/10 times in the exploit test. |
| Slow-mo replay | On every knockdown (including fight-ending ones; not count-outs): 0.7s of the live fall, then the last 1.2s of fighting replays at 0.3× with a slow camera orbit, holding 0.6s on the fall (~5.3s total). Then the count starts, or the result screen shows. J / K / L / Space / Enter or a Skip button skips it after a 0.4s lockout; a skip press never counts as a get-up mash. |
| Judges | Three judges score each round 10-9 (a point more off per knockdown suffered, floor 7; 10-10 if within 5%, with tallies under 40 treated as 40). Each judge's tally is round points (which already count clean hits, counters, combos) plus power hits and ring control (seconds pressing forward or pinning the other fighter on the ropes), weighted differently: an all-rounder, a power judge, a ring-control judge. Fixed weights, not seeded, so results are reproducible. Unanimous / split / majority decision or draw. A Bout draw is a non-win ("Draw!"); in the Gauntlet a draw advances the player ("Barangay rules"), as ties did before. Round break is 3.5s so the card can be read. |
| Bout length | Bout: 3 × 45s (unchanged). Gauntlet: 2 × 40s per challenger (was 1 × 60s), heal between challengers as now; `maxRounds` is now rounds per fight in both modes. |
| Camera fallback | Portrait/small screens pull the camera back so both fighters stay in frame; the knockdown zoom is landscape-only. Knockdown push-in is a lens zoom so the camera never moves inside the ropes. |
| Dependencies | None. |
| Tests | The punch input changes shape (`jab`/`straight` → `lead`/`rear` + modifiers), so existing street-boxing tests that build inputs must be updated to the new shape. I keep their intent and assertions; if any test looks wrong under the new rules I'll stop and ask. |

## Design

### Inputs (`types.ts`, `index.ts`)

```ts
interface BoxerInput {
  forward: number;      // D in / A out
  slip: Side;           // W away from camera / S toward it, edge
  lead: boolean;        // J pressed (edge)
  rear: boolean;        // K pressed (edge)
  leadHeld: boolean;    // for haymaker charge
  rearHeld: boolean;
  hookMod: boolean;     // Shift held
  bodyMod: boolean;     // Ctrl held
  guardHeld: boolean;   // L/Space
}
```

Punch resolution (in priority order): slipping → hook; Shift → hook; guard → uppercut; else jab (lead) / straight (rear). `bodyMod` sets the target on any of them.

Touch HUD: Lead, Rear, Guard (hold), plus **Hook** and **Body** toggle-hold buttons. Haymaker = keep holding Lead/Rear.

### Punch model (`punches.ts`, `combat.ts`)

`ActiveAttack` gains `hand: 'lead' | 'rear'`, `target: 'head' | 'body'`, `charge: number` (0..1). Hook side = hand side. Damage/points multipliers for body and haymaker live in `punches.ts` as data. New `charge` phase between windup and active while the key is held.

### Damage (`damage.ts`, new)

`FighterState` gains `hpCeiling`, `sinceHit`, `maxStaminaCap`. One unit owns: applying a clean hit (HP, ceiling, body drain), regen toward the ceiling, and flash-KO checks. `combat.ts` calls into it instead of editing `hp` directly.

### Judges (`judges.ts`, new)

Tracks per-round stats per fighter (clean hits, power hits, body hits, knockdowns, time pressing forward). At round end each judge scores 10-9/10-8/10-10. `StreetBoxingState` gains `cards: RoundCard[]`. Decision at the end of the last round uses the cards; result screen shows the three totals and the decision type. Replaces the points-only time-up in both modes (points stay as the score for stars).

### Gauntlet rounds (`gauntlet.ts`, `match.ts`)

Each challenger: 2 rounds with a round break. Winning on cards or by KO/TKO advances; losing on cards ends the run.

### Camera (`core/`, `street-boxing/camera.ts` new)

`GameScene` gets an optional `cameraRig?(dt): { position, target, fov }`. When present, `SceneManager` renders with a shared `PerspectiveCamera` instead of the isometric one and keeps shake working. Other games are untouched. Street Boxing's rig: low (≈1.6m), side-on at a slight angle, distance eased by fighter gap (tight on exchanges, wider when apart), punch-in on knockdowns, orbit during replays. Occlusion cutout and input raycast take whichever camera is active.

### Replay (`replay.ts`, new)

Ring buffer of deep-copied fighter snapshots, one per fixed tick (60Hz), recorded only during continuous fighting. The sim has no replay phase: on a knockdown event `index.ts` stops stepping the sim until the replay ends or is skipped, so the existing knockdown/KO rules and their tests are unchanged and fight-ending knockdowns get a replay too (the result screen waits for it). The view renders each frame through `replayState` with slowed dt; the camera cuts in, orbits, and cuts back. HUD text helpers moved from `index.ts` into `hud-text.ts` to keep `index.ts` under 400 lines.

### Polish (`feedback.ts`, `view.ts`)

Round-start and round-end banners, hit-stop scaled by damage (longer on haymakers/flash KOs), body-shot and haymaker sounds, bigger impact flashes, sweat spray on head shots, low-health "wobble" when the ceiling is low.

### AI (`ai.ts`)

Throws lead/rear and hook/uppercut via the new inputs, mixes body shots (more against a high guard), charges haymakers when the foe is tired or dazed, low-guards when it reads body shots, and backs off to regen when its ceiling is low. Tougher challengers do more of all of this.

### Approved gauntlet test change

The time-up test now advances through both rounds and the break. Its four assertions are unchanged. The first round rewards the points leader and the even second round leaves that lead intact on the cards.

### File sizes

`index.ts` (321) and `view.ts` (~515) are the largest. Camera, replay, damage and judges go in new files so neither passes ~600; the HUD button builders move out of `index.ts` into `hud-buttons.ts` if it grows past 450.

## Checklist

Automated checks cover simulation and HUD logic. Browser playtesting is tracked separately.

- [x] **1. Broadcast camera** — `cameraRig` hook in `GameScene`/`SceneManager`, perspective camera, Street Boxing rig, portrait fallback.
- [x] **2. Two-hand controls** — new `BoxerInput`, punch resolution, hand-based hook sides, keyboard + touch buttons, help text, update tests to the new input shape.
- [x] **3. Body shots** — target on attacks, low guard, stamina drain + max-stamina loss, tests.
- [x] **4. Health vs damage** — `damage.ts`, HP ceiling + regen, overhead bar shows ceiling, tests.
- [x] **5. Haymakers** — charge phase, visuals (glove glow, wind-up lean), tests.
- [x] **6. Flash KO + slow-mo replay** — flash rule, `replay` phase, `replay.ts`, skip input, tests.
- [x] **7. Judges' scorecards + gauntlet rounds** — `judges.ts`, round cards in HUD between rounds, decisions, 2-round gauntlet, result screen, tests.
  - [x] Update the gauntlet time-up test to the approved two-round timing.
- [x] **8. AI update** — new punches, body work, haymakers, low guard, tests.
- [x] **9. Light polish** — banners, hit-stop, sounds, flashes, head-hit spray and low-ceiling sway.
- [x] Run the full suite (347 tests), typecheck and production build. Vite warned about the main chunk size.
- [x] Browser playtest of Bout and Gauntlet with persistence disabled at 1280×720 and in a 390×844 frame. Verified keyboard and on-screen attacks, round banner, pause during replay, skip, get-up, count-out and retry. Fixed control overflow, stale instructions, HP rounding, replay timing and falls through the ropes.
- [ ] Check sound by ear and simultaneous touch controls on a physical phone.
