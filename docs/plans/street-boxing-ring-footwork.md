# Street Boxing square ring and 360° footwork

## Agreed behavior

The square boxing ring supersedes the original round arena request. Circling applies to footwork and the camera only.

Both Bout and Gauntlet use a raised square canvas, straight ropes, four padded corners and spectators all around. The arena stays fixed. The fighters face each other and the broadcast camera follows them around the ring, keeping the player on the left. The AI can circle, cut off escapes and move away from the ropes.

| Input | Action |
| --- | --- |
| A / D or Left / Right | Step out / in |
| Hold W / S or Up / Down | Circle away from / toward the camera |
| Double-tap W or S | Slip in that direction, preserving the slip-counter window |

## Proposed defaults

- Start moving on the first press. A second distinct press in the same direction within 250 ms attempts one slip. Ignore key repeat, clear the tap history on direction changes and interruptions, and keep existing stamina and cooldown limits. Resume circling if still held after a slip.
- Start circling at 75% of forward speed. Limit diagonal speed and apply the existing guard and daze penalties. Circling alone grants no invulnerability or forward-pressure points.
- Keep the existing punch controls and add compact touch movement controls with the same hold and double-tap behavior. Update the HUD, prompts and How to Play together.
- Keep the current 4.2-unit movement limit as the playable half-width on each axis. Leave room beyond it for the fighter models and ropes. Preserve health, scoring, round times, perks and recovery rules. No new dependencies.

## Design

The simulation uses ground-plane positions with the existing Vec2 helpers. A boxing-specific movement module derives forward and lateral directions from the same starting positions for both fighters each tick. Resolve square bounds and minimum separation together, including simultaneous movement at a corner. Allow movement along the ropes and back toward center.

Use actual distance for reach. Apply lunges, knockback and falls along the line between fighters. Keep hook and slip sides relative to that line through a full turn. Update rope pressure, resets, get-ups, challenger changes and replay snapshots consistently.

Give each AI profile short, deliberate circling intervals. Use available space and the opponent's recent movement to pick an escape or intercept direction. Respect reaction delays and use the same movement rules as the player. Keep decisions reproducible under seeded tests.

Build the raised ring and crowd in scenery. Align poses, effects and health bars with the moving fighters. Derive the camera from the fighters' midpoint and the perpendicular to their line. Smooth turns across angle wraparound, frame both fighters on narrow screens, and fade foreground obstacles that obscure either fighter. Apply the replay orbit relative to the recorded positions. Keep the downed boxer on the canvas near the edge.

## Implementation and validation

- [x] Record the five selected options and inspect the current movement, combat, replay and camera paths.
- [x] Review this plan before implementation.
- [x] Add movement and input tests for full turns, diagonal speed, double taps, cooldowns and boundary collisions.
- [x] Implement two-dimensional movement, combat, resets and replay positioning. Adapt existing fixtures while preserving their assertions.
- [x] Build the square ring, rotating broadcast view, occlusion handling and responsive controls.
- [x] Add AI footwork and test escape, interception and exploit resistance across seeded matches.
- [x] Run focused Street Boxing tests, the full suite, typecheck, production build and diff checks.
- [x] Browser-test Bout and Gauntlet with persistence disabled. Desktop checks included full orbits against a stationary opponent, a double-tap slip into a hook, pause, live punches, replay skip and get-up. A 390×844 browser frame covered on-screen direction changes, knockdown, count-out and retry.
- [ ] Verify simultaneous touch input on physical hardware.

All 108 boxing tests and 356 total tests passed, along with typecheck, build and diff checks. The build warned about chunk size. A MutationObserver error appeared in the iframe test session. A fresh direct Gauntlet launch logged no warnings or errors.
