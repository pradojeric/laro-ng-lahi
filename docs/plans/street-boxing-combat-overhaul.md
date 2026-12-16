# Street Boxing — Combat Overhaul Plan

Follow-up to [street-boxing.md](street-boxing.md). Goal: deeper, fairer, better-feeling fights at an **approachable** difficulty (casual players can win the 1v1 Bout; Gauntlet fighters 3–4 are a real test).

Decisions taken from review Q&A: all four areas in scope (exploits/balance, combat depth, feel & AI, fight systems); new punches via **modifiers** on the existing 3 buttons; knockdowns use a **mash-to-get-up** count.

## Review findings this plan fixes

| # | Problem (current code) | Fix |
| - | --- | --- |
| 1 | Parry-mashing: 0.22s window / 0.45s cooldown covers ~50% of time, whiffs cost nothing; parry stagger 0.85s guarantees a 1.5× straight | Parry whiff penalty, shorter stagger |
| 2 | Stamina barely matters (regen 24/s vs straight cost 22) | Regen delay + lower rate, whiffs cost more, low stamina weakens punches |
| 3 | Knockdown heals the downed fighter to 55% HP | Mash get-up; recovered HP shrinks per knockdown |
| 4 | Gauntlet time-up decided by HP ratio → run the clock with guard | Decide by bout points |
| 5 | Only jab/straight; slip left = slip right | Hook (side-aware) + Uppercut |
| 6 | No combos; Ate Kidlat "1-2" AI only throws singles | Cancel windows + AI combo strings |
| 7 | Punch presses during recovery are dropped | 0.18s input buffer |
| 8 | AI reacts frame-perfectly, never parries | Per-profile reaction delay, parry chance, anti-turtle |
| 9 | Ropes and hit streaks have no effect | Rope pin + Dazed state |

## Design

### Controls (modifiers, no new buttons)
| Input | Punch |
| --- | --- |
| `J` | Jab |
| `K` | Straight |
| `J` or `K` **during a slip** (A/D, or buffered within the slip) | **Hook** from the slip side |
| `K` **while holding Guard** (`L`/`Space`, or HUD Guard held + tap Straight) | **Uppercut** out of the shell |

- Rejected "Forward + Straight = uppercut": players hold W to close distance, so plain straights would become unthrowable.
- Slip→hook fits the current flow: `startPunch` already cancels the slip, so a hook "rolls out" of it.
- Mobile caveat: the HUD has no direction pad today, so touch players can't slip and therefore can't hook (unchanged from now). Uppercut works on touch (hold Guard button + tap Straight). Adding a touch D-pad is out of scope.

### Punch roster (rock-paper-scissors)
| Punch | Windup | Reach | Dmg | Beats | Loses to |
| --- | --- | --- | --- | --- | --- |
| Jab | 0.14 | 2.15 | 8 | Hook/Uppercut windups (interrupt) | Parry, slip |
| Straight | 0.30 | 2.68 | 18 | Long range, stamina pressure | Slip (always evades) |
| Hook | 0.22 | 1.85 | 16 | Guard (only 50% blocked — goes around) | Slip **away** from it; slipping **into** it = +25% dmg |
| Uppercut | 0.34 | 1.55 | 24 | Guard (heavy stamina drain → fast guard break), catches any slip | Jab interrupt, range |

Hook side is telegraphed: glowing glove on that side + HUD cue "Hook from LEFT — slip RIGHT!".

### Combos & buffering
- **Input buffer:** a punch press is held for 0.18s and fires on the first tick the fighter can act (fixes dropped inputs in `index.ts`, where `pendingJab/Straight` are cleared even when `startPunch` refuses).
- **Cancel window:** during the first 60% of a punch's recovery, a *different* punch can be started (jab→straight, jab→hook, straight→hook, hook→uppercut). Same punch twice cannot cancel.
- **Combo counter:** each consecutive landed punch in a chain adds +8% damage and +10 pts (cap ×4). HUD toast "3-HIT COMBO!".

### Defense balance
- **Parry:** window 0.18s. A whiffed parry (no punch arrives in the window) sets parry cooldown to 0.8s **and** blocks guard for 0.25s ("parry whiff" — punishable). Parry stagger 0.85 → 0.6s.
- **Guard:** unchanged 75% reduction vs jab/straight, 50% vs hook; uppercut drains 2× guard stamina.

