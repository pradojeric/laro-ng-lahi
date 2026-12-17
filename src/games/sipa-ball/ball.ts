import type { Vec2 } from '../../core/types.js';
import { add, clamp, copy, directionTo, distance, length, scale } from '../../core/vec2.js';
import {
  DIAMOND,
  MOUND,
  clampToField,
  distFromHome,
  isFairPoint,
  isPastInfieldBases,
} from './diamond.js';

export const BALL = {
  /** Radius of the bolang goma (meters). */
  radius: 0.17,
  /** Snappy arcade gravity (m/s^2). */
  gravity: 16.5,
  /** Horizontal air drag coefficient (1/s). */
  airDrag: 0.24,
  /** Ground rolling friction for kicked/thrown balls (1/s). */
  groundFriction: 2.0,
  /** Light friction for rolled pitches so they glide across home plate (1/s). */
  pitchFriction: 0.25,
  /** Vertical bounce restitution (bouncy rubber ball). */
  restitution: 0.6,
  /** Minimum bounce vertical velocity before settling to a roll (m/s). */
  minBounceVy: 0.9,
  /** Ground speed below which the ball comes to a full stop (m/s). */
  stopSpeed: 0.25,
  /** Minimum throw speed required for a live peg (tama) out (m/s). */
  minPegSpeed: 4.5,
  /** Maximum height at which a fielder can catch a fly ball (m). */
  catchMaxHeight: 2.3,
} as const;

export type BallMode = 'held' | 'pitched' | 'kicked' | 'thrown' | 'dead';

export type KickTiming = 'sweet' | 'good' | 'early' | 'late' | 'none';

export interface BallState {
  mode: BallMode;
  pos: Vec2;
  /** Height of ball center above the ground (resting = BALL.radius). */
  y: number;
  vel: Vec2;
  vy: number;
  /** Lateral curve acceleration (m/s^2) applied during pitched roll. */
  curveAccel: number;
  /** Number of ground bounces since last kick or throw. */
  bounces: number;
  /** Actor id holding the ball when mode === 'held'. */
  holderId: string | null;
  /** Optional target ground point for throws (used by view/AI). */
  throwTarget: Vec2 | null;
  /** True if a kicked ball passed 1st/3rd base in fair territory. */
  passedInfieldFair: boolean;
  /** True if a kicked ball cleared the 22 m fence in the air (bounces === 0). */
  clearedFence: boolean;
  /** Farthest distance from home plate reached by the current kick. */
  maxDistance: number;
  /** Predicted first-bounce landing spot while airborne on a fly ball. */
  landingPos: Vec2 | null;
  /** Predicted seconds until first bounce. */
  landingTime: number;
  /** Accumulated roll/spin angle for visual rotation (radians). */
  spin: number;
  /** Visual squash-and-stretch impulse (0..1), decays smoothly. */
  squash: number;
  /** True for Bolang Ginto bonus pitches in Kick Derby. */
  isGolden: boolean;
}

export interface BallStepResult {
  bounced: boolean;
  crossedFenceAir: boolean;
  stopped: boolean;
}

/** Unit vector pointing from pitcher's mound toward home plate. */
const PITCH_FORWARD: Readonly<Vec2> = Object.freeze({ x: Math.SQRT1_2, z: Math.SQRT1_2 });
/** Unit vector perpendicular to pitch line (positive = toward 1st-base side). */
const PITCH_RIGHT: Readonly<Vec2> = Object.freeze({ x: Math.SQRT1_2, z: -Math.SQRT1_2 });

export function createBall(pos: Vec2 = MOUND): BallState {
  return {
    mode: 'held',
    pos: copy(pos),
    y: 1.0,
    vel: { x: 0, z: 0 },
    vy: 0,
    curveAccel: 0,
    bounces: 0,
    holderId: null,
    throwTarget: null,
    passedInfieldFair: false,
    clearedFence: false,
    maxDistance: 0,
    landingPos: null,
    landingTime: 0,
    spin: 0,
    squash: 0,
    isGolden: false,
  };
}

