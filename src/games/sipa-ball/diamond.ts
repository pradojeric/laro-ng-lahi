import type { Vec2 } from '../../core/types.js';
import { add, clamp, distance, length, scale, sub } from '../../core/vec2.js';

export type BaseIndex = 0 | 1 | 2 | 3;

export type FielderRole = 'pitcher' | 'first' | 'shortstop' | 'third' | 'outfield';

export const FIELDER_ROLES: readonly FielderRole[] = [
  'pitcher',
  'first',
  'shortstop',
  'third',
  'outfield',
] as const;

export const DIAMOND = {
  /** Compact barangay plaza spacing between bases (meters). */
  baseSpacing: 10,
  /** Outfield home-run fence radius from home plate (meters). */
  fenceRadius: 22,
  /** Center height and thickness of the yellow top rail, in meters. */
  railHeight: 1.25,
  railThickness: 0.09,
  /** Mid-outfield visual marker arc (meters). */
  midMarkerRadius: 15,
  /** Outer boundary for deep HR balls / overthrows (meters). */
  playRadius: 36,
  /** Playable foul margin behind home, 1st, and 3rd base lines (meters). */
  foulMargin: 5.5,
  /** Safe radius around each base bag (meters). */
  baseSafeRadius: 0.75,
  /** Max lateral offset a runner may stray from the basepaths (meters). */
  basepathCorridor: 2.5,
  /** Home plate timing ring outer radius for good kicks (meters). */
  timingGoodRadius: 1.55,
  /** Home plate timing ring inner radius for sweet-spot kicks (meters). */
  timingSweetRadius: 0.62,
} as const;

/**
 * Isometric-aligned diamond on the XZ plane (camera sits at +x, +y, +z):
 * - Home at (0, 0)
 * - 1st base at (0, -10)  (up-right on screen)
 * - 2nd base at (-10, -10) (straight up on screen)
 * - 3rd base at (-10, 0)  (up-left on screen)
 * - Center field direction is (-0.707, -0.707) (straight up on screen)
 */
export const HOME: Readonly<Vec2> = Object.freeze({ x: 0, z: 0 });
export const FIRST_BASE: Readonly<Vec2> = Object.freeze({ x: 0, z: -DIAMOND.baseSpacing });
export const SECOND_BASE: Readonly<Vec2> = Object.freeze({
  x: -DIAMOND.baseSpacing,
  z: -DIAMOND.baseSpacing,
});
export const THIRD_BASE: Readonly<Vec2> = Object.freeze({ x: -DIAMOND.baseSpacing, z: 0 });

export const BASES: readonly [
  Readonly<Vec2>,
  Readonly<Vec2>,
  Readonly<Vec2>,
  Readonly<Vec2>,
] = Object.freeze([HOME, FIRST_BASE, SECOND_BASE, THIRD_BASE]);

/** Pitcher's mound at the center of the diamond (~7.07 m from home). */
export const MOUND: Readonly<Vec2> = Object.freeze({
  x: -DIAMOND.baseSpacing * 0.5,
  z: -DIAMOND.baseSpacing * 0.5,
});

/** Unit vector from home plate toward dead center field. */
export const CENTER_FIELD_DIR: Readonly<Vec2> = Object.freeze({
  x: -Math.SQRT1_2,
  z: -Math.SQRT1_2,
});

/** Default fielding positions for the 5v5 defense. */
export const FIELDER_HOME_POS: Readonly<Record<FielderRole, Readonly<Vec2>>> = Object.freeze({
  pitcher: MOUND,
  first: Object.freeze({ x: -1.4, z: -9.4 }),
  shortstop: Object.freeze({ x: -9.2, z: -9.2 }),
  third: Object.freeze({ x: -9.4, z: -1.4 }),
  outfield: Object.freeze({ x: -13.2, z: -13.2 }),
});

/** Center-field angle in standard atan2(z, x) coordinates (-3pi/4). */
export const CENTER_FIELD_ANGLE = (-3 * Math.PI) / 4;

export function basePos(base: BaseIndex): Readonly<Vec2> {
  return BASES[base];
}

export function nextBase(base: BaseIndex): BaseIndex {
  return ((base + 1) % 4) as BaseIndex;
}

export function distFromHome(p: Vec2): number {
  return Math.hypot(p.x - HOME.x, p.z - HOME.z);
}

/** True if point lies on or inside the 1st/3rd foul lines (x <= tol and z <= tol). */
export function isFairPoint(p: Vec2, tolerance = 0.08): boolean {
  return p.x <= tolerance && p.z <= tolerance;
}

/** True if point has passed the 1st or 3rd base bags in fair territory. */
export function isPastInfieldBases(p: Vec2): boolean {
  return isFairPoint(p) && (p.x < -DIAMOND.baseSpacing || p.z < -DIAMOND.baseSpacing);
}

