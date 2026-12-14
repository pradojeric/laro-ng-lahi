import type { Vec2 } from '../core/types';
import { clamp } from '../core/vec2';

/** Axis-aligned box on the ground plane. */
export interface Aabb {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const inflate = (b: Aabb, r: number): Aabb => ({
  minX: b.minX - r,
  maxX: b.maxX + r,
  minZ: b.minZ - r,
  maxZ: b.maxZ + r,
});

export const pointInAabb = (p: Vec2, b: Aabb): boolean =>
  p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;

/** Moves a circle of radius r centered at p so it no longer overlaps the box. */
export function pushOutOfAabb(p: Vec2, r: number, b: Aabb): Vec2 {
  const cx = clamp(p.x, b.minX, b.maxX);
  const cz = clamp(p.z, b.minZ, b.maxZ);
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return p;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    return { x: cx + (dx / d) * r, z: cz + (dz / d) * r };
  }
  // Center is inside the box: leave through the nearest side.
  const left = p.x - b.minX;
  const right = b.maxX - p.x;
  const near = p.z - b.minZ;
  const far = b.maxZ - p.z;
  const m = Math.min(left, right, near, far);
  if (m === left) return { x: b.minX - r, z: p.z };
  if (m === right) return { x: b.maxX + r, z: p.z };
  if (m === near) return { x: p.x, z: b.minZ - r };
  return { x: p.x, z: b.maxZ + r };
}

export function resolveCircle(p: Vec2, r: number, boxes: readonly Aabb[]): Vec2 {
  let q = p;
  for (const b of boxes) q = pushOutOfAabb(q, r, b);
  return q;
}

/** Fraction t in [0, 1] along a→b where the segment first enters the box, or null. */
export function segmentAabbHit(a: Vec2, b: Vec2, box: Aabb): number | null {
  let tMin = 0;
  let tMax = 1;
  const axes: [number, number, number, number][] = [
    [a.x, b.x - a.x, box.minX, box.maxX],
    [a.z, b.z - a.z, box.minZ, box.maxZ],
  ];
  for (const [origin, delta, lo, hi] of axes) {
    if (Math.abs(delta) < 1e-12) {
      if (origin < lo || origin > hi) return null;
      continue;
    }
    let t1 = (lo - origin) / delta;
    let t2 = (hi - origin) / delta;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  return tMin;
}

export function segmentBlocked(a: Vec2, b: Vec2, boxes: readonly Aabb[]): boolean {
  return boxes.some((box) => segmentAabbHit(a, b, box) !== null);
}

/** Shortest distance from p to the segment a→b. */
export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 1e-12 ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / len2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}