### Stamina
- Regen 24 → 16/s (back-stepping 32 → 22), paused 0.4s after any punch or slip.
- Whiffed punches (out of range or slipped) cost +50% of their stamina cost.
- Below 25 stamina: punches deal 80% damage and windups are 15% slower (visible tired animation).

### Fight systems
- **Mash to get up:** a knockdown starts a 10-count (~6s real time, count shown in HUD). The downed player mashes any punch/guard key or HUD button to fill a get-up meter; required presses grow per knockdown (12 / 18 / 26). Getting up earlier gives more HP (40% → 20% of max, lower each knockdown). Failing the count = KO. AI gets up on a scripted time that grows each knockdown, at 40/30/20% HP. Existing rules kept: 3 knockdowns in the bout or 2 in a round = TKO.
  - Sim change: the `knockdown` phase must accept the downed fighter's input (today `stepStreetBoxing` ignores input outside `fighting`), and the HUD buttons must stay enabled for mashing while the player is down.
- **Rope pin:** within 0.45 of the ring edge a fighter is "on the ropes": cannot step back, takes +15% damage, guard drains +25% stamina. Slipping is the escape. Rope glow + HUD cue.
- **Dazed:** 3 clean hits taken within 1.6s → dazed for 0.9s (slow movement, no parry, cartoon stars). 2.5s immunity afterward so it can't chain into a lock.
- **Gauntlet perks:** during `next-challenger`, the 3 HUD buttons become a perk choice (reuses `setActionButtons`, keys 1/2/3). Auto-picks the first after 8s. Pool (3 drawn per break, no repeats):
  Iron Chin (+20 max HP), Quick Hands (−12% windups), Second Wind (+30% stamina regen), Counter Puncher (counter mult +0.25), Thick Gloves (guard chip −50%), Hometown Crowd (+15% HP restored now).

### AI
- New profile fields: `reactionDelay` (Rico 0.22s → Mang Kanor 0.10s), `parryChance`, `combos` (strings like `['jab','straight']`), `hookRatio`, `uppercutRatio`.
- The brain only "sees" a player windup after `reactionDelay` — fast player punches can land before it reacts.
- Combo strings per fighter: Totoy jab-jab; Kuya Bato straight-uppercut; Ate Kidlat jab-straight, jab-hook; Mang Kanor jab-straight-hook and hook-uppercut.
- Anti-turtle: if the player has held guard > 1.2s, raise uppercut/hook chance. Punishes parry whiffs with a straight.
- Rico (1v1 Bout) tuned as the easiest opponent for approachability.

### Scoring
- Gauntlet time-up: winner by **points scored in that bout** (not HP ratio); tie → player.
- New point sources: hooks 50, uppercuts 80, combo bonus, rope/daze none. Star thresholds (currently 1350 / 950 / 2200) retuned after a simulated AI-vs-AI baseline, recorded in the tests.

## Gauntlet knockdowns (approved)
**Gauntlet knockdowns:** today any player knockdown in the Gauntlet is an instant loss (`isKo = isGauntlet`), so the get-up mash would never trigger there. **Proposed:** the player may get up in the Gauntlet (3rd knockdown across the whole run = out); challengers still go out on their first knockdown so bouts stay short. Alternative: keep instant loss.

## File plan (split along responsibilities — `sim.ts` is 606 lines and will grow)
- `types.ts` — types, events, tuning constants only.
- `punches.ts` *(new)* — `PUNCH_SPEC` for 4 punches, cancel table, combo scaling.
- `roster.ts` *(new)* — `BOUT_OPPONENT`, `GAUNTLET_CHALLENGERS` (with new AI fields), `PERKS`.
- `fighter.ts` *(new)* — create/reset fighter, timers, input application (buffer, modifiers, stamina, rope pin, daze).
- `combat.ts` *(new)* — punch start/step, hit resolution (slip sides, parry/whiff, guard, counters, combos), interrupts.
- `knockdown.ts` *(new)* — knockdown, count, get-up mash, KO/TKO resolution.
- `match.ts` *(new)* — round timer, round break, gauntlet progression, perk choice, time-up decision.
- `scoring.ts` *(new)* — score & stars.
- `sim.ts` — thin facade: re-exports + `stepStreetBoxing`.
- `ai.ts` — reaction delay, combos, parry, anti-turtle.
- `view.ts` — hook/uppercut animations (today `jab` / `else` would draw both as straights), hook-side telegraph, dazed stars, rope glow, get-up meter over the downed fighter.
- `feedback.ts` — hook/uppercut/combo/whiff/daze/get-up/perk feedback (today `heavy = punch === 'straight'`).
- `index.ts` — buffered input, modifier mapping, mash input, perk buttons, new HUD cues.
- Tests: `sim.test.ts` (updated + new), `ai.test.ts` *(new)*.

