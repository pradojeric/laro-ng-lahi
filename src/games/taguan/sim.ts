import type { InputCommand, Vec2 } from '../../core/types';
import { add, angleDiff, angleOf, clamp, distance, length, scale, sub } from '../../core/vec2';
import { inflate, pointInAabb, resolveCircle, segmentBlocked, type Aabb } from '../../entities/collision';
import { createStamina, stepStamina, type Stamina } from '../../core/stamina';
import { ramp, starsFor, type StarThresholds } from '../../core/scoring';
import { BASE, MAP_HALF, OBSTACLE_BOXES, OBSTACLES } from './map';

export const TUNING = {
  countTime: 10,
  seekTime: 45,
  hiderSpeed: 5,
  seekerSpeed: 3.4,
  seekerRaceSpeed: 5.3,
  visionRange: 7.5,
  visionHalfAngle: 0.6,
  catchRadius: 0.7,
  baseRadius: 1.1,
  agentRadius: 0.35,
  /** The hider must get this far from base, after the count, before touching it counts as a save. */
  leaveDistance: 6,
  sprintMultiplier: 1.3,
  /** Sprinting is loud: the seeker can hear it within this distance. */
  sprintNoiseRadius: 7,
  /** How fast a noise fades once you stop sprinting (meters of radius per second). */
  noiseFade: 14,
  /** Crouching still next to a hedge or crates: the seeker only sees you this close (level 0). */
  crouchVisibleRange: 2.5,
  /** How close to a hedge or crates counts as being in cover. */
  coverDistance: 0.8,
} as const;

/** Hedges and crates are low enough to crouch behind. */
const COVER_BOXES: readonly Aabb[] = OBSTACLES
  .filter((o) => o.kind === 'hedge' || o.kind === 'crates')
  .map((o) => inflate(o.box, TUNING.agentRadius + TUNING.coverDistance));

export const inCover = (p: Vec2): boolean => COVER_BOXES.some((b) => pointInAabb(p, b));

/** Rounds won for 1, 2 and 3 stars. */
export const STAR_THRESHOLDS: StarThresholds = [1, 3, 5];
/** Each round won raises the level, up to this. */
export const MAX_LEVEL = 5;

export interface LevelTuning {
  countTime: number;
  seekerSpeed: number;
  seekerRaceSpeed: number;
  visionRange: number;
  visionHalfAngle: number;
  /** How close the seeker must be to see a hider crouched in cover. */
  crouchVisibleRange: number;
  /** Multiplier on how far away the seeker hears a sprint. */
  hearing: number;
  /** The seeker picks its next hiding spot at random from this many of the nearest unchecked ones. */
  searchChoices: number;
}

export function tuningFor(level: number): LevelTuning {
  return {
    countTime: ramp(level, MAX_LEVEL, TUNING.countTime, 6),
    seekerSpeed: ramp(level, MAX_LEVEL, TUNING.seekerSpeed, 4.4),
    seekerRaceSpeed: ramp(level, MAX_LEVEL, TUNING.seekerRaceSpeed, 5.8),
    visionRange: ramp(level, MAX_LEVEL, TUNING.visionRange, 10),
    visionHalfAngle: ramp(level, MAX_LEVEL, TUNING.visionHalfAngle, 0.8),
    crouchVisibleRange: ramp(level, MAX_LEVEL, TUNING.crouchVisibleRange, 5),
    hearing: ramp(level, MAX_LEVEL, 0.8, 1.3),
    searchChoices: Math.round(ramp(level, MAX_LEVEL, 4, 1)),
  };
}

/** Playing seeker, the player's seeker is fixed at this level; the level drives the hider AI instead. */
export const SEEKER_ROLE_LEVEL = 2;

export const HIDER_ID = 'hider';
export const SEEKER_ID = 'seeker';

export type TaguanPhase = 'counting' | 'seeking' | 'racing' | 'over';
/** A save after spotting is recorded separately from an unopposed return. */
export type TaguanOutcome = 'saved' | 'outran' | 'survived' | 'caught' | 'pung';
export type TaguanRole = 'hider' | 'seeker';
export type TaguanEvent = 'seekStart' | 'spotted' | 'point' | 'clue' | 'roundWon' | 'over';

export interface Seeker {
  pos: Vec2;
  /** Heading in radians (three.js rotation.y convention). */
  facing: number;
}

export interface Hider {
  id: string;
  pos: Vec2;
  leftBase: boolean;
  outcome: TaguanOutcome | null;
  stamina: Stamina;
  sprinting: boolean;
  crouching: boolean;
  hidden: boolean;
  noise: { pos: Vec2; radius: number };
}

