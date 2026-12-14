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
/** The hider wins a round by saved or survived, the seeker by caught or pung. */
export type TaguanOutcome = 'saved' | 'survived' | 'caught' | 'pung';
export type TaguanRole = 'hider' | 'seeker';
export type TaguanEvent = 'seekStart' | 'spotted' | 'roundWon' | 'over';

export interface Seeker {
  pos: Vec2;
  /** Heading in radians (three.js rotation.y convention). */
  facing: number;
}

export interface TaguanState {
  playerRole: TaguanRole;
  phase: TaguanPhase;
  countLeft: number;
  seekLeft: number;
  hider: { pos: Vec2; leftBase: boolean };
  seeker: Seeker;
  /** Outcome of the last finished round. */
  outcome: TaguanOutcome | null;
  /** Rounds the player has won this run. Winning a round starts the next; losing one ends the run. */
  rounds: number;
  /** Difficulty; rises with each round won. As seeker it sharpens the hider AI, not the player. */
  level: number;
  stamina: Stamina;
  sprinting: boolean;
  /** Holding crouch while standing still. */
  crouching: boolean;
  /** Crouching still in cover: only visible up close. */
  hidden: boolean;
  /** Last loud sound the hider made; radius fades to 0. */
  noise: { pos: Vec2; radius: number };
}

const HIDER_START: Readonly<Vec2> = { x: 0, z: 1.4 };
const SEEKER_START: Readonly<Vec2> = { x: 0, z: -0.9 };

export function createTaguanState(playerRole: TaguanRole = 'hider'): TaguanState {
  const s: TaguanState = {
    playerRole,
    phase: 'counting',
    countLeft: 0,
    seekLeft: 0,
    hider: { pos: { ...HIDER_START }, leftBase: false },
    seeker: { pos: { ...SEEKER_START }, facing: 0 },
    outcome: null,
    rounds: 0,
    level: 0,
    stamina: createStamina(),
    sprinting: false,
    crouching: false,
    hidden: false,
    noise: { pos: { ...HIDER_START }, radius: 0 },
  };
  startRound(s);
  return s;
}

/** Puts everyone back at base and starts the count for the current level. */
function startRound(s: TaguanState): void {
  s.phase = 'counting';
  s.countLeft = seekerTuning(s).countTime;
  s.seekLeft = TUNING.seekTime;
  s.hider = { pos: { ...HIDER_START }, leftBase: false };
  s.seeker = { pos: { ...SEEKER_START }, facing: 0 };
  s.stamina = createStamina();
  s.noise = { pos: { ...HIDER_START }, radius: 0 };
}

export const taguanStars = (s: TaguanState) => starsFor(s.rounds, STAR_THRESHOLDS);

/** The seeker's speeds, vision and count for this round. */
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
function moveHider(s: TaguanState, cmd: InputCommand | undefined, dt: number): void {
  const moving = !!cmd && length(cmd.move) > 0.1;
  s.sprinting = stepStamina(s.stamina, !!cmd?.sprint, moving, dt);
  s.crouching = !!cmd?.action && !moving;
  s.hidden = s.crouching && inCover(s.hider.pos);
  const speed = TUNING.hiderSpeed * (s.sprinting ? TUNING.sprintMultiplier : 1);
  s.hider.pos = moveAgent(s.hider.pos, cmd, speed, dt);
  if (s.sprinting) {
    s.noise = { pos: { ...s.hider.pos }, radius: TUNING.sprintNoiseRadius };
  } else {
    s.noise.radius = Math.max(0, s.noise.radius - TUNING.noiseFade * dt);
  }
}

/** What the seeker can see this tick: the level's vision, cut short if the hider is crouched in cover. */
export function visionFor(s: TaguanState): Pick<LevelTuning, 'visionRange' | 'visionHalfAngle'> {
  const tune = seekerTuning(s);
  if (!s.hidden) return tune;
  return { visionHalfAngle: tune.visionHalfAngle, visionRange: Math.min(tune.visionRange, tune.crouchVisibleRange) };
}

function endRun(s: TaguanState, outcome: TaguanOutcome, events: TaguanEvent[]): void {
  s.phase = 'over';
  s.outcome = outcome;
  events.push('over');
}

function winRound(s: TaguanState, outcome: TaguanOutcome, events: TaguanEvent[]): void {
  s.outcome = outcome;
  s.rounds += 1;
  s.level = Math.min(MAX_LEVEL, s.level + 1);
  startRound(s);
  events.push('roundWon');
}

const HIDER_WINS: ReadonlySet<TaguanOutcome> = new Set(['saved', 'survived']);

/** Ends the round: the player winning it starts the next round, losing it ends the run. */
function endRound(s: TaguanState, outcome: TaguanOutcome, events: TaguanEvent[]): void {
  const playerWon = HIDER_WINS.has(outcome) === (s.playerRole === 'hider');
  if (playerWon) winRound(s, outcome, events);
  else endRun(s, outcome, events);
}

/** Advances the run by dt. Mutates state; returns what happened this tick. */
export function stepTaguan(
  s: TaguanState,
  inputs: Readonly<Record<string, InputCommand>>,
  dt: number,
): TaguanEvent[] {
  const events: TaguanEvent[] = [];
  if (s.phase === 'over') return events;

  moveHider(s, inputs[HIDER_ID], dt);
  const farFromBase = distance(s.hider.pos, BASE) > TUNING.leaveDistance;

  if (s.phase === 'counting') {
    s.countLeft = Math.max(0, s.countLeft - dt);
    if (s.countLeft === 0) {
      s.phase = 'seeking';
      // Only where the hider is when the count ends matters: walking out and back during the count
      // must not arm an instant save.
      s.hider.leftBase = farFromBase;
      events.push('seekStart');
    }
    return events;
  }
  if (farFromBase) s.hider.leftBase = true;

  const tune = seekerTuning(s);
  const cmd = inputs[SEEKER_ID];
  const speed = s.phase === 'racing' ? tune.seekerRaceSpeed : tune.seekerSpeed;
  s.seeker.pos = moveAgent(s.seeker.pos, cmd, speed, dt);
  if (cmd?.aim && distance(cmd.aim, s.seeker.pos) > 1e-6) {
    s.seeker.facing = angleOf(sub(cmd.aim, s.seeker.pos));
  } else if (cmd && length(cmd.move) > 1e-6) {
    s.seeker.facing = angleOf(cmd.move);
  }

  if (s.phase === 'seeking') s.seekLeft = Math.max(0, s.seekLeft - dt);

  if (distance(s.hider.pos, s.seeker.pos) < TUNING.catchRadius) {
    endRound(s, 'caught', events);
  } else if (s.hider.leftBase && distance(s.hider.pos, BASE) < TUNING.baseRadius) {
    endRound(s, 'saved', events);
  } else if (s.phase === 'racing' && distance(s.seeker.pos, BASE) < TUNING.baseRadius) {
    endRound(s, 'pung', events);
  } else if (s.phase === 'seeking' && canSee(s.seeker, s.hider.pos, OBSTACLE_BOXES, visionFor(s))) {
    s.phase = 'racing';
    events.push('spotted');
  } else if (s.phase === 'seeking' && s.seekLeft === 0) {
    endRound(s, 'survived', events);
  }
  return events;
}
