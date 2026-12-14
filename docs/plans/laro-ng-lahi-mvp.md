# Laro ng Lahi — MVP plan

An isometric, top-down Three.js collection of Filipino street games (larong kalye). The player walks around a small barangay hub and enters one of three games.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Games | Patintero, Tumbang Preso, Taguan |
| Structure | Walkable barangay hub, with one spot per game |
| Players | Solo vs AI now; online multiplayer later (designed for, not built) |
| Stack | Vite + TypeScript + Three.js |
| Defaults I chose | Low-poly primitive art (no external models), orthographic isometric camera, desktop keyboard + mouse, English UI with Tagalog game names, no audio in MVP |

## Dependencies to add (need your OK)

- `three`, `@types/three`: rendering
- `vite`, `typescript`: dev server and build
- `vitest`: unit tests for the game rules (the pure simulation code)

## Architecture

The one rule that keeps online multiplayer possible later: **simulation is separate from rendering.**

- Each game's rules live in a pure TypeScript `sim` module with no Three.js or DOM imports. It is advanced by a fixed-timestep `step(state, inputs, dt)`, where `inputs` is a map from player id to an input command (`{ move: {x, z}, action: boolean, aim?: {...} }`).
- Human keyboard input and AI both produce the same `InputCommand` type. Later, a server can run the same `sim` authoritatively and receive commands over the network. Nothing in the sim knows where its inputs come from.
- A `view` module per game reads the state and updates the Three.js meshes. It never changes the state.

```
src/
  main.ts                    # boot: renderer, loop, scene switching
  core/
    loop.ts                  # fixed-timestep loop (60 Hz sim, render per frame)
    input.ts                 # keyboard/mouse -> InputCommand
    isometric-camera.ts      # orthographic camera, follow target
    scene-manager.ts         # switch hub <-> games, dispose meshes
    types.ts                 # InputCommand, Vec2, GameScene interface
  entities/
    character-mesh.ts        # low-poly kid built from primitives (color param)
    collision.ts             # circle/AABB helpers used by the sims
  ui/
    hud.ts                   # HTML overlay: score, timer, prompts, results
  hub/
    hub-scene.ts             # barangay street, 3 glowing entry spots, "Press E"
  games/
    patintero/   { sim.ts, ai.ts, view.ts, index.ts, sim.test.ts }
    tumbang-preso/ { sim.ts, ai.ts, view.ts, index.ts, sim.test.ts }
    taguan/      { sim.ts, ai.ts, view.ts, index.ts, sim.test.ts }
```

## MVP rules per game

**Patintero.** The player is the runner. The court is a rectangle split into lanes by horizontal lines, plus one center line running lengthwise. Each guard (bantay) can move only along their own horizontal line; the patotot moves along the center line. Cross to the far end and back for 1 point. A tag costs one of 3 lives. The round lasts 90 s. Guards' AI tracks the player's position along their line, with reaction delay and a speed cap, so the game can be beaten.

**Tumbang Preso.** The player and 2 AI throwers stand behind the throw line; an AI taya guards the can (lata) inside a circle. Aim with the mouse and hold/release to set power, then throw the tsinelas. While the can is standing, anyone past the throw line can be tagged. If the can is knocked down, the taya must set it upright before tagging anyone, which opens a window to get your slipper back. Being tagged ends the round. Score = cans knocked + slippers recovered. Becoming the taya is out of scope.

**Taguan.** The player hides. An AI seeker counts to 10 at the base (a post) while the player runs among obstacles: sari-sari store, jeepney, walls, plants. Then the seeker searches using a vision cone blocked by obstacles. Win by touching base before being spotted ("Save!"), or by staying unspotted for 60 s. Lose if spotted. Playing as the seeker is out of scope.

**Hub.** A small isometric barangay street: plaza, sari-sari store, basketball ring, three glowing spots labelled with the game names. Walk with WASD and press E to enter. After a game, a results card appears and the player returns to the hub.

## Out of scope for MVP

Networking, character customization, audio, mobile/touch, save data, playing as the "it" in any game, more games.

## Checklist

- [x] Scaffold Vite + TS project, add deps, `npm run dev` / `build` / `test` scripts
- [x] Core: fixed-step loop, input → InputCommand, isometric camera, scene manager
- [x] Shared character mesh + collision helpers
- [x] Hub scene with movement and 3 entry spots
- [x] HUD overlay (score, timer, prompt, results card)
- [x] Patintero: sim + tests, AI, view
- [x] Tumbang Preso: sim + tests, AI, view (aim/power throw)
- [x] Taguan: sim + tests, AI vision cone, view
- [x] Wire games into hub; return-to-hub flow
- [x] Run `tsc`, `vitest`, `vite build`; play-test each game in the browser