export interface TaguanState {
  playerRole: TaguanRole;
  phase: TaguanPhase;
  countLeft: number;
  seekLeft: number;
  hiders: Hider[];
  seeker: Seeker;
  runner: Hider | null;
  clue: { angle: number; remaining: number } | null;
  lastHinted: number;
  outcome: TaguanOutcome | null;
  lastRound: { safe: number; out: number; personal: TaguanOutcome | null } | null;
  rounds: number;
  level: number;
}

export const HIDER_IDS = [HIDER_ID, 'hider2', 'hider3'] as const;

function newRound(countLeft: number) {
  return {
    phase: 'counting' as const, countLeft, seekLeft: TUNING.seekTime,
    seeker: { pos: { x: 0, z: -0.9 }, facing: 0 },
    runner: null, clue: null, lastHinted: -1,
    hiders: HIDER_IDS.map((id, i): Hider => ({
      id, pos: { x: [0, -1, 1][i], z: 1.4 }, leftBase: false, outcome: null,
      stamina: createStamina(), sprinting: false, crouching: false, hidden: false,
      noise: { pos: { ...BASE }, radius: 0 },
    })),
  };
}

export function createTaguanState(playerRole: TaguanRole = 'hider'): TaguanState {
  return { playerRole, rounds: 0, level: 0, outcome: null, lastRound: null, ...newRound(TUNING.countTime) };
}

export const taguanStars = (s: TaguanState) => starsFor(s.rounds, STAR_THRESHOLDS);

export function seekerTuning(s: TaguanState): LevelTuning {
  return s.playerRole === 'seeker'
    ? { ...tuningFor(SEEKER_ROLE_LEVEL), countTime: TUNING.countTime }
    : tuningFor(s.level);
}

/** Whether the seeker's vision cone reaches target with nothing in between. */
export function canSee(
  seeker: Seeker,
  target: Vec2,
  obstacles: readonly Aabb[] = OBSTACLE_BOXES,
  vision: Pick<LevelTuning, 'visionRange' | 'visionHalfAngle'> = tuningFor(0),
): boolean {
  const to = sub(target, seeker.pos);
  const d = length(to);
  if (d > vision.visionRange) return false;
  if (d > 1e-6 && Math.abs(angleDiff(seeker.facing, angleOf(to))) > vision.visionHalfAngle) return false;
  return !segmentBlocked(seeker.pos, target, obstacles);
}

function moveAgent(pos: Vec2, cmd: InputCommand | undefined, speed: number, dt: number): Vec2 {
  if (!cmd) return pos;
  const next = resolveCircle(add(pos, scale(cmd.move, speed * dt)), TUNING.agentRadius, OBSTACLE_BOXES);
  const lim = MAP_HALF - TUNING.agentRadius;
  return { x: clamp(next.x, -lim, lim), z: clamp(next.z, -lim, lim) };
}

/** Moves the hider and updates sprint, crouch and noise. */
function moveHider(s: Hider, cmd: InputCommand | undefined, dt: number): void {
  const moving = !!cmd && length(cmd.move) > 0.1;
  s.sprinting = stepStamina(s.stamina, !!cmd?.sprint, moving, dt);
  s.crouching = !!cmd?.action && !moving;
  s.hidden = s.crouching && inCover(s.pos);
  const speed = TUNING.hiderSpeed * (s.sprinting ? TUNING.sprintMultiplier : 1);
  s.pos = moveAgent(s.pos, cmd, speed, dt);
  if (s.sprinting) {
    s.noise = { pos: { ...s.pos }, radius: TUNING.sprintNoiseRadius };
  } else {
    s.noise.radius = Math.max(0, s.noise.radius - TUNING.noiseFade * dt);
  }
}

/** What the seeker can see this tick: the level's vision, cut short if the hider is crouched in cover. */
export function visionFor(s: TaguanState, hider: Hider): Pick<LevelTuning, 'visionRange' | 'visionHalfAngle'> {
  const tune = seekerTuning(s);
  if (!hider.hidden) return tune;
  return { visionHalfAngle: tune.visionHalfAngle, visionRange: Math.min(tune.visionRange, tune.crouchVisibleRange) };
}

export function score(s: TaguanState) {
  let safe = 0, out = 0;
  for (const h of s.hiders) {
    if (h.outcome === 'saved' || h.outcome === 'outran' || h.outcome === 'survived') safe++;
    else if (h.outcome) out++;
  }
  return { safe, out };
}

export function audibleNoise(s: TaguanState) {
  if (s.phase !== 'seeking') return null;
  const hearing = seekerTuning(s).hearing;
  let best = 0;
  let heard: Vec2 | null = null;
  for (const h of s.hiders) {
    if (h.outcome || !h.noise.radius) continue;
    const strength = h.noise.radius * hearing - distance(s.seeker.pos, h.noise.pos);
    if (strength >= best) {
      best = strength;
      heard = h.noise.pos;
    }
  }
  return heard;
}

