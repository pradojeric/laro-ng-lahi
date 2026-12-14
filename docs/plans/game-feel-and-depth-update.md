# Laro ng Lahi — game feel & depth update

This update follows the MVP ([laro-ng-lahi-mvp.md](laro-ng-lahi-mvp.md)). The goal is to make the three games satisfying for general gamers: real goals, rising challenge, sound and juice, more moves, smarter AI, touch controls, and playing as the "it".

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Focus | Game feel & polish, deeper existing games |
| Audience | General gamers: challenge, skill ceiling, scores to beat |
| Win rules | Replace the current wins with real goals (1–3 stars per game) |
| Platform | Desktop plus mobile/touch |
| Audio | Synthesized in code with Web Audio: SFX and a simple looping tune |
| Difficulty | Ramps within a round as you score; no difficulty select |
| Depth | Play as the "it", smarter AI, moves & abilities |
| Visuals | Polish the current primitive style; no model files |

## Defaults I chose (tell me if any are wrong)

| Topic | Default |
| --- | --- |
| Phasing | Six phases, each shippable on its own, in the order below. You can cut or reorder any of them. |
| Star persistence | Best score and stars per game saved in `localStorage` (confirmed in review). |
| Mobile orientation | Landscape-first. In portrait, each game widens `viewSize` so the whole court fits, and a "rotate for best play" hint shows. |
| Touch layout | Left half: floating joystick. Right side: buttons for the context action, sprint and dodge. In-game "Back" button replaces Esc. |
| Touch throw (Tumbang Preso) | Drag from the throw button: drag direction aims, drag length sets power, release throws. |
| Patintero as guard | You control whichever line guard is nearest the runner, auto-switching. Q switches manually. |
| Taguan as seeker | The hider is invisible outside your vision cone. Footstep "noise rings" give hints. |
| Dependencies | None. Joystick, synth and particles are hand-written. |
| Play-testing | In the in-app browser after each phase (OK'd in review), plus `typecheck`, `test` and `build`. |
| Tumbang Preso tag | Getting tagged ends the round early; you keep the points scored so far. |
| Taguan round length | 45 s per round (was 60) so multi-round runs stay snappy. |

## Bugs found while reading (fixed in Phase 1)

- **Tumbang Preso:** you win by never throwing and waiting out the 90 s.
- **Patintero:** a single point counts as a win.
- **Taguan:** during the count, walk 6 m away and back to base. `leftBase` turns true while counting, and the save check runs on the first seeking tick, so you win instantly. Fix: saves only count once seeking has started and the hider has left base *after* that, or the seeker has left base.

## Architecture changes

The MVP rule still holds: **sims are pure and know nothing about input source, rendering or audio.**

- **`InputCommand`** gains `sprint: boolean` and `dodge: boolean` (edge-triggered in the sim, like `throwHeld`). Keyboard (Shift / Q-or-Space as designed per game), touch and AI all produce them.
- **Difficulty lives in sim state**, not module constants. Each sim gets a `level` number (0, 1, 2, …) that rises on score events, and a pure `tuningFor(level)` that returns speeds, reaction times and vision. `TUNING` stays as the level-0 base. AI brains read reaction and awareness from state too, instead of from `index.ts`.
- **Roles.** Each game's state gets `playerRole` (`'runner' | 'guard'`, `'thrower' | 'taya'`, `'hider' | 'seeker'`). Role-specific score fields (`knocks`, `saves`, `lives`, `playerTagged`) move into a `stats` object keyed by role, so the result card and stars read one shape.
- **Events drive feedback.** Each `index.ts` already turns sim events into toasts. It will also forward them to a new `core/audio.ts` (synth SFX + music) and to view hooks for juice (shake, particles, flashes). Views still never change state.
- **Stars.** Each game exports `starsFor(stats, role): 0 | 1 | 2 | 3` from its sim, tested in isolation. `GameResult` gains `stars`.

New files (all under the 500-line target):

```
src/core/audio.ts            # AudioContext unlock, synth SFX by name, looping tune, mute toggle
src/core/touch-input.ts      # joystick + buttons -> same fields as keyboard; throw drag
src/core/difficulty.ts       # shared level-ramp helper (lerp tuning by level)
src/entities/particles.ts    # pooled dust / chalk puff / sparkle particles
src/entities/camera-shake.ts # trauma-based shake applied by IsometricCamera
src/ui/title-screen.ts       # "Tap / press to start" (also unlocks audio), role select
src/games/patintero/runner-ai.ts   # AI runner for when you play guard
src/games/taguan/hider-ai.ts       # AI hider for when you play seeker
```

## Phases

### Phase 1 — Real goals, ramping difficulty, exploit fixes

- Patintero: stars at 2 / 4 / 6 round trips. Each round trip raises the level: guards react faster, the patotot moves faster, the awareness band widens.
- Tumbang Preso: score = knocks × 2 + safe grabs. Stars at 4 / 8 / 12. You must throw to score anything, and surviving with 0 points is a loss. Each knock raises the level: the taya gets faster and resets the can sooner.
- Taguan: becomes a run of rounds. Each save or survival is +1 and starts a new round at a higher level (faster seeker, longer vision, shorter count). Getting caught ends the run. Stars at 1 / 3 / 5 rounds.
- Fix the Taguan count exploit.
- Result card shows stars and "level reached".

### Phase 2 — Game feel & polish

- `audio.ts`: footsteps, tag slap, can clang, slipper whoosh, whistle at round start, coin blip for points, sting for "Huli ka!", and a short looping kalye-style tune per scene. Mute button (M / on-screen).
- Title screen ("Laro ng Lahi — press any key / tap to start") that also unlocks audio.
- Juice: camera shake on tags and knocks, dust puffs when running and stopping, chalk puff on landing slippers, can bounce with squash and stretch, a short hit-stop on tags, a red screen-edge flash when you lose a life, a countdown "3-2-1-Laro!" before each round.
- HUD: animated score pop, timer turning red under 10 s, star preview, Tagalog flavor text (e.g. "Taya!", "Takbo!").

### Phase 3 — Moves & abilities

- Sprint (Shift) with a stamina bar, in all games. Faster but louder: in Taguan, sprinting makes noise the seeker can hear.
- Patintero: a dodge (Space) — a short burst sideways with a cooldown, for juking guards.
- Taguan: crouch while still in hedges or behind crates to shrink the distance at which you can be seen.
- Tumbang Preso: a dodge roll for escaping the taya, and a power-meter "sweet spot" that gives a straighter, faster throw when released at the right moment.

### Phase 4 — Smarter AI

- Patintero guards predict where the runner is going instead of mirroring them, and adjacent guards cover different halves of the line so a single juke doesn't beat two lines.
- Taguan seeker hears noise (sprinting nearby), walks to the last place it saw or heard you, and checks hiding spots it hasn't visited instead of random ones.
- Tumbang Preso taya stands between the can and the nearest grounded slipper, fakes chases, and goes for the most exposed thrower.
- All AI skill still scales with the Phase 1 level.

### Phase 5 — Touch controls

- `touch-input.ts` with a floating joystick and right-side buttons that adapt per scene (Play / Sprint / Dodge / Throw).
- Tap the glowing pad's prompt to enter a game. An on-screen Back button replaces Esc. The result card button is already tappable.
- Tumbang Preso throw by drag (see defaults).
- Aspect-aware framing: each scene declares the area it must show, and the camera picks a `viewSize` that fits it in any orientation.
- `index.html`: disable pinch-zoom and double-tap zoom on the canvas.

### Phase 6 — Play as the "it"

- The hub pad asks for a role before entering (keyboard: 1/2, touch: two buttons).
- Patintero as guard: an AI runner (new `runner-ai.ts`) with feints that scale with level. You score tags before time runs out.
- Tumbang Preso as taya: the existing thrower AIs play against you. You score by tagging throwers who are past the line while the can stands. Restoring the can fast matters.
- Taguan as seeker: an AI hider (new `hider-ai.ts`) picks a spot, moves when the seeker isn't looking, and dashes for base when there's a chance. You win by spotting and beating it back to base.

## Testing

- Sim unit tests (vitest, pure, no DOM) for: each `starsFor`, level ramping, the Taguan exploit regression, stamina drain and regen, dodge cooldown, crouch visibility, noise hearing, and each role's scoring.
- AI smoke tests in the style of the existing `SeekerBrain` test: the AI moves and acts sensibly over N ticks with a seeded RNG.
- Audio, touch and juice aren't unit-tested: they live outside the sims. Verified by `typecheck` and `build`, and by play-testing if you allow the browser preview.

## Checklist

- [x] Phase 1: tuning-by-level in sim state for all three games, with tests
- [x] Phase 1: `starsFor` per game, `GameResult.stars`, result card stars
- [x] Phase 1: fix Tumbang Preso "never throw" win and Patintero 1-point win
- [x] Phase 1: fix the Taguan count exploit (with a regression test); Taguan multi-round run
- [x] Phase 1: best score + stars per game in `localStorage`; shown on result card and hub pads
- [x] Phase 2: `core/audio.ts` synth SFX + music + mute; wire events in each `index.ts`
- [x] Phase 2: title screen with audio unlock
- [x] Phase 2: particles, camera shake, hit-stop, squash/stretch, round countdown
- [x] Phase 2: HUD polish (score pop, low-time warning, star preview, flavor text)
- [x] Phase 2 fix: Patintero guards had double the intended reaction delay since Phase 1
- [x] Phase 3: `InputCommand` sprint/dodge; stamina in all sims, with tests
- [x] Phase 3: Patintero dodge, Taguan crouch, Tumbang Preso roll + sweet-spot throw, with tests
- [x] Phase 3: play-tested in the in-app browser
- [x] Phase 4: smarter AI in all three games, with seeded smoke tests
- [x] Phase 4 fix: Tumbang Preso computer throwers never got their slipper back (stall); knocked can now slides ~7 m (was ~2 m; confirmed after trying 2–4 m, which leave no safe window) and throwers only run when the whole trip beats the taya
- [x] Phase 4: play-tested in the in-app browser (seeker hears sprints; can slides far; computer throwers run out)
- [ ] Phase 5: touch joystick + buttons, throw drag, tappable prompts, Back button
- [ ] Phase 5: aspect-aware camera framing; viewport meta for touch
- [x] Phase 6: role select on hub pads (1 / 2 / E, plus clickable buttons; touch layout waits on Phase 5); role-keyed bests. Stats stay as existing fields plus new it-role ones (`tags`), not moved into a `stats` object, so existing sim tests guard against regressions.
- [x] Phase 6: play as Patintero guard (runner AI); stars at 8 / 11 / 14 tags (raised after play-testing: an idle guard got 7)
- [x] Phase 6: play as Tumbang Preso taya; tagged throwers rejoin after 2.5 s; throwers grow bolder the longer a taya camps; stars at 4 / 7 / 10 tags. Play-test fixes: throwers pace their throws and wait a moment after the can is set up (they were knocking it every ~2 s); the player taya grabs the can within 1 m and sets it anywhere in the circle; the camera keeps a fallen can in view
- [x] Phase 6: play as Taguan seeker (hider AI, hidden-outside-cone view)
- [x] Phase 6: play-tested in the in-app browser (all three it-roles to the result card; hub labels split onto two lines)
- [ ] Each phase: `npm run typecheck`, `npm test`, `npm run build` pass

## Review answers

1. Stars and score targets are for single player. Multiplayer (later) aims for fun, not targets.
2. Yes: save best score and stars per game in `localStorage`, shown on the result card and the hub pads (added to Phase 1).
3. Yes: play-test in the in-app browser after each phase.
