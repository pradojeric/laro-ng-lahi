# Agawan Base: carry the flag home

Touching the enemy base no longer scores straight away. It picks up the enemy flag, and the carrier scores by bringing it back to their own base.

## Decisions (from Q&A)

| Topic | Choice |
| --- | --- |
| Pickup | An active player who touches the enemy base picks up that team's flag, if the flag is sitting there |
| Score | The carrier touches their own base: +1 team capture (still ×3 in the score), then everyone resets as now |
| Carrier tagged | The flag drops where the tag happened |
| Dropped flag | A teammate of the carrier can pick it up. A defender (the flag's owner) who touches it sends it back to their base right away. It never returns by itself. |
| Carrier speed | 10% slower (walking, sprinting and dodging) |
| Carrier tagging | Can still tag, using the normal recency rule |
| Pickup grace | Short tag immunity right after any pickup |
| Both flags | Both teams can carry a flag at the same time |
| Wipeout | Still scores and resets the round |
| Score formula and stars | Unchanged |

## Defaults I chose (tell me if any are wrong)

| Topic | Default |
| --- | --- |
| Pickup grace | 1.0 s (round start is 0.9 s, rescue is 2.0 s) |
| Pickup range | Base radius at the base. Tag radius (0.85) for a dropped flag. |
| Time runs out mid-carry | No point. The match ends as it does now. |
| Carrier speed penalty | `TUNING.carrierSpeedMultiplier = 0.9`, applied to all movement including dodges |
| AI carrier | Runs home: goes straight for its own base, evading threats, and never tries to recharge or rescue while carrying |
| AI escort | Non-defender raiders guard their carrier: they hunt enemies near the carrier |
| AI defence | An enemy carrier is the top hunt target. If no one can tag it, defenders go home to recharge first. A dropped own flag is sent home if it is close. |
| AI recovery | A raider goes for its team's dropped flag (the enemy flag lying on the field) when it is closer than the enemy base |
| Visuals | Each base has a pole with a flag in the team colour. The carrier holds the flag on a small pole on their back, and a dropped flag lies on the ground. |
| HUD/toasts | "You have the flag! Bring it home!", "Red took our flag!", "Flag dropped!", "Flag returned!". The hint line shows when you are carrying. |
| New events | `flagTaken`, `flagDropped`, `flagReturned`. A score keeps using `captured` (wipeout: false). |

## Design

- **`sim.ts`**: add `FlagState = { holder: string \| null; pos: Vec2; atBase: boolean }`. State gets `flags: Record<Team, FlagState>`, keyed by the team that owns the flag. `resetPositions` puts both flags back at their bases. New tick order:
  1. Base touches (unchanged).
  2. Flag pickups and returns: enemy base or dropped flag → pickup (with grace), defender on own dropped flag → return.
  3. Carrier in own base → `awardCapture`.
  4. Rescues (unchanged).
  5. Tags. A tagged carrier drops the flag at the tag position.
  6. Wipeout (unchanged).

  The carrier's flag moves with them each tick. Helpers: `carriedFlagOf(s, p)` and `isCarrier(s, p)`.
- **`ai.ts`**: a new first priority, `carry` (head home, evade on the way). Turn the old "finish the capture" step into `grab` (take the flag at the base, or a dropped one). Defence and hunt go after an enemy carrier first. Add a `return` intent for a nearby own dropped flag. New intents: `carry`, `grab`, `escort`, `return`. Watch the file size (231 lines now, well under the target).
- **`view.ts`**: a flag mesh for each team. Each frame, place it at its base, on its carrier's back, or on the ground where it dropped.
- **`index.ts`**: toasts for the new events. The hint shows when you carry, when your flag is taken, and when it is dropped.
- **`catalog.ts`**: update the blurb to say "grab their flag and bring it home".

## Checklist

- [x] sim: flag state, pickup + grace, carry speed, drop on tag, return on defender touch, score at own base, reset
- [x] sim tests: pickup, no score until home, score at home, drop on tag, teammate re-pickup, defender return, both flags at once, grace blocks a tag, 10% slower
- [x] ai: carry / grab / escort / return intents; defenders target the carrier
- [x] ai tests: carrier heads home, defender targets carrier, raider recovers dropped flag
- [x] view: base flag poles and moving flags
- [x] index: toasts, hint text
- [x] catalog: blurb
- [x] `npm test`, `npm run typecheck`, then play 3v3 in the browser (5v5 and a full flag run not yet seen in the browser)
