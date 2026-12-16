import type { Vec2 } from '../../core/types.js';
import { add, clamp, directionTo, distance, length, normalize, scale, sub } from '../../core/vec2.js';
import {
  BASES,
  DIAMOND,
  FIELDER_HOME_POS,
  HOME,
  MOUND,
  aimAngleToDir,
  distFromHome,
  isInSafeZone,
  nextBase,
  type BaseIndex,
  type FielderRole,
} from './diamond.js';
import { isLivePegThrow, kickTimingTier, type BallState } from './ball.js';

export interface AiPitchPlan {
  /** Initial pitch roll speed (m/s). */
  speed: number;
  /** Lateral curve acceleration (m/s^2). */
  curveAccel: number;
  /** Lateral target offset across home plate (m). */
  targetOffset: number;
  /** Windup delay before releasing the pitch (seconds). */
  delay: number;
}

export interface AiKickDecision {
  swing: boolean;
  aimDir: Vec2;
}

export interface AiFielderView {
  id: string;
  role: FielderRole;
  pos: Vec2;
  hasBall: boolean;
  throwCooldown: number;
}

export interface AiRunnerView {
  id: string;
  pos: Vec2;
  vel: Vec2;
  /** Last base safely reached (0 = home/batter, 1 = 1st, 2 = 2nd, 3 = 3rd). */
  currentBase: BaseIndex;
  /** Next base the runner is aiming for. */
  targetBase: BaseIndex;
  /** True if currently safely standing on currentBase. */
  onBase: boolean;
  /** True if forced to vacate currentBase by a trailing runner/batter. */
  forced: boolean;
  /** True if this runner is the batter who just kicked the ball. */
  isBatter: boolean;
  /** True if active on the basepaths (not out, not scored). */
  active: boolean;
}

export type AiThrowKind = 'none' | 'force' | 'peg' | 'mound';

export interface AiFielderAction {
  move: Vec2;
  sprint: boolean;
  throwTarget: Vec2 | null;
  throwKind: AiThrowKind;
}

export interface AiRunnerAction {
  move: Vec2;
  sprint: boolean;
  wantsHold: boolean;
}

const THROW_SPEED_ESTIMATE = 16.5;
const PITCH_RIGHT: Readonly<Vec2> = Object.freeze({ x: Math.SQRT1_2, z: -Math.SQRT1_2 });

/** Chooses pitch speed, slight curve, and windup delay for the AI pitcher. */
export function chooseAiPitch(
  rng: () => number,
  strikes: number,
  inning: number,
): AiPitchPlan {
  const roll = rng();
  const inningBoost = Math.min(1.0, (inning - 1) * 0.35);
  let speed: number;
  if (roll < 0.28) {
    // Slow changeup
    speed = 5.6 + rng() * 0.9;
  } else if (roll < 0.72) {
    // Standard pitch
    speed = 7.2 + rng() * 1.1 + inningBoost * 0.4;
  } else {
    // Fast roll
    speed = 8.6 + rng() * 1.1 + inningBoost * 0.6;
  }
  const curveScale = strikes >= 1 ? 1.55 : 1.0;
  const curveAccel = (rng() - 0.5) * 2 * curveScale;
  const targetOffset = (rng() - 0.5) * 0.45;
  const delay = 0.65 + rng() * 0.55;
  return { speed, curveAccel, targetOffset, delay };
}

/** Computes the ground target near home plate for a given lateral offset. */
export function pitchTargetForOffset(offset: number): Vec2 {
  const clamped = clamp(offset, -0.65, 0.65);
  return add(HOME, scale(PITCH_RIGHT, clamped));
}

/**
 * Decides whether an AI batter swings at the incoming pitched ball and where they aim.
 * Slightly imperfect so player pitchers can mix speeds/curves for strikeouts.
 */
export function chooseAiKick(
  ball: Readonly<BallState>,
  rng: () => number,
  strikes: number,
): AiKickDecision {
  const tier = kickTimingTier(ball);
  if (tier !== 'sweet' && tier !== 'good') {
    return { swing: false, aimDir: aimAngleToDir(0) };
  }

  // Higher chance to swing on sweet spot or with 2 strikes.
  const baseChance = tier === 'sweet' ? 0.52 : 0.2;
  const strikeBonus = strikes >= 2 ? 0.18 : 0;
  const swing = rng() < baseChance + strikeBonus;

  // Spray mostly in fair territory (-0.65 to +0.65 rad) with occasional foul pull.
  const angle = (rng() - 0.5) * 1.45;
  return { swing, aimDir: aimAngleToDir(angle) };
}

/** Returns the target point the defense should chase for a live ball. */
export function ballChasePoint(ball: Readonly<BallState>): Vec2 {
  if (ball.mode === 'kicked' && ball.bounces === 0 && ball.landingPos) {
    return ball.landingPos;
  }
  return ball.pos;
}

