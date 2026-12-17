# Taguan improvements

Approved and implemented for Taguan. Keep the current map, controls and round-based progression.

## How a round should feel

As a hider, choose between staying quiet behind cover and risking a loud sprint when the seeker turns away. As the seeker, follow sounds, check cover and decide when to turn back for base. Both players should know when the search becomes a race and why the round ended.

## Confirmed rules

- One seeker faces three hiders. The player chooses Hider or Seeker. The computer fills all other roles.
- A clear sighting immediately starts a race to base. Keep close tags, obstacle checks and reduced visibility for hiders crouched in cover.
- Hiders can save at base or survive the 45-second search. Give the seeker occasional clues near the end.
- First to two wins. Each save or survival scores one for the hiders. Each tag or Pung scores one for the seeker. Stop once either side has two. A player's team result decides whether the run continues, even if their own hider was caught.
- Only the spotted hider and seeker race. Freeze other active hiders and pause the search clock until that race ends. The seeker can tag the runner or touch base first for Pung. Resume the search from the resulting positions if neither side has won.
- Once the human hider is safe or out, quickly simulate the remaining play until the round is decided. Show the personal outcome and team result before continuing. Never transfer control to another hider.

## Round details

At 15 and 5 seconds left, briefly indicate a broad direction from the seeker toward one still-hidden hider. Rotate targets when possible. Sample the direction once so the clue goes stale as players move. Give the computer seeker the same information to guide its next search. A clue never reveals a character, counts as a sighting or triggers a race.

- Keep the current count and require each hider to be more than 6 m from base when counting ends or move beyond that distance afterward to qualify for a save.
- On the same tick, resolve direct tags before eligible saves, then sightings, then timeout. If several hiders are visible, race the nearest, breaking distance ties by stable player order. Frozen hiders cannot score or be tagged. A tied base arrival favors the hider unless tagged. At timeout, remaining active hiders survive.
- Give AI hiders separate hiding destinations and independent stamina, noise and cover. The seeker investigates sounds and clues without reading hidden positions. Use the same fixed simulation steps for fast-forward, with a per-frame work limit and no repeated effects. Stop at the round boundary.
- While the human hider is frozen, show who is racing and follow the race, then return the camera and controls. Show team totals, remaining hiders and personal outcome. Preserve harder rounds after wins, existing stars at 1, 3 and 5 round wins, and separate best scores by role.

## Feedback and fairness

- During counting, conceal computer hiders from the seeker and suppress location-revealing dust. Keep the local player cutout and the seeker's obstacle-clipped cone.
- Show hiders when they have gone far enough to qualify for a save and when cover helps. Outside the late clues, only audible sprints should give away an unseen hider.
- During a race, replace the frozen timer and hiding advice with a direction to base and the current objective. Distinguish a tag, a save after spotting and a Pung in the results.
- Keep rules in the simulation, route decisions in the AI and presentation in the scene and view. Reuse the current controls, map and assets.

## Checklist

- [x] Inspect both roles, AI, visibility and results. Establish baseline with `npm test -- src/games/taguan` (31 passed).
- [x] Confirm group size, scoring, races, timeout and player elimination with the user.
- [x] Review the plan with the user before implementation.
- [x] Implement agreed round rules and tests for simultaneous sightings, cover, saves, tags, clue timing, timeout, ties and resets.
- [x] Exercise both AI roles in repeatable matches, including a seeker camping at base. Verify frozen state, first-to-two scoring and equivalent fast-forward results without advancing the next round.
- [x] Update cues, help and results. Check that hidden players cannot leak through effects.
- [x] Run focused tests, `npm run typecheck`, `npm run build` and `git diff --check`. Browser play-testing requires a user request.

## Verification

- All 41 Taguan tests and all 396 project tests passed. Eight repeatable rounds checked a seeker spinning at base. Twelve scenarios compared fast-forward against normal simulation after a personal save or tag.
- A sighting on the final tick allows one race. The remaining hiders survive when it ends. Tests cover this case and restoring control after watching a teammate race.
- Type-check, production build and whitespace checks passed. Vite reported a main bundle larger than 500 kB.
- Played both roles in the built-in browser with persistent storage disabled. Verified counting, sprinting, crouch cover, obstacle cutouts, teammate race camera, Pung, a save, fast-forward into Level 2, both late clues, survival, pause, retry and hub return.
- Fixed a stale score behind the result card and verified both roles' result screens. No console warnings or errors appeared. Mobile and audio were not checked.
