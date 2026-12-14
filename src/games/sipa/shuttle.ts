import type { Vec2 } from '../../core/types';
import { clamp, copy } from '../../core/vec2';

/** Rectangular play area centered at the origin. */
export interface Bounds {
  halfWidth: number;
  halfDepth: number;
}

/** Ball-flight constants shared by every Sipa mode. */
export const SHUTTLE = {
  gravity: 11.8,
  /** Vertical window for a Sweet-Spot / Perfect kick (knee-to-shin height). */
  sweetMinY: 0.22,
  sweetMaxY: 0.88,
  /** Vertical window for a Good kick. */
  goodMinY: 0.04,
  goodMaxY: 1.55,
  /** Maximum upward speed at which the sipa can still be kicked (prevents double-kicking right after launch). */
  kickableMaxVy: 1.2,
  /** Wall bounce horizontal restitution so the sipa stays in the play area. */
  wallBounce: 0.55,
  wallMargin: 0.35,
} as const;

export type KickTier = 'sweet' | 'good';
export type KickWindow = 'sweet' | 'good' | 'high' | 'grounded';

/** The flying part of a sipa: what physics, kick windows and landing prediction need. */
export interface Shuttle {
  state: 'serve' | 'air' | 'dropped';
  pos: Vec2;
  y: number;
  vel: Vec2;
  vy: number;
}

/** Current kick window of the sipa based on height and vertical velocity. */
export function kickWindowOf(sipa: Readonly<Shuttle>): KickWindow {
  if (sipa.state !== 'air') return 'grounded';
  if (sipa.vy > SHUTTLE.kickableMaxVy) return 'high';
  if (sipa.y >= SHUTTLE.sweetMinY && sipa.y <= SHUTTLE.sweetMaxY) return 'sweet';
  if (sipa.y >= SHUTTLE.goodMinY && sipa.y <= SHUTTLE.goodMaxY) return 'good';
  return sipa.y > SHUTTLE.goodMaxY ? 'high' : 'grounded';
}

/** Seconds until a sipa at height y launched with vy lands. */
export function flightTimeFor(vy: number, y: number): number {
  return (vy + Math.sqrt(vy * vy + 2 * SHUTTLE.gravity * Math.max(0.1, y))) / SHUTTLE.gravity;
}

/**
 * Analytically predicts where and when the sipa will hit y = 0 under current gravity and wind.
 * Reflects once off the walls so the landing marker stays inside the play area.
 */
export function predictLanding(
  sipa: Readonly<Shuttle>,
  wind: Readonly<Vec2>,
  bounds: Readonly<Bounds>,
): { pos: Vec2; time: number } {
  if (sipa.state !== 'air') {
    return { pos: copy(sipa.pos), time: 0 };
  }
  const g = SHUTTLE.gravity;
  const disc = Math.max(0, sipa.vy * sipa.vy + 2 * g * Math.max(0, sipa.y));
  const time = (sipa.vy + Math.sqrt(disc)) / g;
  let x = sipa.pos.x + sipa.vel.x * time + 0.5 * wind.x * time * time;
  let z = sipa.pos.z + sipa.vel.z * time + 0.5 * wind.z * time * time;
  const maxX = bounds.halfWidth - SHUTTLE.wallMargin;
  const maxZ = bounds.halfDepth - SHUTTLE.wallMargin;
  if (x > maxX) x = maxX - (x - maxX) * SHUTTLE.wallBounce;
  else if (x < -maxX) x = -maxX + (-maxX - x) * SHUTTLE.wallBounce;
  if (z > maxZ) z = maxZ - (z - maxZ) * SHUTTLE.wallBounce;
  else if (z < -maxZ) z = -maxZ + (-maxZ - z) * SHUTTLE.wallBounce;
  return {
    pos: { x: clamp(x, -maxX, maxX), z: clamp(z, -maxZ, maxZ) },
    time,
  };
}

/** Horizontal velocity that lands the sipa on target for a given launch vy, partly compensating wind. */
export function aimedVelocity(
  sipa: Readonly<Shuttle>,
  wind: Readonly<Vec2>,
  target: Vec2,
  vy: number,
  windComp: number,
): Vec2 {
  const flightTime = flightTimeFor(vy, sipa.y);
  return {
    x: (target.x - sipa.pos.x) / flightTime - 0.5 * wind.x * flightTime * windComp,
    z: (target.z - sipa.pos.z) / flightTime - 0.5 * wind.z * flightTime * windComp,
  };
}

/**
 * Advances a flying sipa by dt under gravity and wind, bouncing off the walls.
 * Returns true on the tick it hits the ground (it is then left at rest at y = 0).
 */
export function stepShuttleAir(sipa: Shuttle, wind: Readonly<Vec2>, bounds: Readonly<Bounds>, dt: number): boolean {
  sipa.vel.x += wind.x * dt;
  sipa.vel.z += wind.z * dt;
  sipa.vy -= SHUTTLE.gravity * dt;

  sipa.pos.x += sipa.vel.x * dt;
  sipa.pos.z += sipa.vel.z * dt;
  sipa.y += sipa.vy * dt;

  const maxX = bounds.halfWidth - SHUTTLE.wallMargin;
  const maxZ = bounds.halfDepth - SHUTTLE.wallMargin;
  if (sipa.pos.x > maxX) {
    sipa.pos.x = maxX;
    sipa.vel.x = -Math.abs(sipa.vel.x) * SHUTTLE.wallBounce;
  } else if (sipa.pos.x < -maxX) {
    sipa.pos.x = -maxX;
    sipa.vel.x = Math.abs(sipa.vel.x) * SHUTTLE.wallBounce;
  }
  if (sipa.pos.z > maxZ) {
    sipa.pos.z = maxZ;
    sipa.vel.z = -Math.abs(sipa.vel.z) * SHUTTLE.wallBounce;
  } else if (sipa.pos.z < -maxZ) {
    sipa.pos.z = -maxZ;
    sipa.vel.z = Math.abs(sipa.vel.z) * SHUTTLE.wallBounce;
  }

  if (sipa.y > 0) return false;
  sipa.y = 0;
  sipa.vy = 0;
  sipa.vel = { x: 0, z: 0 };
  return true;
}
