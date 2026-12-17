# Batuhang Bola improvements

Keep the Filipino street game and add arcade feedback. Use two throwers, five dodgers, catches that revive teammates, charged throws, three difficulty levels and a best-of-three match.

## Proposed match rules

- Choose Easy, Normal (default) or Hard and a starting role. Alternate roles each round. The player keeps their match wins while AI fills the other six positions. First to two wins.
- Keep 60 seconds and three lives per dodger initially. Throwers win if all five are out by the final tick. Otherwise dodgers win. Reset lives, cooldowns, ball, inputs and AI between rounds.
- Today the round ends when the human dodger is out. Instead, immediately transfer control and the player marker to a surviving teammate. Keep each character’s lives and cooldowns. A revived character returns under AI control.
- Add Catch (F or a fourth button). A timed catch of a high throw stops the ball and returns the oldest eliminated teammate with one life at a clear spawn. With nobody out it still prevents a hit. Return the ball to the opposite thrower. A missed catch briefly locks other evasions. Low throws and fastballs remain uncatchable. AI follows the same rules.
- Keep Q, Space and E for high, low and fast throws. Tap for a quick throw or hold to build speed up to a cap and release to commit aim. Show charge and preserve the visible windup. Support keyboard, mouse and touch. Cancel pending actions on pause, focus loss, pointer cancellation or role change.
- Vary AI reaction delay, aim error, target choice and catch timing by difficulty. Keep visible warnings and avoid fixed repeating patterns. Test whether 15 hits plus revivals fit in 60 seconds before settling on balance.

## Presentation and results

Show the round, match wins, team lives and current player clearly. Highlight threats on the player's path. Animate windups, catches, jumps and impacts. Add ball trails, brief slow motion on a narrowly timed successful dodge, and sideline spectators and street details outside the playing lanes. Keep match timing and action windows on the same simulation clock.

Update menu and hub instructions, action hints and results. Submit one result per match under the starting role. Average round scores to avoid rewarding longer matches. Award zero stars for a loss, two for a 2–1 win and three for a sweep. Preserve existing saved records.

## Checklist and validation

- [x] Inspect the existing simulation, AI, controls and results.
- [x] Review proposed rules with the user.
- [x] Implement match progression and focused tests for both starting roles, sweeps, ties after two rounds, timeout and final-hit precedence.
- [x] Implement catches, control transfers and charge input. Test timing boundaries, failed catches, revival order, cancellation and quick taps.
- [x] Tune AI using repeatable in-memory matches across both roles and all difficulties. Check win rates, duration and revival frequency.
- [x] Update court, animation, effects, controls, help and results. Verify role transitions and one result per match.
- [x] Inspect test setup, run safe focused Vitest tests, npm run typecheck, npm run build and git diff --check.
- [ ] With browser authorization, play both roles and check keyboard, pointer, touch, small screens and slow motion.
