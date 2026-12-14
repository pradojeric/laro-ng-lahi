import type { InputCommand, Vec2 } from '../../core/types';
import { clamp, distance, length } from '../../core/vec2';
import { createBurst, createStamina, stepBurst, stepStamina, type Burst, type Stamina } from '../../core/stamina';
import { ramp, starsFor, type StarThresholds } from '../../core/scoring';

/** Court runs along z; home is behind startZ, the far end is past endZ. */
export const COURT = {
  halfWidth: 3,
  startZ: -9,
  endZ: 9,
  zoneDepth: 3,
  guardLines: [-6, -2, 2, 6],
} as const;

export const TUNING = {
  runnerSpeed: 5,
  guardSpeed: 3.4,
  patototSpeed: 2.8,
  tagRadius: 0.7,
  roundTime: 90,
  lives: 3,
  invulnerableTime: 1.2,
  sprintMultiplier: 1.35,
  /** Dodge: a short, fast sideways (x) burst for juking guards; forward speed is unchanged. */
  dodgeTime: 0.18,
  dodgeSpeed: 14,
  dodgeCooldown: 1.1,
} as const;

/** Round trips for 1, 2 and 3 stars. */
export const STAR_THRESHOLDS: StarThresholds = [2, 4, 6];
/** Playing guard: tags for 1, 2 and 3 stars. */
export const GUARD_STAR_THRESHOLDS: StarThresholds = [8, 11, 14];
/** Each round trip raises the level; guards stop getting harder here. */
export const MAX_LEVEL = 6;

export interface LevelTuning {
  guardSpeed: number;
  patototSpeed: number;
  /** Seconds between a guard re-reading the runner's position. */
  reaction: number;
  /** How far (along z) a line guard notices the runner. */
  lineAwareness: number;
  /** How far (along x) from the center line the patotot notices the runner. */
  centerAwareness: number;
  /** Seconds ahead guards extrapolate the runner's movement. */
  lead: number;
  /** 0..1: how strongly a guard covers the half of its line the guard before it leaves open. */
  teamwork: number;
}

export function tuningFor(level: number): LevelTuning {
  return {
    guardSpeed: ramp(level, MAX_LEVEL, TUNING.guardSpeed, 4.6),
    patototSpeed: ramp(level, MAX_LEVEL, TUNING.patototSpeed, 4.0),
    reaction: ramp(level, MAX_LEVEL, 0.18, 0.07),
    lineAwareness: ramp(level, MAX_LEVEL, 4.5, 6.5),
    centerAwareness: ramp(level, MAX_LEVEL, 2, 3),
    lead: ramp(level, MAX_LEVEL, 0, 0.25),
    teamwork: ramp(level, MAX_LEVEL, 0, 0.8),
  };
}

/** Level the guards play at. As guard, the player's side stays at level 0 and the level drives the runner AI. */
export const guardLevel = (s: PatinteroState): number => (s.playerRole === 'guard' ? 0 : s.level);

/** The player's score: round trips as runner, tags as guard. */
export const patinteroScore = (s: PatinteroState): number => (s.playerRole === 'guard' ? s.tags : s.score);
export const patinteroStars = (s: PatinteroState) =>
  starsFor(patinteroScore(s), s.playerRole === 'guard' ? GUARD_STAR_THRESHOLDS : STAR_THRESHOLDS);

export const RUNNER_ID = 'runner';
export const PATOTOT_ID = 'patotot';
export const HOME: Readonly<Vec2> = { x: 0, z: COURT.startZ - 1.5 };

export interface Guard {
  id: string;
  /** Line guards slide along x on their line; the patotot slides along z on the center line. */
  kind: 'line' | 'center';
  lineZ: number;
  pos: Vec2;
}

export type PatinteroRole = 'runner' | 'guard';

export interface PatinteroState {
  playerRole: PatinteroRole;
  runner: Vec2;
  guards: Guard[];
  phase: 'going' | 'returning';
  /** Round trips the runner has completed. */
  score: number;
  /** Times the guards tagged the runner; the player's score as guard. */
  tags: number;
  /** Difficulty; rises with each of the player's points (round trips as runner, tags as guard). */
  level: number;
  lives: number;
  timeLeft: number;
  invulnerable: number;
  over: boolean;
  stamina: Stamina;
  sprinting: boolean;
  dodge: Burst;
  /** Direction of the current or last dodge. */
  dodgeDir: Vec2;
}

export type PatinteroEvent = 'tagged' | 'turned' | 'scored' | 'out' | 'timeUp' | 'dodged';

