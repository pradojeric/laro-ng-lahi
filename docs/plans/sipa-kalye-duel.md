# Sipa — Kalye (street) 1v1 Duel

Replace the tennis-style Sipa Duel (each player on their own half, a centre line, the sipa sent "over") with a street game: both players can go anywhere on a long, narrow street, and the ball changes hands by turns instead of by halves.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Scoring | Keep the 2-kick rule: on your turn, kick 1 sets to yourself, kick 2 passes to the rival. No halves. |
| Street | Long and narrow, houses / sari-sari store along both long sides. |
| Edges | The sipa bounces off the walls (as now). |
| Mode | Replaces the current Duel. Freestyle is unchanged. |
| Bad passes | If the sipa drops, the player whose turn it is loses the point, wherever it lands. |
| Pass aim | Fully free: the pass goes where your movement points. |
| Bodies | Simple body collision; players push each other apart. |
| Camera | Follows the midpoint of both players and the sipa, zooming out when they are far apart. |

## Defaults I chose (tell me if any are wrong)

| Topic | Default |
| --- | --- |
| Street size | 10 m wide × 24 m long (`halfWidth 5`, `halfDepth 12`), widened from 6 m after the first build. Freestyle keeps the current 13 × 15 m court. |
| Street ends | The ends bounce too (a wall / parked jeepney at each end), so all four edges are walls. |
| Kicking out of turn | It doesn't count: your kick only connects on your own turn. The rival can't steal your set. |
| Pass with no stick input | Goes toward the rival (otherwise a pass with no input has no direction). |
| Pass distance | Good kick ~5 m, sweet-spot ~6.5 m with less scatter. Wind still pushes it. Walls bounce it back in. |
| Start positions | Player at z = +4, rival at z = −4, both free to move anywhere afterwards. |
| Serve | The player who lost the last point serves, as now. |
| Body size | 0.45 m radius each; overlap is split evenly between the two players. |
| AI on its turn | Runs to the landing spot, sets, then passes toward the open space farthest from you. |
| AI off its turn | Keeps a medium distance from you (~4 m) so it can reach your pass, staying off the walls. |
| Win / time / stars | Unchanged: first to 5, 120 s, same star thresholds. |

## What changes

- **`sim.ts`**
  - Add `STREET` dimensions; a `bounds(mode)` helper returns `COURT` for freestyle and `STREET` for duel. Actor clamping, wall bounce and `predictLanding` use it.
  - Remove the half-court clamp and the "only kick on your side of the line" check. In duel, `tryKick` only connects for `actor.side === sipa.possessionSide`.
  - Set kick: lands near the kicker, steered by the stick (as now, minus the own-half clamp).
  - Pass kick: direction = stick input, or toward the rival with no input; distance by tier; keeps the existing wind compensation. Then hand possession to the rival.
  - `handleDrop` in duel: the loser is `sipa.possessionSide` (not whichever half it landed on).
  - Add body collision between the player and the AI after movement.
- **`ai.ts`**: replace the half-court targeting with turn-based targeting (chase on its turn, keep spacing off its turn) and aim the pass at open space away from the player.
- **`view.ts`** / new **`scenery.ts`**: backdrop moved to `scenery.ts`; in duel, build the long street: a narrow paved strip, house / store rows along both sides, end walls. Drop the centre line and its label. Freestyle stays as it is.
- **`index.ts`**: new status / help text (whose turn, touch 1/2), and a camera focus at the midpoint of player, rival and sipa.
- **`core/scene-manager.ts`**: add an optional `cameraViewSize?(): number` to the scene interface so a game can zoom the camera each frame (lerped). Other games don't set it, so nothing changes for them.
- **Tests**: update the duel tests in `sim.test.ts` and `ai.test.ts` that check the halves (landing z > 0 / z < 0) to check the new turn rules instead. Add tests for: no kicking out of turn, drop on your turn loses the point wherever it lands, free-aim pass direction, body collision.

## Checklist

- [x] `sim.ts`: street bounds, free movement, turn-only kicks, free-aim pass, drop-on-your-turn scoring, body collision
- [x] `sim.test.ts`: rewrite the half-court duel tests and add the new rule tests
- [x] `ai.ts`: turn-based positioning and open-space passing
- [x] `ai.test.ts`: update for the new rules
- [x] `scene-manager.ts`: optional per-frame camera zoom
- [x] `view.ts`: street scene for duel
- [x] `index.ts`: HUD text, camera focus and zoom
- [x] Run `npm run typecheck`, `npm test`, `npm run build`
- [ ] Play-test in the in-app browser (with your OK)
