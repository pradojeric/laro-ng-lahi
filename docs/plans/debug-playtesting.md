# Debug playtesting

Run `npm run debug` and open the local Vite URL to choose any game and mode in one click. Reload to replay the same mode. Open the root URL to choose another.

## Design and assumptions

- Use Vite's debug mode and guard the launcher with `import.meta.env.DEV`. Keep ordinary development and production startup unchanged.
- Build a keyboard-accessible picker from the game catalog using the existing menu styles. Give each mode a bookmarkable URL, for example `/?game=sipa-ball&role=it` for Kick Derby. Show the picker for missing or invalid combinations.
- Reuse the scene manager's game entry path. Skip the main menu, hub navigation and role prompt. Keep the countdown, pause, restart and return to hub. Unlock audio on the first user gesture.
- Keep debug scores and settings in memory so playtesting leaves saved progress untouched. Use existing dependencies.

## Checklist and validation

- [x] Trace startup, storage, game roles and scene transitions.
- [ ] Add the npm script, debug picker and direct entry path.
- [ ] Document usage and isolation in the root `AGENTS.md`.
- [ ] Test catalog coverage, invalid links and scene entry with in-memory doubles. Run focused Vitest checks, type-checking and the production build after inspecting their setup.
- [ ] Check the debug server and review the diff. Report any unverified browser behavior.