function giveClue(s: TaguanState): void {
  for (let offset = 1; offset <= s.hiders.length; offset++) {
    const i = (s.lastHinted + offset) % s.hiders.length;
    const h = s.hiders[i];
    if (h.outcome) continue;
    const sector = Math.PI / 4;
    const angle = Math.round(angleOf(sub(h.pos, s.seeker.pos)) / sector) * sector;
    s.clue = { angle, remaining: 2.5 };
    s.lastHinted = i;
    return;
  }
}

function moveSeeker(s: TaguanState, cmd: InputCommand | undefined, dt: number): void {
  const tune = seekerTuning(s);
  const speed = s.runner ? tune.seekerRaceSpeed : tune.seekerSpeed;
  s.seeker.pos = moveAgent(s.seeker.pos, cmd, speed, dt);
  if (cmd?.aim && distance(cmd.aim, s.seeker.pos) > 1e-6) {
    s.seeker.facing = angleOf(sub(cmd.aim, s.seeker.pos));
  } else if (cmd && length(cmd.move) > 1e-6) s.seeker.facing = angleOf(cmd.move);
}

export function stepTaguan(
  s: TaguanState, inputs: Readonly<Record<string, InputCommand>>, dt: number,
): TaguanEvent[] {
  const events: TaguanEvent[] = [];
  if (s.phase === 'over') return events;
  const active = s.runner ? [s.runner] : s.hiders.filter(h => !h.outcome);
  for (const h of active) {
    moveHider(h, inputs[h.id], dt);
    if (s.phase !== 'counting' && distance(h.pos, BASE) > TUNING.leaveDistance) h.leftBase = true;
  }
  if (s.phase === 'counting') {
    s.countLeft = Math.max(0, s.countLeft - dt);
    if (!s.countLeft) {
      s.phase = 'seeking';
      for (const h of active) {
        h.leftBase = distance(h.pos, BASE) > TUNING.leaveDistance;
        h.noise.radius = 0;
      }
      events.push('seekStart');
    }
    return events;
  }

  moveSeeker(s, inputs[SEEKER_ID], dt);
  const before = s.seekLeft;
  if (!s.runner) s.seekLeft = Math.max(0, before - dt);
  if (s.clue) {
    s.clue.remaining -= dt;
    if (s.clue.remaining <= 0) s.clue = null;
  }

  // Return immediately on a majority, before a reset can affect the next round.
  function resolve(h: Hider, result: TaguanOutcome): boolean {
    h.outcome = result;
    s.outcome = result;
    events.push('point');
    const { safe, out } = score(s);
    if (safe < 2 && out < 2) return false;
    s.lastRound = { safe, out, personal: s.hiders[0].outcome };
    if ((safe >= 2) === (s.playerRole === 'hider')) {
      s.rounds++;
      s.level = Math.min(MAX_LEVEL, s.level + 1);
      Object.assign(s, newRound(seekerTuning(s).countTime));
      events.push('roundWon');
    } else {
      s.phase = 'over';
      s.runner = null;
      events.push('over');
    }
    return true;
  }

  for (const h of active) {
    if (distance(h.pos, s.seeker.pos) < TUNING.catchRadius && resolve(h, 'caught')) return events;
  }
  for (const h of active) {
    if (!h.outcome && h.leftBase && distance(h.pos, BASE) < TUNING.baseRadius && resolve(h, s.runner ? 'outran' : 'saved')) return events;
  }
  if (s.runner) {
    if (!s.runner.outcome && distance(s.seeker.pos, BASE) < TUNING.baseRadius && resolve(s.runner, 'pung')) return events;
    if (s.runner.outcome) {
      s.runner = null;
      s.phase = 'seeking';
      // A sighting on the buzzer grants just that race, no extra search tick.
      if (!s.seekLeft) {
        for (const h of s.hiders) if (!h.outcome && resolve(h, 'survived')) break;
      }
    }
    return events;
  }

  let nearest = Infinity;
  for (const h of active) {
    if (h.outcome) continue;
    const d = distance(s.seeker.pos, h.pos);
    if (d < nearest && canSee(s.seeker, h.pos, OBSTACLE_BOXES, visionFor(s, h))) {
      nearest = d;
      s.runner = h;
    }
  }
  if (s.runner) {
    s.phase = 'racing';
    s.clue = null;
    events.push('spotted');
  } else if (!s.seekLeft) {
    for (const h of active) if (!h.outcome && resolve(h, 'survived')) break;
  } else if ([15, 5].some(t => before > t && s.seekLeft <= t)) {
    giveClue(s);
    events.push('clue');
  }
  return events;
}