/** Returns the id of the fielder closest to the ball's chase point. */
export function nearestFielderId(
  fielders: readonly AiFielderView[],
  ball: Readonly<BallState>,
): string | null {
  if (fielders.length === 0) return null;
  const target = ballChasePoint(ball);
  let bestId = fielders[0].id;
  let bestDist = Infinity;
  for (const f of fielders) {
    const d = distance(f.pos, target);
    if (d < bestDist) {
      bestDist = d;
      bestId = f.id;
    }
  }
  return bestId;
}

/** Determines which base a non-chasing fielder should cover. */
function coverPointFor(
  role: FielderRole,
  ball: Readonly<BallState>,
  runners: readonly AiRunnerView[],
): Vec2 {
  if (role === 'pitcher') {
    const runnerHeadingHome = runners.some(
      (r) => r.active && !r.onBase && r.targetBase === 0 && r.currentBase === 3,
    );
    return runnerHeadingHome ? HOME : MOUND;
  }
  if (role === 'first') return BASES[1];
  if (role === 'shortstop') return BASES[2];
  if (role === 'third') return BASES[3];
  // Outfielder shifts slightly toward the ball while staying deep.
  const home = FIELDER_HOME_POS.outfield;
  const shift = scale(sub(ball.pos, home), 0.25);
  return {
    x: clamp(home.x + shift.x, -DIAMOND.fenceRadius + 2, -6),
    z: clamp(home.z + shift.z, -DIAMOND.fenceRadius + 2, -6),
  };
}

/** Picks the best throw target (force-out base, off-base runner peg, or pitcher mound). */
export function chooseFielderThrow(
  fielder: Readonly<AiFielderView>,
  runners: readonly AiRunnerView[],
  fielders: readonly AiFielderView[],
): { target: Vec2 | null; kind: AiThrowKind } {
  const activeRunners = runners.filter((r) => r.active);
  const offBaseRunners = activeRunners.filter((r) => !r.onBase);

  if (offBaseRunners.length === 0) {
    // All runners are settled on bases: return ball to pitcher on mound.
    if (fielder.role === 'pitcher') {
      return { target: null, kind: 'none' };
    }
    const pitcher = fielders.find((f) => f.role === 'pitcher');
    return { target: pitcher ? pitcher.pos : MOUND, kind: 'mound' };
  }

  // 1. Check for a strong force-out throw to a covered base (prefer lead forced runner).
  let bestForce: { target: Vec2; priority: number } | null = null;
  for (const r of offBaseRunners) {
    if (!r.forced) continue;
    const baseCoord = BASES[r.targetBase];
    const hasCover = fielders.some(
      (f) => f.id !== fielder.id && distance(f.pos, baseCoord) <= 4.5,
    );
    const runnerDistToBase = distance(r.pos, baseCoord);
    if (hasCover && runnerDistToBase > 1.2) {
      // Lead base (higher targetBase, or 0=home -> 4) gets higher priority.
      const baseRank = r.targetBase === 0 ? 4 : r.targetBase;
      const priority = baseRank * 10 + runnerDistToBase;
      if (!bestForce || priority > bestForce.priority) {
        bestForce = { target: baseCoord, priority };
      }
    }
  }

  // 2. Check for a peg (tama) throw at an off-base runner within clean throwing range.
  let bestPeg: { target: Vec2; dist: number; unforced: boolean } | null = null;
  for (const r of offBaseRunners) {
    const d = distance(fielder.pos, r.pos);
    if (d > 11.5) continue;
    const leadTime = (d / THROW_SPEED_ESTIMATE) * 0.55;
    const aimPoint = add(r.pos, scale(r.vel, leadTime));
    const unforced = !r.forced;
    if (
      !bestPeg ||
      (unforced && !bestPeg.unforced) ||
      (unforced === bestPeg.unforced && d < bestPeg.dist)
    ) {
      bestPeg = { target: aimPoint, dist: d, unforced };
    }
  }

  // Prefer pegging an unforced runner within 9.5 m (can't force them out!).
  if (bestPeg && bestPeg.unforced && bestPeg.dist <= 9.5) {
    return { target: bestPeg.target, kind: 'peg' };
  }
  // Prefer force-out if available.
  if (bestForce) {
    return { target: bestForce.target, kind: 'force' };
  }
  // Otherwise peg the closest off-base runner if in range.
  if (bestPeg) {
    return { target: bestPeg.target, kind: 'peg' };
  }
  // Fallback: throw to the lead off-base runner's target base.
  const lead = offBaseRunners[0];
  return { target: BASES[lead.targetBase], kind: 'force' };
}

