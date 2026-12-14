# Agawan Base — 3v3 and 5v5

Raider and Defender play the same game (only scoring and AI pacing differ), so they merge into one ruleset. The two mode buttons become **3v3** and **5v5**.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Scoring (both modes) | Raider formula: base captures × 3 + your rescues + your tags |
| 5v5 arena | About 20% bigger than the 3v3 street |
| 5v5 round | 90 s, same as 3v3 |
| Stars | 3v3: 4 / 8 / 12 (unchanged). 5v5: 6 / 12 / 18 |
| Old Defender bests | Cleared once, so 5v5 starts fresh. 3v3 keeps the old Raider bests (same formula). |

## Defaults I chose (tell me if any are wrong)

| Topic | Default |
| --- | --- |
| Mode slots | 3v3 uses the `standard` role slot, 5v5 uses the `it` slot. The catalog requires both, so no type changes in the hub, and 3v3 keeps the existing Raider best key. |
| Button labels | "3v3" and "5v5" |
| AI pacing | The Raider behaviour: pace goes up each time Blue captures. The Defender-only tweaks (Red raids harder, Blue AI slower) go away. |
| 5v5 arena size | halfWidth 7.5 → 9, halfLength 11 → 13.2. Bases, prisons and spawns move out with it. |
| 5v5 AI roles | In 3v3, slot 2 anchors defence. In 5v5, slots 2 and 4 anchor defence and slots 0, 1, 3 raid on five spread lanes. |
| Prison | 5 slot positions, so 5 prisoners don't stack. |

## Design

- `sim.ts`: replace `AgawanRole` / `playerRole` with `teamSize: 3 | 5`. The fixed `ARENA` constant becomes `arenaFor(teamSize)`, stored on the state as `s.arena`; sim, AI and view read `s.arena`. Spawns and prison slots get 5 entries and are scaled per arena. Star thresholds come from the team size. Remove the Defender scoring branch and the defender-only speed and level rules.
- `ai.ts`: drop the `isRedInDefender` / `isBlueInDefender` branches; defence anchors come from team size; lane offsets cover 5 lanes.
- `view.ts`: build the street, bases and prisons from `state.arena`; check the shirt and hair lists cover 5 slots.
- `index.ts`: `role === 'it'` → 5v5; one hint and one summary text for both modes; camera clamp uses `s.arena`.
- `catalog.ts`: labels and blurbs for 3v3 and 5v5.
- `best-scores.ts`: one-time removal of the `agawan-base:it` entry, marked done with a separate key so new 5v5 bests are never deleted.

## Checklist

- [x] sim: team size, per-size arena, spawns, prison slots, stars; remove the Defender role
- [x] ai: remove Defender branches; 5v5 lanes and defence anchors
- [x] view: read the arena from state; 5-slot looks
- [x] index: mode from role, unified hint and result text
- [x] catalog: 3v3 / 5v5 labels and blurbs
- [x] best-scores: one-time clear of old Defender bests, plus a test
- [x] tests: update existing tests to `teamSize`; add 5v5 tests (10 players, bigger arena, stars, wipeout needs all 5)
- [x] `npm test`, `npm run typecheck`, then play both modes in the browser
