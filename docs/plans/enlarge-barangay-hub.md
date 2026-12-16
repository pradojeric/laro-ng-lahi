# Enlarge the Barangay Hub

## Goal

Expand the barangay hub from a compact 30×30 single plaza into a roomy 72×72 neighborhood designed for exploration and future multiplayer gatherings. Spread the 6 game portal pads across themed Filipino barangay zones, add signature landmarks, populate the streets with ambient NPCs, and support smooth navigation with sprinting, wooden signposts, and a minimap + off-screen game markers.

---

## Design Overview

### 1. Scale, Camera & Lighting
- **Walkable footprint:** Increase `HUB_BOUNDS` from `15` (30×30) to `36` (`-36..+36` on X and Z, 72×72 total) with wide streets (5.2 units), open plaza aprons, and generous alleys (3.5–4.5 units) so multiple players can gather without crowding.
- **Camera:** Slightly widen hub `viewSize` from `16` to `18` so the larger neighborhood reads well while keeping characters crisp.
- **Shadows & fog (`src/core/stage.ts`):** Ensure the directional sun shadow frustum (`cam.far`) and `groundRepeat` scale cleanly for `size = 36` so distant landmarks cast crisp shadows without clipping.

### 2. Zone Layout & Themed Game Pads

```
                        NORTH (-Z)
   [Barangay Hall]                 [Covered Basketball Court]
      (x:-14, z:-26)                   (x:14, z:-24)
                                       ★ Sipa Ball (14, -13)
   ★ Agawan Base (-20, -13)
  +----------------------------------------------------------+
  | Residential   |   Central Fiesta Plaza   |  Chapel       |
  | Eskinita      |     Gazebo (0, -1)       |  (Bisita)     |
  | (West)        |     Signpost Hub         |  (26, -5)     |
  | ★ Tumbang     |     ★ Sipa (4.5, 2.5)    |               |
  |   Preso       |     Spawn (0, 5.5)       |  Mango Grove  |
  |  (-22, 2)     |                          |  & Park       |
  |               |                          |  ★ Taguan     |
  |               |                          |   (22, 6)     |
  +===============+==========================+===============+
              MAIN KALYE (Asphalt Street, z = 14)
                    ★ Patintero (-4, 14)
  +----------------------------------------------------------+
  | Fiesta Talipapa / Food Stalls   |  Big Sari-Sari Corner  |
  | (-22..-6, z: 22..30)            |  & Backdrop Houses     |
  +----------------------------------------------------------+
                        SOUTH (+Z)
```

| Game | Zone | Pad Position | Visual Context |
| --- | --- | --- | --- |
| **Sipa** | Central Fiesta Plaza | `(4.5, 2.5)` | Stone plaza apron near the gazebo & banderitas |
| **Sipa Ball** | Covered Basketball Court | `(14, -13)` | South apron of the painted full court |
| **Agawan Base** | Northwest Open Street / Field | `(-20, -13)` | Wide open corridor between Barangay Hall and Eskinita |
| **Tumbang Preso** | Western Residential Eskinita | `(-22, 2)` | Neighborhood alley clearing with houses & laundry lines |
| **Patintero** | Main Kalye (Asphalt Street) | `(-4, 14)` | Chalk-lined street stretch near parked jeepney & tricycles |
| **Taguan** | Eastern Mango Grove & Chapel | `(22, 6)` | Shaded grove & winding paths beside the bisita |

### 3. New Landmarks & Props (`src/hub/hub-landmarks.ts`)
- **Barangay Hall:** Two-story civic facade with portico pillars, entrance steps, warm lit windows, Philippine flag on a flagpole, bulletin board, and `"BARANGAY HALL"` label.
- **Covered Basketball Court:** Full-court painted concrete slab with center circle and key lines, hoops at both ends, open steel-truss pillars with translucent/high-clearance canopy (registered with `OcclusionCutout` so players stay visible underneath), and courtside benches.
- **Chapel (Bisita):** Cream-and-terracotta neighborhood chapel with pitched roof, belfry arch + cross finial, warm arched windows, stone patio, and flanking benches.
- **Fiesta Food Stalls / Talipapa:** Modular colorful tarpaulin-roofed market stalls (ihaw-ihaw, kakanin, produce) with wooden counters, crates, and warm hanging bulbs.
- **Residential Eskinita:** Clustered 1- and 2-story houses with overhead laundry lines (`createLaundryLine`), sari-sari corner, water drums, tire planters, and potted tropical plants.
- **Wooden Directional Signposts:** Multi-blade wooden signposts at the central plaza crossroads and key street corners with crisp labels pointing to nearby zones and games.