/** Computes movement and throw decisions for a single AI-controlled fielder. */
export function stepFielderAi(
  fielder: Readonly<AiFielderView>,
  fielders: readonly AiFielderView[],
  ball: Readonly<BallState>,
  runners: readonly AiRunnerView[],
): AiFielderAction {
  if (fielder.hasBall) {
    if (fielder.throwCooldown > 0) {
      return { move: { x: 0, z: 0 }, sprint: false, throwTarget: null, throwKind: 'none' };
    }
    const decision = chooseFielderThrow(fielder, runners, fielders);
    if (decision.kind === 'none' && fielder.role === 'pitcher') {
      // Walk back to the mound to end the play.
      const toMound = sub(MOUND, fielder.pos);
      const dist = length(toMound);
      return {
        move: dist > 0.35 ? normalize(toMound) : { x: 0, z: 0 },
        sprint: dist > 2.5,
        throwTarget: null,
        throwKind: 'none',
      };
    }
    return {
      move: { x: 0, z: 0 },
      sprint: false,
      throwTarget: decision.target,
      throwKind: decision.kind,
    };
  }

  // If ball is live and loose, the nearest fielder chases it; nearby teammates intercept incoming throws.
  const ballLive = ball.mode === 'kicked' || ball.mode === 'thrown';
  const chaserId = ballLive ? nearestFielderId(fielders, ball) : null;
  const interceptThrow =
    ball.mode === 'thrown' &&
    (distance(fielder.pos, ball.pos) < 5.5 ||
      (ball.throwTarget !== null && distance(fielder.pos, ball.throwTarget) < 3.5));
  const chasing = ballLive && (fielder.id === chaserId || interceptThrow);
  const target = chasing
    ? ballChasePoint(ball)
    : coverPointFor(fielder.role, ball, runners);

  const delta = sub(target, fielder.pos);
  const dist = length(delta);
  if (dist <= 0.25) {
    return { move: { x: 0, z: 0 }, sprint: false, throwTarget: null, throwKind: 'none' };
  }

  return {
    move: normalize(delta),
    sprint: chasing && dist > (interceptThrow ? 1.2 : 1.8),
    throwTarget: null,
    throwKind: 'none',
  };
}

/** Computes movement for an AI base-runner (or AI teammate on base). */
export function stepRunnerAi(
  runner: Readonly<AiRunnerView>,
  allRunners: readonly AiRunnerView[],
  ball: Readonly<BallState>,
  fielders: readonly AiFielderView[],
  holdAll: boolean,
): AiRunnerAction {
  if (!runner.active) {
    return { move: { x: 0, z: 0 }, sprint: false, wantsHold: true };
  }

  // Fly ball auto-hold: existing base runners hold safely until the ball bounces or is caught.
  const isFlyBall = ball.mode === 'kicked' && ball.bounces === 0;
  if (isFlyBall && !runner.isBatter) {
    const baseCoord = BASES[runner.currentBase];
    const d = distance(runner.pos, baseCoord);
    return {
      move: d > 0.2 ? directionTo(runner.pos, baseCoord) : { x: 0, z: 0 },
      sprint: false,
      wantsHold: true,
    };
  }

  // Respect player's E hold-all command for non-forced runners.
  if (holdAll && !runner.forced && !runner.isBatter) {
    const baseCoord = BASES[runner.currentBase];
    const d = distance(runner.pos, baseCoord);
    return {
      move: d > 0.2 ? directionTo(runner.pos, baseCoord) : { x: 0, z: 0 },
      sprint: d > 1.2,
      wantsHold: true,
    };
  }

  // Decide whether to advance to targetBase or hold at currentBase.
  const nextB = nextBase(runner.currentBase);
  const nextOccupied = allRunners.some(
    (other) => other.active && other.id !== runner.id && other.onBase && other.currentBase === nextB && nextB !== 0,
  );

  let shouldAdvance = runner.forced || runner.isBatter;
  if (!shouldAdvance && !nextOccupied) {
    const ballDeep = distFromHome(ball.pos) > 12.5 && ball.mode !== 'held';
    const ballFarFromNext = distance(ball.pos, BASES[nextB]) > 7.5;
    const holderNearNext =
      ball.mode === 'held' &&
      fielders.some((f) => f.hasBall && distance(f.pos, BASES[nextB]) < 6.5);
    const runnerHalfway = !runner.onBase && distance(runner.pos, BASES[nextB]) < 5.2;

    if ((ballDeep || ballFarFromNext || runnerHalfway) && !holderNearNext) {
      shouldAdvance = true;
    }
  }

  const goalBase: BaseIndex = shouldAdvance ? runner.targetBase : runner.currentBase;
  const goalPos = BASES[goalBase];
  const distToGoal = distance(runner.pos, goalPos);

  if (!shouldAdvance && isInSafeZone(runner.pos, runner.currentBase)) {
    return { move: { x: 0, z: 0 }, sprint: false, wantsHold: true };
  }

  let moveDir = distToGoal > 0.15 ? directionTo(runner.pos, goalPos) : { x: 0, z: 0 };

  // Subtle peg-dodge juke if a live throw is coming straight at this off-base runner.
  if (!runner.onBase && isLivePegThrow(ball) && distance(ball.pos, runner.pos) < 5.5) {
    const ballDir = normalize(ball.vel);
    const perp: Vec2 = { x: -ballDir.z, z: ballDir.x };
    moveDir = normalize(add(moveDir, scale(perp, 0.45)));
  }

  return {
    move: moveDir,
    sprint: shouldAdvance && distToGoal > 1.5,
    wantsHold: !shouldAdvance,
  };
}
