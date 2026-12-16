/**
 * Street Boxing simulation facade. Pure TypeScript (no Three.js / DOM):
 * - fighter.ts: per-fighter timers, input → guard/slip/punch/footwork, ring bounds & ropes
 * - combat.ts: punch startup/cancels and hit resolution (slip, parry, guard, counters, combos, daze)
 * - knockdown.ts: knockdowns, the referee's count and get-ups
 * - gauntlet.ts: challenger progression and perks
 * - match.ts: state creation, round flow, time-up decisions, the fixed-step entry point
 * - scoring.ts: points, score, stars
 */
export * from './types';
export * from './punches';
export * from './roster';
export { canStartPunch } from './combat';
export { choosePerk } from './gauntlet';
export { createStreetBoxingState, fighterDistance, stepStreetBoxing } from './match';
export { streetBoxingScore, streetBoxingStars } from './scoring';
export { challengerLabel as currentChallengerLabel } from './roster';
