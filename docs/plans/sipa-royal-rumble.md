# Sipa — Royal Rumble

A third Sipa mode: six players on a barangay basketball court pass the sipa around. If it drops on your turn, you're out. Last player standing wins.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Players | 6: you + 5 AI rivals |
| Elimination | Drop on your turn = out. Last one standing wins. |
| Receiver | Your stick picks the target: the pass goes to the player closest to the direction you aim, and that player must take it. |
| Arena | Barangay basketball court, about 15 × 26 m |
| Picking it | A third button, "3: Royal Rumble", for Sipa only. Other games keep their 2 modes. |
| You're out | The match ends right away and shows your place ("4th of 6"). |
| Stars | By placement: 3rd = 1 star, 2nd = 2 stars, win = 3 stars |

## Defaults I chose (tell me if any are wrong)

| Topic | Default |
| --- | --- |
| Turn rule | Same as the duel: on your turn, kick 1 sets to yourself, kick 2 passes. Only the player whose turn it is can kick. |
| Pass with no stick input | Goes to the nearest other player. |
| Pass landing | Lands near the target, not on them, so they have to move: good kicks float higher but scatter 1–2.5 m; sweet-spot kicks are more accurate (0.6–1.5 m) but fly flatter and faster, giving less time to react. Wind still pushes it. |
| Court edges | A fence around the court; the sipa bounces off it, like the street walls. |
| After a knockout | The passer serves the next rally. The knocked-out rival walks to the bench at the side of the court and sits there. |
| Rivals' skill | Fixed and mixed so they don't all go out in a random order: five skill levels from easy to hard (levels 1–5 of the existing AI tuning). Added in build: each rival has a reaction delay and a small chance per received pass of misjudging it (Jun about 14%, Paolo 4%), since without mistakes no rival ever dropped it. |
| Rival targeting | Rivals pick a random target among the players left, with no ganging up on you. Skilled rivals more often pass to whoever is farthest from them. |
| Off-turn positions | Players still in spread out in a loose ring around the centre of the court. The ring shrinks as players go out. |
| Endless rallies | No timer. Instead, every 30 s the wind gets one level stronger ("Lumalakas ang hangin!") so long rallies end. |
| Score for best-score tracking | 7 − place (a win = 6, 6th place = 1). |
| Names and markers | Each player has a shirt colour and a short name label (Ikaw, Jun, Bea, Migs, Tess, Paolo). A ring under the player whose turn it is; an arrow over the target you'd pass to when holding the stick on kick 2. |
| Camera | Follows you and the sipa, zooming out to keep both on screen. |
| Bodies | Everyone pushes apart, as in the duel. |

## Architecture

The duel sim (`sim.ts`) is 632 lines and built around exactly two actors, so Rumble gets its own sim instead of growing that file. Shared ball physics moves out so both use it.

- **`sipa/shuttle.ts`** (new, moved out of `sim.ts`): sipa flight step with wall bounce, `aimedVelocity`, and the existing `kickWindowOf`, `predictLanding`, `Bounds`. `sim.ts` re-exports these so current imports keep working.
- **`sipa/rumble/sim.ts`** (new): state for N players (`alive`, `place`), turn and touch count, target picking from the stick, pass landing offsets, elimination, placement, wind ramp, body collision for all pairs.
- **`sipa/rumble/ai.ts`** (new): one brain per rival with its own skill: chase the landing on its turn, set, pick a target, hold a ring slot off turn.
- **`sipa/rumble/index.ts`** (new): scene wiring, HUD (players left, whose turn, your place), result card.
- **`sipa/view.ts`**: generalised from "player + one AI" to a list of players keyed by id, so freestyle, duel and rumble share one view. `onDrop` / `onPoint` take a player id instead of `'player' | 'ai'`. Adds a turn ring, a target arrow, name labels, and walking to the bench.
- **`sipa/scenery.ts`**: add `buildBasketballCourt` (painted court, hoops at both ends, fence, benches, a few houses behind).
- **Third mode:**
  - `core/types.ts`: `Role` gains `'rumble'`.
  - `games/catalog.ts`: `roles` gets an optional `rumble` entry, set only for Sipa.
  - `hub/hub-scene.ts`: show a third button and accept key 3 when the game has a `rumble` entry.
  - `core/best-scores.ts`: store `sipa:rumble` bests.
  - The game registry routes Sipa's `'rumble'` role to the Rumble scene.
- **Tests**: `rumble/sim.test.ts` (target picking, turn-only kicks, drop knocks out the player whose turn it is, last one standing wins, placement and stars, serve after knockout, wind ramp) and `rumble/ai.test.ts`. Existing Sipa tests must still pass after the `shuttle.ts` move.

## Checklist

- [x] Move shared ball physics into `shuttle.ts`; existing tests still pass
- [x] `rumble/sim.ts` + tests
- [x] `rumble/ai.ts` + tests
- [x] Generalise `view.ts` to a list of players; freestyle and duel unchanged in play
- [x] `buildBasketballCourt` in `scenery.ts`
- [x] `rumble/index.ts`: HUD, camera, result card
- [x] Third mode: `Role`, catalog, hub button and key 3, best scores, routing
- [x] Run `npm run typecheck`, `npm test`, `npm run build`
- [ ] Play-test in the in-app browser (with your OK)
