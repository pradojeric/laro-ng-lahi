# Main Menu, Sub-Menus & Pause UI Plan

## Goal
Replace the minimal one-tap title card with a full **Polished Barangay Fiesta** main menu, missing sub-menus (Scores & Stars, How to Play, Settings, Credits), a Hub menu button, and an in-game Pause menu—while keeping "Play" focused on entering the live 3D Barangay Hub.

## Visual Direction (Polished Barangay Fiesta)
- **Palette**: Solid colors only (no gradients, no neon, no glow). Warm cream paper (`#fff8e8`), deep espresso ink (`#2b1d0e`), fiesta gold (`#ffd23f`), terracotta red (`#e63946`), tropical teal (`#2ec4b6`), cobalt blue (`#3d8bff`), and muted sand (`#e8dcc0`).
- **Backdrop**: Replace the current `radial-gradient` on `.title-screen` with a solid translucent espresso scrim (`rgba(43, 29, 14, 0.42)`) + subtle blur so the live 3D barangay stays visible behind the menu.
- **Typography**: Expressive rounded display font (`Fredoka` with system rounded fallback) for headings/buttons paired with clean readable UI copy (`Plus Jakarta Sans` with `system-ui` fallback).
- **Details**: Crisp `3px solid #2b1d0e` comic-ink borders, hard offset shadows (`4px 4px 0 #2b1d0e`), tactile hover/press translation states, solid-color fiesta *banderitas* (bunting) header trim, and full keyboard/focus-visible accessibility.

## Architecture & Module Breakdown

### 1. Core State, Audio & Scene Lifecycle (`core-state`)
- `src/core/settings.ts` (+ `src/core/settings.test.ts`):
  - Persist `musicVolume` (`0..1`, default `0.7`), `sfxVolume` (`0..1`, default `0.85`), and `reducedMotion` (`boolean`, defaulting to `prefers-reduced-motion: reduce`) in `localStorage`.
  - Apply `data-reduced-motion="true"` on `document.documentElement` when enabled.
- `src/core/audio.ts`:
  - Expose `setMusicVolume(v)` and `setSfxVolume(v)` wired directly to `musicBus` and `sfxBus` gains, initialized from `SettingsStore`.
- `src/core/best-scores.ts` (+ `src/core/best-scores.test.ts`):
  - Add `reset()` to clear saved scores from memory and `localStorage`, plus a helper to compute total earned vs. max stars across all games/roles.
- `src/core/scene-manager.ts`:
  - Track `menuOpen` and `pauseOpen` states; freeze `fixedUpdate` and countdown while either is open.
  - Add public controls: `setMenuOpen(open)`, `togglePause()`, `restartGame()`, `returnToHub()`, `refreshHub()`, and expose current scene/game info (`currentGameId`, `isInHub`).
  - Pressing `Escape` in a game toggles the Pause Menu instead of immediately exiting to the hub; pressing `Escape` in the hub opens the Main Menu.

### 2. Main Menu, Sub-Menu Modals & Pause Menu (`menu-ui`)
- `src/ui/main-menu.ts`:
  - Full-screen overlay over the live 3D barangay with title lockup, star summary badge (e.g., `★ 4 / 33`), and vertical menu stack:
    - **Enter Barangay** (primary CTA; says **Resume Barangay** if reopened mid-session)
    - **Scores & Stars**
    - **How to Play**
    - **Settings**
    - **Credits**
  - Dismissing unlocks audio (`audio.unlock()`), plays UI click SFX, and closes the overlay.
- `src/ui/menu-modals.ts`:
  - Reusable modal shell (backdrop click / `Escape` / Close button) hosting:
    - **Scores & Stars**: Overall star progress bar + cards for all 5 games showing each role's best score and `★☆☆` rating.
    - **How to Play**: Global controls cheatsheet (Move, Sprint, Action, Interact, Pause/Menu, Mute) + selectable tabs for all 5 games showing mode descriptions and tips.
    - **Settings**: Music volume slider, SFX volume slider, Mute toggle, Reduced Motion toggle, and a two-step confirmation **Reset Best Scores** button.
    - **Credits**: About *Laro ng Lahi*, traditional Filipino street games note, audio/tech credits, and version.
- `src/ui/pause-menu.ts`:
  - In-game overlay showing current game & role title with: **Resume**, **Restart**, **How to Play**, **Settings**, **Back to Hub**, and **Main Menu**.
- `src/ui/hud.ts` & `src/main.ts`:
  - Add a top-right action button next to Mute: **Menu** (in Hub) / **Pause** (in Game).
  - Hide HUD clutter cleanly while the Main Menu is open.
  - Wire `SettingsStore`, `MainMenu`, `MenuModals`, `PauseMenu`, and `SceneManager` in `src/main.ts`.

### 3. Styling & Polish (`fiesta-style`)
- `index.html`: Load display/body fonts with `display=swap` and clean fallbacks.
- `src/ui/menu.css` (imported from `src/style.css`):
  - All Main Menu, Pause Menu, Modal, Scores grid, Controls tabs, and custom fiesta slider styles.
  - Remove `radial-gradient` from `.title-screen`; ensure zero gradients and zero neon colors.
  - Support `[data-reduced-motion="true"]` alongside `@media (prefers-reduced-motion: reduce)`.
  - Responsive layout for desktop and narrower viewports.

## Verification Checklist
- [x] Core settings, audio volume controls, score reset, and scene pause/menu lifecycle implemented with unit tests
- [x] Main menu, 4 sub-menus (Scores & Stars, How to Play, Settings, Credits), Hub menu button, and Pause menu implemented
- [x] Polished Barangay Fiesta styling applied with zero gradients/neon and full reduced-motion + keyboard support
- [x] `npm run typecheck`, `npm test`, and `npm run build` pass cleanly
- [x] Visual & interactive verification in browser across Main Menu, all 4 sub-menus, Hub Menu button, and In-Game Pause Menu
