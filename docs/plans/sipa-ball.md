# Sipa Ball (Sipa-Bola Street Kickball)

A standalone 6th game in *Laro ng Lahi*: Filipino street kickball (*sipa-bola*) played with a bouncy rubber ball (*bolang goma*) on a barangay plaza diamond. Features a full **5v5 Match** (switching Kicking & Fielding each half-inning) and an arcade **Kick Derby** mode.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Placement | Standalone 6th game (`sipa-ball`) with its own glowing portal pad in the barangay hub. |
| Modes | `standard`: **5v5 Match** (3 innings + extra-inning tiebreaker, 3 outs per half-inning). `it`: **Kick Derby** (Home Run / Kick Derby arcade mode). |
| Outs | Classic Filipino street kickball: fly catch (before bounce), force-out on base, pegging an off-base runner (*tama*), and 3-strike strikeout. |
| Kicking controls | Pitcher rolls the ball toward home plate; aim with mouse (or `WASD` fallback), time `Space` / Click at the plate sweet spot, then run bases with `WASD` + `Shift` sprint. |
| Fielding controls | Aim & roll the pitch (speed/curve) when pitching; once kicked, control the nearest fielder (`WASD` + `Shift`) to field/catch and aim + throw (`LMB` / `Space`) to a base or at a runner to peg (*tama*). |

## Defaults I chose (tell me if any are wrong)

