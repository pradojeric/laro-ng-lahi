# Patintero — Guard Role AI Improvements

Improve both AIs active when the player chooses the **guard** (`it`) role in Patintero:
1. **AI teammate guards** (`src/games/patintero/ai.ts`) — coordinate and funnel the runner toward the player without stealing all the tags.
2. **Opponent Runner AI** (`src/games/patintero/runner-ai.ts`) — smarter feints and momentum reading, dynamic lane/path choices with patotot and next-line awareness, tactical stamina/dodge use, and clean retreat/reset behavior instead of freezing at lines.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Scope | Both opponent Runner AI and AI teammate guards (guard role only; runner-role guard AI stays unchanged) |
| Pain points | Teammate guards feel passive / don't coordinate (locked at level 0); runner acts awkwardly or freezes when blocked at a line or near the patotot |
| Runner AI goals | Momentum-reading feints & baiting; dynamic lane choices with patotot + next-line awareness; smarter stamina, dodge timing, and retreating/resetting when trapped |
| Teammate Guard AI balance | Support and funnel the runner (cover open halves, pressure with patotot) without stealing all the player's tags |

## Design

### 1. Teammate Guard AI (`src/games/patintero/ai.ts`, `src/games/patintero/index.ts`)

Keep `guardLevel(s)` at `0` in `sim.ts` so guard movement speeds stay fair and level-0 runner-role tuning is untouched. Pass the player's currently controlled guard id (`controlledId?: string | null`) into `GuardBrain.think(s, dt, controlledId)`.

When `s.playerRole === 'guard'`:
- **Second-line funneling:** The line guard immediately behind the active front line proactively covers the half left open by the front guard (`cover = -(Math.sign(first.pos.x) || 1) * (COURT.halfWidth * 0.55)`) with a strong teamwork bias (`0.65`) even before the runner enters `lineAwareness`. If the runner slips past the player, the teammate is already positioned to contest the open lane.
- **Back-line readiness:** Lines further back drift smoothly back toward center (`x = 0`) instead of staying stranded near a sideline from an earlier play.
- **Patotot pressure (support, not sniping):** When the player controls a line guard, the patotot tracks the runner's `z` across the full court width (discouraging free cross-center lane switches) at its base level-0 speed with zero velocity-lead, so it pinches and funnels rather than stealing tags before the player can act.
- **Manual switch (`Q`) fallback:** If the player switches away from the front line (e.g., to play patotot), the AI front-line guard uses a slightly tighter reaction window (`0.13s`) while keeping `lead = 0`, so the front line holds steady without overshadowing the player.

### 2. Opponent Runner AI (`src/games/patintero/runner-ai.ts`)

Upgrade `RunnerBrain` while keeping its public interface (`new RunnerBrain(rng?)`, `think(s, dt)`, `runnerSkillFor(level)`) compatible:

- **Guard velocity tracking:** On each reaction tick, estimate lateral velocity of line guards and `z` velocity of the patotot so the runner reads guard momentum, not just static positions.
- **Dynamic lane scoring:** Replace the two fixed lanes (`±2.2`) with candidate `x` lanes across the court (`[-2.4, -1.5, 0, 1.5, 2.4]`), scored by:
  - Clearance from the front line guard's projected `x` (accounting for guard momentum at higher levels)
  - Patotot danger penalty for crossing or lingering near `x = 0` when the patotot is close in `z` (projected)
  - Next-line lookahead bonus for aligning with the open half of the second line ahead
  - Small travel-cost bias to avoid lateral jitter
- **Fluid state machine (`approach` | `feint` | `break` | `retreat`):**
  - `approach`: Steers toward the highest-scoring lane. Breaks immediately without stopping if the gap is already wide enough; otherwise slows near `STANDOFF` to bait/read the guard.
  - `feint`: Commits visibly to one side, watching the front guard's velocity. Cuts back to the newly opened lane as soon as the guard bites or the feint timer ends (with an optional double-feint at higher levels).
  - `break`: Pushes through the chosen lane. If the guard closes the gap right at the line, **never freeze at `forward = 0`**: either dodge sideways if off cooldown and a gap exists, or switch to `retreat`.
  - `retreat`: Backs off ~1.2–1.6m from the line while shifting laterally away from the guard and patotot, then re-enters `approach` on a fresh angle.
- **Tactical stamina & dodge:**
  - Conserve stamina during open approaches (only sprint in open space when stamina > 0.65 and not exhausted); save sprint for `break` and `retreat`, releasing below 0.15 stamina to avoid exhaustion.
  - Use dodge only for tight crossings (post-feint cut-backs or emergency sidesteps when a guard closes during `break`).

### 3. Balance & Verification

- Keep `playerRole === 'runner'` behavior completely unchanged.
- Verify with unit tests in `ai.test.ts` and `runner-ai.test.ts` covering:
  - Teammate funneling, back-line recentering, and patotot support in guard role
  - Runner dynamic lane selection, momentum-reading feints, retreat instead of freezing when blocked, stamina conservation, and patotot avoidance
  - Simulated full guard-role rounds confirming active defense clearly beats idle defense and scores remain well-paced relative to the 8 / 11 / 14 tag star thresholds

## Checklist

- [x] Update `GuardBrain` in `src/games/patintero/ai.ts` with guard-role teammate support/funneling and pass `controlled` from `src/games/patintero/index.ts`
- [x] Upgrade `RunnerBrain` in `src/games/patintero/runner-ai.ts` with guard momentum tracking, dynamic lane scoring, retreat-on-block state, and tactical stamina/dodge management
- [x] Add and update tests in `src/games/patintero/ai.test.ts` and `src/games/patintero/runner-ai.test.ts`
- [x] Run `npm run typecheck`, `npm test`, and `npm run build` and verify everything passes
