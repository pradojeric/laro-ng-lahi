import type { Vec2 } from './types';

export const vec = (x = 0, z = 0): Vec2 => ({ x, z });
export const copy = (a: Vec2): Vec2 => ({ x: a.x, z: a.z });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z });
export const scale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, z: a.z * s });
export const length = (a: Vec2): number => Math.hypot(a.x, a.z);
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function normalize(a: Vec2): Vec2 {
  const l = length(a);
  return l > 1e-9 ? { x: a.x / l, z: a.z / l } : { x: 0, z: 0 };
}

export function directionTo(from: Vec2, to: Vec2): Vec2 {
  return normalize(sub(to, from));
}

/** Heading angle matching three.js rotation.y for a model facing +z. */
export const angleOf = (dir: Vec2): number => Math.atan2(dir.x, dir.z);
export const fromAngle = (a: number): Vec2 => ({ x: Math.sin(a), z: Math.cos(a) });

/** Signed smallest difference b - a, in (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