| Topic | Default |
| --- | --- |
| Diamond size | 10 m between bases (compact barangay street/plaza scale so plays stay fast and readable in isometric view), outfield fence arc at 22 m from home plate. |
| 5v5 positions | Pitcher (covers Home on plays at the plate), 1st Base, 2nd/Shortstop, 3rd Base, Deep Outfielder — ensuring every base has force-out coverage. |
| Innings & tiebreaker | 3 full innings (Top = Player kicks, Bottom = Rival kicks). If tied after 3, sudden-death extra innings until one side leads at the end of a full inning (or walk-off in bottom). |
| Foul balls | Ball landing outside the 1st/3rd foul lines (or rolling foul before passing 1st/3rd) is a Foul: counts as a strike up to 2 strikes; never strikes you out on 2 strikes. |
| Fly catch & tag-up | Catching a fair or foul fly ball before its first bounce retires the kicker immediately. Existing runners on base auto-hold until the ball bounces or is caught (no unfair double-play traps from accidental drift); after a catch, runners may advance at their own risk. |
| Pegging (*tama*) & tag-outs | Pegging counts when an off-base runner (outside a 0.75 m safe radius around their base) is hit by a live throw (`bounces === 0`, speed above minimum); safe runners on base cannot be pegged. A fielder holding the ball can also tag an off-base runner on contact. Missed peg throws stay live so runners can advance on an overthrow. |
| Base-running UX & corridor | On a fair kick, you control the batter directly (`WASD` + `Shift`) within a 2.5 m corridor along the basepaths (room to dodge pegs without cheesing into the outfield). Releasing `WASD` inside a base's 0.75 m safe zone snaps/holds you safely on that base; `E` holds all runners. No passing or stacking: if you reach an occupied base, the lead AI runner automatically advances. |
| End-of-play (dead-ball) | Live play ends and resets for the next pitch when: (a) the pitcher holds the ball near the mound and all runners are safely settled on base, (b) the 3rd out is recorded (triggering side change), or (c) a home run clears the 22 m fence in the air (all runners auto-score). |
| Fielder switching | Automatically switches control to the fielder closest to the live ball (or its predicted landing spot), with a bright ring under your active fielder. Press `E` to cycle if needed. |
| Pitching controls | While pitching, move mouse (or `A`/`D`) to pick lane & slight curve, tap or hold `LMB`/`Space` (short = slow changeup, medium = standard, long = fast roll). |
| Kick Derby format | 10 outs (any non-home-run fair ball or 3-strike strikeout = 1 out; swinging & missing or taking a pitch down the middle = strike; fouls don't cost an out). Home runs beyond the 22 m fence score by landing distance: `22–26 m` Over the Fence (10 pts), `26–30 m` *Kanto* Shot (20 pts), `30 m+` *Bubong* / Roof Shot (35 pts) × streak multiplier (`x1`–`x4`), plus a glowing *Bolang Ginto* (2× points) every 5th pitch. |
| Star thresholds | **5v5 Match** (score = runs scored + win bonus 3): 1★ = 3, 2★ = 6, 3★ = 10. **Kick Derby**: 1★ = 120, 2★ = 260, 3★ = 420. |
| Hub pad layout | Rebalance the 6 glowing pads in a clean symmetric arc around the plaza gazebo so all 6 fit with generous spacing and zero collider overlap. |

## Visual & Cultural Identity

- **Arena (`scenery.ts`):** Warm golden-afternoon barangay plaza diamond (`mood: 'afternoon'`, `groundTexture: 'court'` + sandy dirt infield diamond). Crisp white chalk foul lines, base paths, batter's box, and pitcher's circle; flat rubber/chalk bases; low chain-link/bamboo outfield fence with hand-painted distance markers (`15m`, `22m HR`); surrounding barangay houses, sari-sari store, parked tricycle, wooden spectator benches, overhead fiesta *banderitas*, and ambient floating motes.
- **Ball (*Bolang Goma*):** Procedural low-poly red-and-cream striped rubber kickball (visually distinct from *Sipa*'s metallic *tingga* washer + plastic tails), with squash-and-stretch on kick/bounce, spin rotation, and a crisp ground shadow + landing ring.
- **Teams:** 5 Blue-team players (player's side, blue jerseys + cap on controlled player) vs. 5 Red-team rivals (red jerseys + headbands), built with existing `CharacterRig`.
- **Tagalog Callouts (HUD toasts):** `"Swak!"` (sweet-spot kick), `"Home Run!"`, `"Tama!"` (peg out), `"Huli!"` (fly catch), `"Out!"`, `"Safe!"`, `"Strike!"`, `"Foul!"`, `"Palit-Taya!"` (side change), `"Panalo!"` / `"Talo!"`.
- **Audio:** Uses existing Web Audio `AudioEngine` SFX (`thud` rubber kick/bounce, `whoosh` fast pitch/throw, `point` run/HR, `tag` peg/force-out, `whistle` inning/game end, `tick` countdown, `win`/`lose`) and `'game'` fiesta tune. Add one optional hollow rubber-kick `'kick'` or reuse layered `thud` + `whoosh` if keeping `SfxName` minimal.

## Controls & HUD

### Controls (using existing `InputCommand`)

| Phase | Input | Action |
| --- | --- | --- |
| **Kicking (at plate)** | `Mouse` (or `WASD` fallback) | Aim spray direction (left / center / right) |
| **Kicking (at plate)** | `Space` / `Left Click` | Kick as ball enters home-plate timing ring (green = Sweet Spot *Swak*, yellow = Good) |
| **Base-running** | `WASD` / `Arrows` + `Shift` | Run bases / sprint / dodge pegs |
| **Base-running** | `E` | Hold runners on their current base |
| **Pitching** | `Mouse` / `A` `D` | Aim pitch lane & curve |
| **Pitching** | `Space` / `Left Click` (tap/hold) | Roll pitch (slow / medium / fast) |
| **Fielding (live play)** | `WASD` / `Arrows` + `Shift` | Move active fielder to catch / field ball |
| **Fielding (with ball)** | `Mouse` + `Space` / `Left Click` | Aim & throw to nearest base under cursor (force-out) or directly at a runner (*tama*) |

### HUD & On-Field Indicators

- **Status panel (5v5 Match):**
  - Score & stars: `You 2 - 1 Rival  ★☆☆`
  - Inning & half: `Inning 2/3 · Top (Kicking)` or `Bottom (Fielding)`
  - Count & outs: `Outs: ●●○ · Strikes: ●○○`
  - Base diamond text indicator: `Bases: [1B● 2B○ 3B●]`
  - Context goal line (e.g., `"Time your kick on green!"`, `"Run to 1st! Hold E to stop."`, `"Throw to 1st or peg the runner!"`).
- **Status panel (Kick Derby):**
  - `Score: 180  ★☆☆`
  - `Home Runs: 5 · Streak: 3 (x2)`
  - `Outs Left: 6 / 10`
  - Context prompt (`"Bolang Ginto! 2x points!"` / `"Kick on green for max distance!"`).
- **3D diegetic indicators (`view.ts`):**
  - Home-plate timing ring (gray → yellow → green on sweet spot).
  - Subtle dashed aim arrow from home plate (kicking) or fielder (throwing).
  - Pulsing landing ring on the ground for fly balls.
  - Glowing ring under the currently controlled fielder or runner.

## Architecture & Module Split

To keep every file well under the 500-line soft target (1000-line hard ceiling) and maintain the repo's strict pure-sim / 3D-view separation:

```text
src/games/sipa-ball/
  diamond.ts      # Diamond geometry, base coords, foul-line & HR-fence math, path helpers (~130 lines)
  ball.ts         # Pure 3D rubber ball physics: pitch roll, gravity, bounce, drag, landing prediction (~180 lines)
  sim.ts          # 5v5 Match state machine: innings, count, kicks, fly/force/peg outs, baserunning, scoring (~420 lines)
  derby.ts        # Kick Derby mode state machine: pitch cadence, HR zones, streaks, golden ball, scoring (~260 lines)
  ai.ts           # Fielding AI (chase, catch, smart force/peg throw), pitching AI, batting & baserunning AI (~320 lines)
  scenery.ts      # Barangay diamond environment: chalk lines, bases, fence, houses, banderitas (~280 lines)
  view.ts         # Shared 3D renderer: bolang goma mesh, 10 CharacterRigs, timing/landing rings, aim arrows (~380 lines)
  feedback.ts     # Maps sim/derby events to AudioEngine SFX, camera shake/hitStop, HUD toasts & flashes (~130 lines)
  index.ts        # createSipaBall(ctx, role) wiring, HUD formatting, dynamic camera focus & zoom (~220 lines)
  ball.test.ts    # Unit tests for ball physics, bounces, foul checks, landing prediction
  sim.test.ts     # Unit tests for 5v5 rules: strikes, fouls, fly catch, force-out, pegging, HR, innings, stars
  derby.test.ts   # Unit tests for Kick Derby outs, distance zones, streak multipliers, golden ball, stars
  ai.test.ts      # Unit tests for AI pitching, fielding throws (force vs peg), and batting/baserunning
```

## Integration Points

1. **`src/core/types.ts`**: Add `'sipa-ball'` to `GameId` union.
2. **`src/games/catalog.ts`**: Add `GAME_CATALOG['sipa-ball']`:
   - `title: 'Sipa Ball'`
   - `color: 0x52b788` (vibrant fiesta green, clearly distinct from Agawan Base red `0xe63946`, Sipa teal `0x2ec4b6`, and the other 3 pads)
   - `roles.standard`: `{ label: '5v5 Match', blurb: 'Full 5v5 street kickball. Kick, run bases, catch flies, force out, or peg runners across 3 innings.' }`
   - `roles.it`: `{ label: 'Kick Derby', blurb: 'Blast pitched rubber balls past the barangay fence. Chain home runs for streak multipliers before 10 outs.' }`
3. **`src/games/registry.ts`**: Register `'sipa-ball': createSipaBall` in `GAME_FACTORIES`.
4. **`src/hub/hub-scene.ts`**: Add `'sipa-ball'` to `PADS` and rebalance the 6 pad positions in an even arc around the plaza gazebo (clear of buildings, trees, hoop, and south spawn).
5. **`src/ui/menu-modals.ts`**: Update the hardcoded game list in `renderCredits()` to include Sipa Ball (`Scores & Stars` and `How to Play` already auto-populate from `GAME_CATALOG`).
6. **`src/core/best-scores.test.ts`**: Add `'sipa-ball'` to the mock `Record<GameId, ...>` catalog in `countTotalStars` test.
7. **`README.md`**: Add Sipa Ball to the Games & Modes table once implemented.

## Checklist

- [x] `diamond.ts` & `ball.ts`: diamond geometry, foul/HR checks, 3D rubber ball physics, landing prediction + `ball.test.ts`
- [x] `sim.ts`: 5v5 Match state machine (pitching, kicking, strikes/fouls, fly catch, force-out, pegging, baserunning, innings, stars) + `sim.test.ts`
- [x] `derby.ts`: Kick Derby state machine (10 outs, distance zones, streaks, golden pitch, stars) + `derby.test.ts`
- [x] `ai.ts`: AI pitcher, fielders (catch / force / peg decisions), batters, and base runners + `ai.test.ts`
- [x] `scenery.ts`: barangay kickball diamond, chalk lines, bases, outfield fence, props, banderitas
- [x] `view.ts` & `feedback.ts`: *bolang goma* model, 10 character rigs, timing/landing/aim rings, SFX/shake/toasts
- [x] `index.ts`: scene factory for both modes, HUD status/diamond indicator, dynamic camera focus & zoom
- [x] Wire integration points: `types.ts`, `catalog.ts`, `registry.ts`, `hub-scene.ts`, `menu-modals.ts`, `best-scores.test.ts`, `README.md`
- [x] Run `npm run typecheck`, `npm test`, and `npm run build`
- [ ] Play-test both 5v5 Match and Kick Derby in the browser (with your OK)