export function holdBall(ball: BallState, holderId: string, pos: Vec2): void {
  ball.mode = 'held';
  ball.holderId = holderId;
  ball.pos = copy(pos);
  ball.y = 1.05;
  ball.vel = { x: 0, z: 0 };
  ball.vy = 0;
  ball.curveAccel = 0;
  ball.bounces = 0;
  ball.throwTarget = null;
  ball.landingPos = null;
  ball.landingTime = 0;
}

export function launchPitch(
  ball: BallState,
  from: Vec2,
  target: Vec2,
  speed: number,
  curveAccel = 0,
  isGolden = false,
): void {
  const dir = directionTo(from, target);
  ball.mode = 'pitched';
  ball.holderId = null;
  ball.pos = copy(from);
  ball.y = BALL.radius;
  ball.vel = scale(dir, speed);
  ball.vy = 0;
  ball.curveAccel = curveAccel;
  ball.bounces = 0;
  ball.throwTarget = copy(target);
  ball.passedInfieldFair = false;
  ball.clearedFence = false;
  ball.maxDistance = 0;
  ball.landingPos = null;
  ball.landingTime = 0;
  ball.squash = 0.25;
  ball.isGolden = isGolden;
}

export function launchKick(
  ball: BallState,
  from: Vec2,
  dir: Vec2,
  horizSpeed: number,
  vertSpeed: number,
): void {
  const unit = length(dir) > 1e-6 ? scale(dir, 1 / length(dir)) : { x: -Math.SQRT1_2, z: -Math.SQRT1_2 };
  ball.mode = 'kicked';
  ball.holderId = null;
  ball.pos = copy(from);
  ball.y = Math.max(BALL.radius + 0.05, ball.y);
  ball.vel = scale(unit, horizSpeed);
  ball.vy = vertSpeed;
  ball.curveAccel = 0;
  ball.bounces = 0;
  ball.throwTarget = null;
  ball.passedInfieldFair = false;
  ball.clearedFence = false;
  ball.maxDistance = distFromHome(from);
  ball.squash = 1.0;

  if (vertSpeed > 0.2) {
    const pred = predictLanding(ball.pos, ball.y, ball.vel, ball.vy);
    ball.landingPos = pred.pos;
    ball.landingTime = pred.time;
  } else {
    ball.landingPos = null;
    ball.landingTime = 0;
  }
}

export function launchThrow(
  ball: BallState,
  from: Vec2,
  to: Vec2,
  speed: number,
  arcVy?: number,
): void {
  const dist = distance(from, to);
  const dir = dist > 1e-5 ? directionTo(from, to) : { x: 0, z: -1 };
  const flightTime = dist / Math.max(1, speed);
  // Default arc arrives at chest height (~0.95 m) from release height (~1.15 m).
  const computedVy =
    arcVy !== undefined
      ? arcVy
      : clamp((0.95 - 1.15 + 0.5 * BALL.gravity * flightTime * flightTime) / Math.max(0.08, flightTime), 0.4, 9.5);

  ball.mode = 'thrown';
  ball.holderId = null;
  ball.pos = copy(from);
  ball.y = 1.15;
  ball.vel = scale(dir, speed);
  ball.vy = computedVy;
  ball.curveAccel = 0;
  ball.bounces = 0;
  ball.throwTarget = copy(to);
  ball.landingPos = null;
  ball.landingTime = 0;
  ball.squash = 0.55;
}

/** Predicts where and when an airborne ball will first hit the ground (y = BALL.radius). */
export function predictLanding(
  pos: Vec2,
  y: number,
  vel: Vec2,
  vy: number,
): { pos: Vec2; time: number } {
  const h = Math.max(0, y - BALL.radius);
  const disc = vy * vy + 2 * BALL.gravity * h;
  const time = (vy + Math.sqrt(Math.max(0, disc))) / BALL.gravity;
  const k = BALL.airDrag;
  const factor = k > 1e-5 ? (1 - Math.exp(-k * time)) / k : time;
  return {
    pos: { x: pos.x + vel.x * factor, z: pos.z + vel.z * factor },
    time,
  };
}

