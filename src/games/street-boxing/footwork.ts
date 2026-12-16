import type { Vec2 } from '../../core/types';
import { add, clamp, directionTo, distance, scale, sub } from '../../core/vec2';
import { DAZE_MOVE_FACTOR, GUARD_MOVE_FACTOR, MIN_SPACING, MOVE_SPEED, RING_HALF, ROPE_ZONE, type FighterState, type Side } from './types';

export class CircleTaps {
  private last: Side = 0;
  private time = 0;

  press(side: Side, now: number): Side {
    const slip = this.last === side && now - this.time <= 250;
    this.last = slip ? 0 : side;
    this.time = now;
    return slip ? side : 0;
  }

  reset(): void {
    this.last = 0;
  }
}

/** The broadcast camera's side of the line joining the fighters. */
export function cameraSide(player: Vec2, opponent: Vec2): Vec2 {
  const axis = directionTo(opponent, player);
  return { x: axis.z, z: -axis.x };
}

export function insideRing(pos: Vec2, limit = RING_HALF): Vec2 {
  return { x: clamp(pos.x, -limit, limit), z: clamp(pos.z, -limit, limit) };
}

export function advanceAlong(f: FighterState, other: FighterState, amount: number): void {
  f.pos = add(f.pos, scale(directionTo(f.pos, other.pos), amount));
}

function stride(f: FighterState, circle: number, dt: number): Vec2 {
  if (f.down || f.staggerTimer > 0 || f.attack || f.slipTimer > 0) return { x: 0, z: 0 };
  const speed = MOVE_SPEED * (f.guarding ? GUARD_MOVE_FACTOR : 1) * (f.dazeTimer > 0 ? DAZE_MOVE_FACTOR : 1);
  const lateral = clamp(circle, -1, 1) * 0.75;
  const step = speed * dt / Math.max(1, Math.hypot(f.moveDir, lateral));
  return { x: lateral * step, z: f.moveDir * step };
}

/** Integrate the relative arc once so circling doesn't slowly increase punching distance. */
export function movePair(p: FighterState, o: FighterState, playerCircle: number, opponentCircle: number, dt: number): void {
  const a = stride(p, playerCircle, dt);
  const b = stride(o, opponentCircle, dt);
  const axis = directionTo(o.pos, p.pos);
  const side = cameraSide(p.pos, o.pos);
  const angle = (a.x - b.x) / Math.max(MIN_SPACING, distance(p.pos, o.pos));
  const radial = add(scale(axis, Math.cos(angle / 2)), scale(side, Math.sin(angle / 2)));
  const tangent = add(scale(side, Math.cos(angle / 2)), scale(axis, -Math.sin(angle / 2)));
  const arc = angle === 0 ? 1 : 2 * Math.sin(angle / 2) / angle;
  p.pos = add(sub(p.pos, scale(radial, a.z)), scale(tangent, a.x * arc));
  o.pos = add(add(o.pos, scale(radial, b.z)), scale(tangent, b.x * arc));
}

export function resolveRingBounds(p: FighterState, o: FighterState): void {
  p.pos = insideRing(p.pos);
  o.pos = insideRing(o.pos);
  const gap = distance(p.pos, o.pos);
  if (gap < MIN_SPACING) {
    // Shift the separated pair together if either endpoint would cross a rope.
    const axis = gap > 0 ? directionTo(o.pos, p.pos) : { x: 0, z: 1 };
    const half = scale(axis, MIN_SPACING / 2);
    const mid = scale(add(p.pos, o.pos), 0.5);
    const roomX = RING_HALF - Math.abs(half.x);
    const roomZ = RING_HALF - Math.abs(half.z);
    const center = { x: clamp(mid.x, -roomX, roomX), z: clamp(mid.z, -roomZ, roomZ) };
    p.pos = add(center, half);
    o.pos = sub(center, half);
  }
  for (const f of [p, o]) f.onRopes = Math.max(Math.abs(f.pos.x), Math.abs(f.pos.z)) >= RING_HALF - ROPE_ZONE;
}
