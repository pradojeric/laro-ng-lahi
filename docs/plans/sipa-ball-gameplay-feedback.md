# Sipa Ball gameplay feedback

Make the next decision clear while the player watches the ball. Keep both modes, existing controls, pitch speeds, timing windows, scoring, AI and saved progress unchanged.

## Design

1. **Read the pitch in both modes.** Add a moving approach cue at home plate that converges on the existing rings. Use the same timing calculation as the kick for good and sweet contact. Distinguish the windows by shape as well as color. Keep the ball and aiming arrow visible.
2. **Learn from each swing.** A missed player kick should say “Too early” or “Too late” alongside the count. Distinguish a called strike from a swing. Preserve strikeout and side-change announcements. Never coach the rival. Derive the reason when the input is judged, before the ball resets.
3. **Follow the play in 5v5.** Highlight the controlled runner’s next base and show when they are safe. On defense, show pitch charge while holding the button and name the actual locked throw target before release. Clear stale cues on possession and phase changes.
4. **Chase a better Derby shot.** Preview each fifth golden pitch during the ready phase. Show current distance during flight and the 22, 26 and 30 m milestones. At landing, show the earned tier and total points once, with streak and golden bonuses clearly factored in. Keep fouls, short kicks and final outs distinct.

Use the existing simulation events, Three.js view, HUD lines and feedback functions. Reuse meshes and dispose of new resources with the view. Respect reduced motion. No new dependencies or global HUD redesign.

## Checklist and validation

- [x] Inspect both modes and establish a baseline. All 37 tests passed with `npm test -- src/games/sipa-ball`.
- [x] Review scope with the user before implementation.
- [x] Implement shared timing cues and miss feedback. Test early, late, called, good and sweet pitches, including strike three.
- [x] Add 5v5 guidance. Check safe arrivals, target changes and inning transitions.
- [x] Add Derby cues. Test pitches four through six, multiplier changes, distance boundaries and result resets.
- [x] Run focused tests, `npm run typecheck` and `git diff --check`. Built with `npm run build -- --outDir dist/sipa-ball-check` to preserve existing playtest folders. All 47 focused tests, type checking and build passed. Vite warned about a chunk over 500 kB.
- [x] Browser use was outside the approved scope. Keyboard and mouse play, wide and narrow layouts, and reduced motion remain unverified in the browser.