export function createPatinteroState(playerRole: PatinteroRole = 'runner'): PatinteroState {
  const lineGuards: Guard[] = COURT.guardLines.map((z, i) => ({
    id: `guard-${i}`,
    kind: 'line',
    lineZ: z,
    pos: { x: i % 2 === 0 ? -1.5 : 1.5, z },
  }));
  return {
    playerRole,
    runner: { ...HOME },
    guards: [...lineGuards, { id: PATOTOT_ID, kind: 'center', lineZ: 0, pos: { x: 0, z: 0 } }],
    phase: 'going',
    score: 0,
    tags: 0,
    level: 0,
    lives: TUNING.lives,
    timeLeft: TUNING.roundTime,
    invulnerable: 0,
    over: false,
    stamina: createStamina(),
    sprinting: false,
    dodge: createBurst(),
    dodgeDir: { x: 1, z: 0 },
  };
}

/** Sideways direction for a dodge: the way the runner steers, or away from the nearest guard. */
function dodgeDirection(s: PatinteroState, move: Vec2): Vec2 {
  if (Math.abs(move.x) > 0.1) return { x: Math.sign(move.x), z: 0 };
  let nearest: Guard | null = null;
  for (const g of s.guards) {
    if (!nearest || distance(g.pos, s.runner) < distance(nearest.pos, s.runner)) nearest = g;
  }
  return { x: nearest && nearest.pos.x > s.runner.x ? -1 : 1, z: 0 };
}

function moveRunner(s: PatinteroState, run: InputCommand, dt: number, events: PatinteroEvent[]): void {
  if (stepBurst(s.dodge, run.dodge, TUNING.dodgeTime, TUNING.dodgeCooldown, dt)) {
    s.dodgeDir = dodgeDirection(s, run.move);
    events.push('dodged');
  }
  const moving = length(run.move) > 0.1;
  s.sprinting = stepStamina(s.stamina, run.sprint, moving && s.dodge.active === 0, dt);
  let vx: number;
  let vz: number;
  const speed = TUNING.runnerSpeed * (s.sprinting ? TUNING.sprintMultiplier : 1);
  if (s.dodge.active > 0) {
    vx = s.dodgeDir.x * TUNING.dodgeSpeed;
    vz = run.move.z * TUNING.runnerSpeed;
  } else {
    vx = run.move.x * speed;
    vz = run.move.z * speed;
  }
  s.runner.x = clamp(s.runner.x + vx * dt, -COURT.halfWidth, COURT.halfWidth);
  s.runner.z = clamp(s.runner.z + vz * dt, COURT.startZ - COURT.zoneDepth, COURT.endZ + COURT.zoneDepth);
}

/** Advances the round by dt. Mutates state; returns what happened this tick. */
export function stepPatintero(
  s: PatinteroState,
  inputs: Readonly<Record<string, InputCommand>>,
  dt: number,
): PatinteroEvent[] {
  const events: PatinteroEvent[] = [];
  if (s.over) return events;

  s.timeLeft = Math.max(0, s.timeLeft - dt);
  s.invulnerable = Math.max(0, s.invulnerable - dt);

  const run = inputs[RUNNER_ID];
  if (run) moveRunner(s, run, dt, events);

  const tune = tuningFor(guardLevel(s));
  for (const g of s.guards) {
    const cmd = inputs[g.id];
    if (!cmd) continue;
    if (g.kind === 'line') {
      const dx = clamp(cmd.move.x, -1, 1) * tune.guardSpeed * dt;
      g.pos.x = clamp(g.pos.x + dx, -COURT.halfWidth, COURT.halfWidth);
    } else {
      const dz = clamp(cmd.move.z, -1, 1) * tune.patototSpeed * dt;
      g.pos.z = clamp(g.pos.z + dz, COURT.startZ, COURT.endZ);
    }
  }

  if (s.phase === 'going' && s.runner.z > COURT.endZ) {
    s.phase = 'returning';
    events.push('turned');
  } else if (s.phase === 'returning' && s.runner.z < COURT.startZ) {
    s.score += 1;
    if (s.playerRole === 'runner') s.level = Math.min(MAX_LEVEL, s.level + 1);
    s.phase = 'going';
    events.push('scored');
  }

  if (s.invulnerable === 0 && s.guards.some((g) => distance(g.pos, s.runner) < TUNING.tagRadius)) {
    s.runner = { ...HOME };
    s.phase = 'going';
    s.invulnerable = TUNING.invulnerableTime;
    events.push('tagged');
    if (s.playerRole === 'guard') {
      // As guard, tags are points and the runner never runs out of lives.
      s.tags += 1;
      s.level = Math.min(MAX_LEVEL, s.level + 1);
    } else {
      s.lives -= 1;
      if (s.lives <= 0) {
        s.over = true;
        events.push('out');
      }
    }
  }

  if (!s.over && s.timeLeft === 0) {
    s.over = true;
    events.push('timeUp');
  }
  return events;
}
