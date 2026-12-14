# Laro ng Lahi

A 3D isometric browser collection of traditional Filipino street games (*larong kalye*) built with TypeScript, Three.js, and Vite. Explore a walkable 3D barangay plaza hub and jump into five classic games across eleven playable modes — all with procedurally built low-poly visuals and live Web Audio API fiesta music and sound effects.

## Games & Modes

| Game | Modes | Description |
| --- | --- | --- |
| **Patintero** | Runner · Guard | Slip past the guards on the chalk lines to reach the far end and return home, or play as the guard and tag the runner. |
| **Tumbang Preso** | Thrower · Taya | Knock the tin can down with your *tsinelas* and retrieve it before getting tagged, or guard the can as the *taya*. |
| **Taguan** | Hider · Seeker | Hide around the barangay while the seeker counts and race back to base, or hunt down the hider as the seeker. |
| **Agawan Base** | 3v3 · 5v5 | Raid the rival base, tag opposing raiders near yours, and rescue captured teammates on a 3v3 or wider 5v5 street. |
| **Sipa** | Freestyle · 1v1 Duel · Royal Rumble | Keep the *sipa* airborne with timed kicks as the wind picks up, face a rival in a 1v1 kalye duel, or outlast 5 others in a 6-player Royal Rumble. |

## Features

- **Walkable 3D Barangay Hub:** Roam the plaza with glowing portal pads for each game and floating star progress indicators.
- **Zero External Media Assets:** Low-poly 3D characters, props, and environments built procedurally in Three.js, paired with Web Audio API synthesized music and SFX.
- **Progress & Settings:** Persistent best scores and 3-star ratings per mode (`localStorage`), plus in-game Main Menu, Pause Menu, How to Play, volume sliders, mute toggle, and reduced-motion option.
- **Decoupled Simulation Architecture:** Each game's rules and AI live in pure TypeScript modules (`sim.ts`, `ai.ts`) with no Three.js or DOM dependencies, updated on a fixed timestep and verified with unit tests.

## Controls

| Key / Input | Action |
| --- | --- |
| `WASD` / `Arrow Keys` | Move |
| `Shift` | Sprint |
| `Space` / `Left Click` | Action / Kick / Dodge / Hold & release to throw |
| `Mouse` | Aim |
| `E` | Interact / Enter game pad in the hub |
| `Esc` | Pause / Menu |
| `M` | Mute / Unmute audio |

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+ recommended) and npm

### Install & Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite in your browser.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Run TypeScript type-checking and build for production (`dist/`) |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run the Vitest unit test suite |
| `npm run typecheck` | Run `tsc --noEmit` |

## Project Structure

```text
src/
  main.ts            # App bootstrap, WebGL renderer, menus, and game loop
  core/              # Fixed-timestep loop, input, isometric camera, audio, scoring, settings
  entities/          # Character rigs, barangay props, particles, collision, occlusion cutout
  hub/               # Walkable barangay plaza hub scene and scenery
  ui/                # HUD, main menu, pause menu, modals, and star display
  games/
    catalog.ts       # Game metadata, colors, and mode descriptions
    registry.ts      # Scene factory registry
    patintero/       # Simulation, AI, 3D view, scenery, and tests
    tumbang-preso/   # Simulation, AI, 3D view, scenery, and tests
    taguan/          # Simulation, map, AI, 3D view, scenery, and tests
    agawan-base/     # Simulation, AI, 3D view, scenery, and tests
    sipa/            # Freestyle, 1v1 Duel, and Royal Rumble (rumble/)
docs/
  plans/             # Design and feature implementation plans
```

## Tech Stack

- **Rendering:** [Three.js](https://threejs.org/)
- **Language:** TypeScript
- **Build Tool:** [Vite](https://vite.dev/)
- **Testing:** [Vitest](https://vitest.dev/)
- **Audio:** Web Audio API