### Existing test expectations that change (need your OK)
- Parry test: stagger `> 0.5` still holds (0.6); parry damage multiplier unchanged. Parry window shrinks to 0.18 — test timing adjusted if it presses earlier than that.
- Guard-break test: chip formula unchanged for straight; still passes or timing tweaked.
- Knockdown test: after a knockdown the opponent no longer revives after a fixed 2.0s with 55% HP; the test will advance until the AI get-up time and expect HP = 40% of max.
- Gauntlet progression test: must pass through the perk choice (auto-pick timeout or explicit pick) between challengers.
- Decision test: unchanged.

## Checklist (each phase leaves typecheck + tests green)
- [x] **Phase 0 — split:** move code into `punches.ts`, `roster.ts`, `fighter.ts`, `combat.ts`, `knockdown.ts`, `match.ts`, `scoring.ts`; `sim.ts` facade; no behaviour change; tests green.
- [x] **Phase 1 — exploits/balance:** parry whiff + shorter stagger, stamina rework, gauntlet time-up by points; update tests.
- [x] **Phase 2 — feel & AI:** input buffer, cancel windows/combo counter, AI reaction delay, parry, combos, anti-turtle; `ai.test.ts`.
- [x] **Phase 3 — depth:** hook (side-aware slips) + uppercut, modifiers in `index.ts`, view animations, feedback, HUD cues; tests.
- [x] **Phase 4 — fight systems:** mash get-up (sim phase input + HUD), rope pin, dazed, gauntlet perks; tests.
- [x] **Phase 5 — tuning:** star thresholds retuned from AI-vs-AI baseline; README controls updated; `npm run typecheck`, `npm test`, `npm run build`.

## Implementation notes
- Hit resolution, knockdowns and gauntlet flow live in `combat.ts`, `knockdown.ts`, `gauntlet.ts`; `fighter.ts` holds per-fighter input/timers; `match.ts` the fixed-step entry; `sim.ts` re-exports.
- Input buffering lives in the sim (`FighterState.buffered`), so the AI uses the same rules as the player.
- Rope pin: slipping does not move a fighter along the 1D line, so the escape is stepping forward (HUD cue says so).
- HUD action-button labels stay fixed while fighting: a label change rebuilds the buttons and would drop a held touch's release.
- Star thresholds from a 12-seed AI-vs-AI baseline: Bout 3★ KO with score ≥ 1600 (or no knockdowns taken + 3 parries/slip-counters); Gauntlet 3★ score ≥ 4500 (or 6 style points + no knockdowns taken).

### Deviations from the approved design
- **Parry whiff:** the 0.25s guard lock (and the "whiffed" toast) applies only to a released tap; holding guard through the window only lengthens the parry cooldown, so normal blocking isn't punished.
- **Cancels:** any *different* punch, or a slip, can cancel the first 60% of recovery (not just the listed pairs). Slip-cancel is what makes jab→hook and straight→hook chains possible.
- **Combos:** repeating the same punch starts a new chain (no damage scaling for jab spam).
- **AI reads repeats:** after the same punch 3+ times in a row (within 1.6s gaps), the AI's reaction delay drops to 35%, so jab-spam gets parried or slipped. `exploits.test.ts` checks scripted mash/turtle/parry-mash/idle bots across 10 seeds.
- **Rope escape** is stepping forward (slips don't move fighters on the 1D line).
- **Tuning caveat:** Gauntlet difficulty and the 4500 three-star threshold rest on a small AI-vs-AI sample (1 clear in 24 runs); needs playtesting.

### Playtest adjustments (browser)
- Idle player was floored in 5–8s by every opponent, Rico included. Punch damage cut ~25% (jab 6, straight 14, hook 12, uppercut 18); Rico cadence 1.0–1.7s, aggression 0.5; Totoy cadence 0.8–1.4s. Idle knockdown now ~8–13s vs Rico, ~9–10s vs Mang Kanor.
- Knockdown count lengthened to 8s and get-up presses lowered to 10 / 16 / 24 so a new player who misses the prompt isn't instantly counted out.
- HUD: shorter key badges (no wrapping), opponent line shows that opponent's own knockdowns, cue reads "Fight over." after the bell.