/** Evaluates how close a pitched ball is to the home-plate kick timing ring. */
export function kickTimingTier(ball: Readonly<BallState>): KickTiming {
  if (ball.mode !== 'pitched') return 'none';
  const d = distFromHome(ball.pos);
  const along = ball.pos.x * PITCH_FORWARD.x + ball.pos.z * PITCH_FORWARD.z;
  if (d <= DIAMOND.timingSweetRadius) return 'sweet';
  if (d <= DIAMOND.timingGoodRadius) return 'good';
  if (along < 0 && d <= 3.6) return 'early';
  if (along > 0) return 'late';
  return 'none';
}

/** True when a rolled pitch has passed beyond home plate's kick zone. */
export function isPitchPastPlate(ball: Readonly<BallState>): boolean {
  if (ball.mode !== 'pitched') return false;
  const along = ball.pos.x * PITCH_FORWARD.x + ball.pos.z * PITCH_FORWARD.z;
  return along > DIAMOND.timingGoodRadius + 0.55;
}

/** True when a thrown ball is still live (pre-bounce and fast enough) to peg a runner. */
export function isLivePegThrow(ball: Readonly<BallState>): boolean {
  return ball.mode === 'thrown' && ball.bounces === 0 && length(ball.vel) >= BALL.minPegSpeed;
}

/** Only an untouched fair fly can leave the yard. Check its bottom at the crossing,
 * before ground contact or the end of a fast step can change the result. */
function resolveKickBoundary(ball: BallState, previous: Vec2, previousY: number): boolean {
  if (ball.clearedFence) return false;

  // Keep foul shots reachable without reflecting them back into fair territory before landing.
  for (const axis of ['x', 'z'] as const) {
    if (ball.pos[axis] > DIAMOND.foulMargin - BALL.radius) {
      ball.pos[axis] = DIAMOND.foulMargin - BALL.radius;
      const remaining = predictLanding(ball.pos, ball.y, ball.vel, ball.vy).time;
      const maxReturnSpeed = ball.pos[axis] / (remaining + 0.1);
      ball.vel[axis] = -Math.min(Math.abs(ball.vel[axis]) * 0.35, maxReturnSpeed);
    }
  }

  const radius = distFromHome(ball.pos);
  if (radius < DIAMOND.fenceRadius) return false;
  const before = distFromHome(previous);
  const fraction = before < DIAMOND.fenceRadius
    ? (DIAMOND.fenceRadius - before) / (radius - before) : 0;
  const bottom = previousY + (ball.y - previousY) * fraction - BALL.radius;
  const railTop = DIAMOND.railHeight + DIAMOND.railThickness / 2;
  const fair = isFairPoint(ball.pos);
  if (ball.bounces === 0 && bottom > railTop && fair) {
    ball.clearedFence = true;
    return true;
  }

  const normal = scale(ball.pos, 1 / radius);
  ball.pos = scale(normal, DIAMOND.fenceRadius - BALL.radius);
  const outward = ball.vel.x * normal.x + ball.vel.z * normal.z;
  if (outward > 0) {
    // Beyond the foul poles, send the ball back along its path instead of across the line.
    ball.vel = fair
      ? add(ball.vel, scale(normal, -(1 + BALL.restitution) * outward))
      : scale(ball.vel, -0.35);
    ball.squash = 0.7;
  }
  return false;
}

