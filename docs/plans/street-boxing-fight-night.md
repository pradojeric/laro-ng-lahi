# Street Boxing — Fight Night-style update

Make Street Boxing look and feel like a simplified Fight Night: a close broadcast camera, two-handed punching with head/body targeting, a health-vs-damage model, haymakers, flash knockdowns with slow-mo replays, and judges' scorecards. All original art and names; only the genre feel is borrowed.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Camera | Low, close perspective "broadcast" side camera that tightens on exchanges |
| Controls | Two hands + hold modifiers (J lead, K rear) |
| Keys | Shift = hook, guard held = uppercut, S held = body shot, hold punch = haymaker |
| Touch | Full support: every punch reachable from HUD buttons |
| Systems | Health vs damage, haymaker, flash KO + slow-mo replay, judges' scorecards |
| Presentation | Light polish: round banners, hit-stop, flashes, sound. No intro or corner screen |
| Gauntlet | Rounds everywhere: each challenger becomes a 2-round fight judged on cards |
| WIP arms | Committed first (`854ff4d`) |

## Defaults I chose (tell me if any are wrong)

| Topic | Default |
| --- | --- |
| Stance | Orthodox for everyone: lead = left hand, rear = right hand. Hook side comes from the hand, not the slip. |
| Slip + punch | Still throws a hook (from the hand pressed) as a counter shortcut, so the current slip→hook flow survives. |
| Haymaker input | A punch fires on press as now. If the key is still held when its windup ends, the windup stretches into a charge (up to 0.45s) and releases as a haymaker. A quick tap never charges. Hooks, straights and uppercuts can be haymakers; jabs cannot. |
| Body shot + S | S also steps back. Punches already freeze footwork, so holding S + a punch throws to the body; between punches you drift back. If that feels bad in play-testing, I switch the body modifier to Ctrl/Alt. |
| Health vs damage | HP regenerates toward a ceiling after 1.5s without taking a clean hit. Each clean head hit lowers that ceiling by 35% of its damage; it never comes back during the fight (between rounds the ceiling heals a little). |
| Body shots | Lower head damage (×0.7) but drain the target's stamina and lower its max stamina (permanent for the fight). Blocked only by a *low* guard: guard + S. |
| Flash KO | A counter (parry, slip or jab interrupt) or a haymaker that lands clean on a fighter under 20% of max HP knocks them down at once, regardless of the hit's damage. |
| Slow-mo replay | On every knockdown, the last ~1.5s replays at 0.3× from the broadcast camera, then the 10-count starts. Any key skips it. |
| Judges | Three judges score each round 10-9 (10-8 with a knockdown, 10-10 if within 5% on points). Each judge weighs clean hits, power and ring control slightly differently (seeded). Unanimous / split / majority decision or draw. |
| Bout length | Bout: 3 × 45s (unchanged). Gauntlet: 2 × 40s per challenger, heal between challengers as now. |
| Camera fallback | Portrait/small screens pull the camera back so both fighters stay in frame; the knockdown zoom is landscape-only. Knockdown push-in is a lens zoom so the camera never moves inside the ropes. |
| Dependencies | None. |
| Tests | The punch input changes shape (`jab`/`straight` → `lead`/`rear` + modifiers), so existing street-boxing tests that build inputs must be updated to the new shape. I keep their intent and assertions; if any test looks wrong under the new rules I'll stop and ask. |

## Design

### Inputs (`types.ts`, `index.ts`)

```ts
interface BoxerInput {
  forward: number;      // W/S
  slip: Side;           // A/D, edge
  lead: boolean;        // J pressed (edge)
  rear: boolean;        // K pressed (edge)
  leadHeld: boolean;    // for haymaker charge
  rearHeld: boolean;
  hookMod: boolean;     // Shift held
  bodyMod: boolean;     // S held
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

View-side ring buffer of fighter snapshots (~1.5s at 30Hz). Sim adds a `replay` sub-phase before the knockdown count (fixed length, skippable). View plays snapshots back at 0.3× and the camera orbits.

### Polish (`feedback.ts`, `view.ts`)

Round-start and round-end banners, hit-stop scaled by damage (longer on haymakers/flash KOs), body-shot and haymaker sounds, bigger impact flashes, sweat spray on head shots, low-health "wobble" when the ceiling is low.

### AI (`ai.ts`)

Throws lead/rear and hook/uppercut via the new inputs, mixes body shots (more against a high guard), charges haymakers when the foe is tired or dazed, low-guards when it reads body shots, and backs off to regen when its ceiling is low. Tougher challengers do more of all of this.

### File sizes

`index.ts` (321) and `view.ts` (~515) are the largest. Camera, replay, damage and judges go in new files so neither passes ~600; the HUD button builders move out of `index.ts` into `hud-buttons.ts` if it grows past 450.

## Checklist

Each phase is playable on its own; I play-test in the in-app browser after each and run `typecheck`, `test` and `build`.

- [x] **1. Broadcast camera** — `cameraRig` hook in `GameScene`/`SceneManager`, perspective camera, Street Boxing rig, portrait fallback.
- [ ] **2. Two-hand controls** — new `BoxerInput`, punch resolution, hand-based hook sides, keyboard + touch buttons, help text, update tests to the new input shape.
- [ ] **3. Body shots** — target on attacks, low guard, stamina drain + max-stamina loss, tests.
- [ ] **4. Health vs damage** — `damage.ts`, HP ceiling + regen, overhead bar shows ceiling, tests.
- [ ] **5. Haymakers** — charge phase, visuals (glove glow, wind-up lean), tests.
- [ ] **6. Flash KO + slow-mo replay** — flash rule, `replay` phase, `replay.ts`, skip input, tests.
- [ ] **7. Judges' scorecards + gauntlet rounds** — `judges.ts`, round cards in HUD between rounds, decisions, 2-round gauntlet, result screen, tests.
- [ ] **8. AI update** — new punches, body work, haymakers, low guard, tests.
- [ ] **9. Light polish** — banners, hit-stop, sounds, flashes.
