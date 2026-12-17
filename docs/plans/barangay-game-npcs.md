# Barangay Hub game groups

## Approved direction

Make the barangay feel like a neighborhood where you can watch a game and ask to join. Replace all eight portals with 35 NPCs performing repeating, choreographed plays. The hub stays relaxed. Watching or walking away costs nothing. Scores, progression, difficulty and retries stay in the existing game scenes.

| Game | NPCs | Starting area | Repeating play |
| --- | ---: | --- | --- |
| Patintero | 6 | Main Kalye | Three guards slide along chalk lines as three runners feint and cross. |
| Tumbang Preso | 4 | Residential Eskinita | A thrower knocks over a can with a slipper. The guard resets it while the others retrieve slippers. |
| Taguan | 4 | Mango Grove | One seeker counts, then looks around as three kids duck behind cover and dash back. |
| Agawan Base | 6 | North Kalye | Two teams of three defend their bases, chase a raider and retreat. |
| Sipa | 3 | Fiesta Plaza | Three kids take turns kicking a shuttle around a triangle. |
| Sipa Ball | 4 | Covered Court | A pitcher rolls the ball, a kicker connects and two fielders recover and return it. |
| Dodge Ball | 6 | South Barangay | Two sides throw, dodge and recover the ball. |
| Street Boxing | 2 | Barangay Hall | Two boxers in gloves circle, jab, block and reset. |

## Finding and joining a game

1. Keep permanent game markers on the minimap and the existing off-screen directions. Remove glowing pads, stone rings, floating stars and distant world titles. Show the game name near the group.
2. On approach, occasionally have a free participant wave or show a short “Sali ka!” bubble. Limit greetings to once per visit with a cooldown. Keep the play moving. Assume text and gestures without recorded dialogue.
3. Within reach, offer **Interact**. A fresh E, Space, C or on-screen button press opens “Sali ka?” with the game's mode buttons and personal bests. Proximity alone never opens the choices.
4. Only after the invitation, accept a mode button or its number key, including Sipa's third mode. A fresh action press can choose the default mode. Holding the first press must never launch a game. Update the help line at each step.
5. Walking away dismisses the invitation. Changing groups requires a fresh interaction. Preserve existing menu shortcuts and transition once to the selected game and mode.

## Implementation and assumptions

- Keep the current map bounds and landmarks. Adjust positions, scenery and ambient routes to fit each play and leave a clear approach. Check neighboring groups, especially North Kalye and Barangay Hall. Align Patintero's chalk grid with its new placement.
- Define one footprint and interaction area per group in the hub layout. Use these for placement, proximity and map markers so players can join from the sidelines without chasing a moving actor. Prefer the nearest eligible group and keep the current invitation stable while in range.
- Reuse character rigs, props, labels, HUD prompts and catalog modes. Keep choreography separate from ambient townsfolk and live match simulation. Drive each group's poses and props from the same loop clock so kicks, throws and catches line up. Keep demonstration props harmless and approaches walkable.
- Keep scene orchestration in the hub. Isolate interaction state and game-specific choreography for testing. Skip distant animation work where appropriate, resume at the correct loop phase and dispose of scene resources on exit. No new dependencies or changes to saved scores.

## Checklist and validation

- [x] Confirm design choices, participant counts and current hub controls.
- [x] Review this plan before implementation.
- [x] Replace pad layout and scenery with eight reachable play areas. Update minimap and edge markers.
- [x] Implement and integrate all eight loops, nearby names and occasional greetings.
- [x] Connect interaction, invitation, mode selection, personal bests and contextual help.
- [x] Test catalog coverage, actor counts, paths, approach clearance, loop boundaries, greeting cooldown, held inputs, dismissal, switching groups and correct mode dispatch.
- [x] Inspect test setup, then run `npm test -- src/hub`, `npm run typecheck`, `npm run build` and `git diff --check`. Broaden safe tests as appropriate.

Automated verification only, as requested. The headless hub test uses real Three.js scene objects with fake textures, labels, minimap, audio and HUD. Browser rendering, responsive layouts, frame pacing and the live return trip remain unverified.