/** Advances the rubber ball simulation by dt seconds. */
export function stepBall(ball: BallState, dt: number): BallStepResult {
  ball.squash = Math.max(0, ball.squash - dt * 4.5);

  if (ball.mode === 'held' || ball.mode === 'dead') {
    return { bounced: false, crossedFenceAir: false, stopped: false };
  }

  let bounced = false;
  let crossedFenceAir = false;
  let stopped = false;

  if (ball.mode === 'pitched') {
    if (Math.abs(ball.curveAccel) > 1e-5) {
      ball.vel = add(ball.vel, scale(PITCH_RIGHT, ball.curveAccel * dt));
    }
    const damp = Math.exp(-BALL.pitchFriction * dt);
    ball.vel = scale(ball.vel, damp);
    ball.pos = add(ball.pos, scale(ball.vel, dt));
    ball.y = BALL.radius;
    ball.spin += (length(ball.vel) * dt) / BALL.radius;
    if (length(ball.vel) < BALL.stopSpeed) {
      ball.vel = { x: 0, z: 0 };
      stopped = true;
    }
    return { bounced, crossedFenceAir, stopped };
  }

  const previous = ball.pos;
  const previousY = ball.y;
  const airborne = ball.y > BALL.radius + 1e-4 || ball.vy !== 0;
  const drag = airborne ? BALL.airDrag : BALL.groundFriction;
  ball.vel = scale(ball.vel, Math.exp(-drag * dt));
  ball.pos = add(ball.pos, scale(ball.vel, dt));
  if (airborne) {
    ball.vy -= BALL.gravity * dt;
    ball.y += ball.vy * dt;
  }
  if (ball.mode === 'kicked') crossedFenceAir = resolveKickBoundary(ball, previous, previousY);

  if (airborne) {
    if (ball.y <= BALL.radius) {
      ball.y = BALL.radius;
      ball.bounces += 1;
      bounced = true;
      ball.squash = 0.7;
      const bounceVy = Math.abs(ball.vy) * BALL.restitution;
      if (bounceVy >= BALL.minBounceVy) {
        ball.vy = bounceVy;
        ball.vel = scale(ball.vel, 0.85);
      } else {
        ball.vy = 0;
      }
    }
  } else {
    ball.y = BALL.radius;
    if (length(ball.vel) < BALL.stopSpeed) {
      ball.vel = { x: 0, z: 0 };
      stopped = true;
    }
  }

  ball.spin += (length(ball.vel) * dt) / BALL.radius;

  if (ball.mode === 'kicked') {
    const d = distFromHome(ball.pos);
    if (d > ball.maxDistance) ball.maxDistance = d;
    if (!ball.passedInfieldFair && isPastInfieldBases(ball.pos)) {
      ball.passedInfieldFair = true;
    }
    if (ball.bounces === 0 && (ball.y > BALL.radius + 0.02 || ball.vy > 0)) {
      const pred = predictLanding(ball.pos, ball.y, ball.vel, ball.vy);
      ball.landingPos = pred.pos;
      ball.landingTime = pred.time;
    } else {
      ball.landingPos = null;
      ball.landingTime = 0;
    }
  } else {
    ball.landingPos = null;
    ball.landingTime = 0;
  }

  // Keep thrown balls strictly inside the playable field (soft bounce off fence/walls).
  if (ball.mode === 'thrown') {
    const clamped = clampToField(ball.pos);
    if (clamped.x !== ball.pos.x || clamped.z !== ball.pos.z) {
      const r = Math.hypot(ball.pos.x, ball.pos.z);
      if (ball.pos.x <= 0 && ball.pos.z <= 0 && r > DIAMOND.fenceRadius - 0.5) {
        const len = Math.max(1e-5, Math.hypot(clamped.x, clamped.z));
        const nx = -clamped.x / len;
        const nz = -clamped.z / len;
        const dot = ball.vel.x * nx + ball.vel.z * nz;
        if (dot < 0) {
          ball.vel.x = (ball.vel.x - 2 * dot * nx) * 0.35;
          ball.vel.z = (ball.vel.z - 2 * dot * nz) * 0.35;
        }
      } else {
        if (clamped.x !== ball.pos.x) ball.vel.x = -ball.vel.x * 0.35;
        if (clamped.z !== ball.pos.z) ball.vel.z = -ball.vel.z * 0.35;
      }
      ball.pos = clamped;
    }
  } else {
    // Clamp outer play radius for kicked balls after rolling out of the yard.
    const dist = distFromHome(ball.pos);
    if (dist > DIAMOND.playRadius) {
      const s = DIAMOND.playRadius / dist;
      ball.pos = { x: ball.pos.x * s, z: ball.pos.z * s };
      ball.vel = scale(ball.vel, 0.2);
    }
  }

  return { bounced, crossedFenceAir, stopped };
}