### 4. Ambient Barangay NPCs (`src/hub/hub-npcs.ts`)
- Built with the existing `CharacterRig` using varied Filipino neighborhood palettes (shirts, shorts, hair styles, caps/headbands).
- **12–14 NPCs across three lightweight behaviors:**
  - **Strollers:** Follow closed waypoint loops along sidewalks, plaza paths, and the park, pausing briefly at corners.
  - **Chatting neighbors:** Pairs/trios stationed by the sari-sari store, talipapa stalls, Barangay Hall steps, and chapel patio with subtle idle facing & expression cues.
  - **Kids hanging out:** Small playful cluster near the basketball court and plaza that occasionally hops/celebrates.
- Gentle circle-separation from the player so NPCs never snag or block movement.

### 5. Traversal & Navigation
- **Sprint (Shift):** Wire existing `input.sprint` and `src/core/stamina.ts` (`createStamina`, `stepStamina`) into `hub-scene.ts`. Boosts speed from `5` to `8.2`, accelerates footsteps/dust trail, and shows the existing HUD stamina bar (`ctx.hud.setStamina`) only while draining or recovering.
- **Hub Minimap (`src/hub/hub-minimap.ts`):**
  - Compact warm-toned canvas minimap anchored in the bottom-right corner (shown only in the hub, cleanly removed on `dispose()`).
  - Rotated 45° to match the isometric screen orientation so "up" on the minimap matches "up" on screen.
  - Renders simplified zone blocks (plaza, street, court, hall, chapel, park, talipapa), color-coded game pad dots (using `GAME_CATALOG[id].color`), subtle NPC dots, and a directional player arrow.
  - Clickable toggle button (and `Tab` shortcut) to collapse/expand.
- **Edge-of-Screen Game Markers:** Lightweight directional indicators along the viewport margin for off-screen game pads (colored dot + game title, clamped smoothly inside safe margins and hidden when the pad is on-screen or when a modal/menu is open).

### 6. Module Structure (Keeping Files < 500 Lines)
- `src/hub/hub-layout.ts` — Pure data: `HUB_BOUNDS`, `HUB_SPAWN`, `HUB_PADS`, zone definitions, building boxes, tree/palm positions, colliders, signpost specs, and NPC routes.
- `src/hub/hub-landmarks.ts` — Procedural Three.js builders for Barangay Hall, Covered Basketball Court, Chapel (Bisita), Market Stalls, Flagpole, and Wooden Signposts.
- `src/hub/hub-scenery.ts` — Assembles ground surfaces, roads, paths, landmarks, houses, props, lamps, utility wires, banderitas, and dust motes from `hub-layout.ts`.
- `src/hub/hub-npcs.ts` — Ambient NPC manager (spawning, waypoint strolling, idle chatting, soft player avoidance, disposal).
- `src/hub/hub-minimap.ts` — Hub-only minimap canvas + off-screen edge markers overlay (projected from camera/player state, cleaned up on hub dispose).
- `src/hub/hub-scene.ts` — Ties together player movement + sprint stamina, pad interaction, NPCs, minimap/markers, zone-name status readout, and occlusion cutouts.
- `src/hub/hub-layout.test.ts` — Unit tests verifying spawn & all 6 game pads are inside `HUB_BOUNDS` and clear of `HUB_COLLIDERS`, and that all 6 catalog games have a pad.

---

## Implementation Checklist

- [x] **1. Stage & Shadow Tuning:** Check `src/core/stage.ts` shadow camera `far` plane and fog/ground scaling for `size = 36` so shadows cover the enlarged hub cleanly.
- [x] **2. Hub Layout Data & Tests:** Create `src/hub/hub-layout.ts` with the 72×72 master plan (zones, 6 themed pads, buildings, trees, colliders, signposts, NPC specs) and add `src/hub/hub-layout.test.ts` validating pad/spawn clearance and bounds.
- [x] **3. Landmark Builders:** Create `src/hub/hub-landmarks.ts` with procedural builders for the Barangay Hall, Covered Basketball Court, Chapel (Bisita), Market/Talipapa Stalls, and Wooden Directional Signposts.
- [x] **4. Enlarged Hub Scenery:** Update `src/hub/hub-scenery.ts` to build all five zones (Central Plaza, North Civic/Court, South Street & Talipapa, West Residential Eskinita, East Chapel & Mango Grove) with cohesive paths, lighting, utility lines, and banderitas.
- [x] **5. Ambient NPCs:** Create `src/hub/hub-npcs.ts` and integrate strolling, chatting, and hanging-out barangay NPCs with gentle player avoidance.
- [x] **6. Sprint & Zone Status:** Wire Shift sprint + `stamina.ts` + HUD stamina bar + current zone indicator into `src/hub/hub-scene.ts`, and update hub help text.
- [x] **7. Minimap & Off-Screen Markers:** Create `src/hub/hub-minimap.ts` and matching styles in `src/style.css` for the 45°-aligned hub minimap and edge-of-screen game pad indicators.
- [x] **8. Verify:** Run `npm test`, `npm run typecheck`, and `npm run build` and fix any issues.