/** True if point is in fair territory at or beyond the 22 m home-run fence. */
export function isOverFence(p: Vec2): boolean {
  return isFairPoint(p) && distFromHome(p) >= DIAMOND.fenceRadius;
}

/** True if point is within the safe zone of the given base. */
export function isInSafeZone(p: Vec2, base: BaseIndex): boolean {
  return distance(p, BASES[base]) <= DIAMOND.baseSafeRadius;
}

/** Returns the closest base index and distance to it. */
export function nearestBase(p: Vec2): { base: BaseIndex; dist: number } {
  let best: BaseIndex = 0;
  let bestDist = Infinity;
  for (let i = 0; i < 4; i++) {
    const d = distance(p, BASES[i]);
    if (d < bestDist) {
      bestDist = d;
      best = i as BaseIndex;
    }
  }
  return { base: best, dist: bestDist };
}

/** Closest point on segment AB to point P, plus normalized parameter t in [0, 1] and distance. */
export function nearestPointOnSegment(
  p: Vec2,
  a: Vec2,
  b: Vec2,
): { point: Vec2; t: number; dist: number } {
  const ab = sub(b, a);
  const lenSq = ab.x * ab.x + ab.z * ab.z;
  const t = lenSq > 1e-9 ? clamp(((p.x - a.x) * ab.x + (p.z - a.z) * ab.z) / lenSq, 0, 1) : 0;
  const point = add(a, scale(ab, t));
  return { point, t, dist: distance(p, point) };
}

/**
 * Clamps a base-runner position to stay within `maxOffset` meters (default 2.5 m)
 * of the 4-segment basepath diamond, allowing dodging without running into the outfield.
 */
export function clampToBasepathCorridor(
  p: Vec2,
  maxOffset: number = DIAMOND.basepathCorridor,
): Vec2 {
  let bestPoint: Vec2 = HOME;
  let bestDist = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = BASES[i];
    const b = BASES[(i + 1) % 4];
    const res = nearestPointOnSegment(p, a, b);
    if (res.dist < bestDist) {
      bestDist = res.dist;
      bestPoint = res.point;
    }
  }
  if (bestDist <= maxOffset || bestDist < 1e-9) return { x: p.x, z: p.z };
  const dir = scale(sub(p, bestPoint), maxOffset / bestDist);
  return add(bestPoint, dir);
}

/**
 * Continuous progress around the bases in [0, 4) for ordering runners.
 * `baseHint` (the runner's last touched base 0..3) disambiguates home (0 vs 4).
 */
export function basepathProgress(p: Vec2, baseHint: BaseIndex): number {
  let bestSeg = 0;
  let bestT = 0;
  let bestDist = Infinity;
  for (let i = 0; i < 4; i++) {
    const res = nearestPointOnSegment(p, BASES[i], BASES[(i + 1) % 4]);
    if (res.dist < bestDist) {
      bestDist = res.dist;
      bestSeg = i;
      bestT = res.t;
    }
  }
  const prog = bestSeg + bestT;
  // If runner has already reached 3rd base and is near home, report ~4 instead of ~0.
  if (baseHint === 3 && prog < 0.5) return 4;
  return prog;
}

/** Clamps a fielder position inside the playable field and outfield fence. */
export function clampToField(p: Vec2): Vec2 {
  const maxFoul = DIAMOND.foulMargin;
  let x = clamp(p.x, -DIAMOND.fenceRadius + 0.5, maxFoul);
  let z = clamp(p.z, -DIAMOND.fenceRadius + 0.5, maxFoul);
  const r = Math.hypot(x, z);
  const maxR = DIAMOND.fenceRadius - 0.5;
  if (x <= 0 && z <= 0 && r > maxR) {
    const s = maxR / r;
    x *= s;
    z *= s;
  }
  return { x, z };
}

/**
 * Converts a spray angle (radians from center field: 0 = center, +pi/4 = 1st line, -pi/4 = 3rd line)
 * to a unit direction vector on the XZ plane.
 */
export function aimAngleToDir(angleFromCenter: number): Vec2 {
  const theta = CENTER_FIELD_ANGLE + angleFromCenter;
  return { x: Math.cos(theta), z: Math.sin(theta) };
}

/**
 * Returns the signed angle in radians relative to center field:
 * 0 = center field, +pi/4 = 1st base line, -pi/4 = 3rd base line.
 */
export function sprayAngleOf(dir: Vec2): number {
  if (length(dir) < 1e-9) return 0;
  let diff = Math.atan2(dir.z, dir.x) - CENTER_FIELD_ANGLE;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  return diff;
}
