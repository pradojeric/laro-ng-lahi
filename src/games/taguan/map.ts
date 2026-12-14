import type { Vec2 } from '../../core/types';
import { distance } from '../../core/vec2';
import { inflate, pointInAabb, type Aabb } from '../../entities/collision';

export type ObstacleKind = 'store' | 'jeepney' | 'wall' | 'house' | 'crates' | 'drum' | 'hedge' | 'tree';

export interface Obstacle {
  kind: ObstacleKind;
  box: Aabb;
}

export const MAP_HALF = 14;
/** The post the seeker counts at; touching it saves the hider. */
export const BASE: Readonly<Vec2> = { x: 0, z: 0 };

const box = (minX: number, maxX: number, minZ: number, maxZ: number): Aabb => ({ minX, maxX, minZ, maxZ });

export const OBSTACLES: readonly Obstacle[] = [
  { kind: 'store', box: box(-12, -7, -12, -8) },
  { kind: 'jeepney', box: box(4, 10, -9.5, -7.3) },
  { kind: 'wall', box: box(-3, 3, 6, 6.6) },
  { kind: 'wall', box: box(-1, -0.4, -12, -7) },
  { kind: 'house', box: box(7, 12, 5, 10) },
  { kind: 'house', box: box(-8, -3, 9, 13) },
  { kind: 'crates', box: box(-9, -7.5, 2, 3.5) },
  { kind: 'crates', box: box(0.5, 2, 9.5, 11) },
  { kind: 'drum', box: box(3.2, 4.2, 2, 3) },
  { kind: 'hedge', box: box(-12.5, -11, 4, 12) },
  { kind: 'tree', box: box(-5, -4.2, -4.6, -3.8) },
  { kind: 'tree', box: box(9.6, 10.4, -1.4, -0.6) },
];

export const OBSTACLE_BOXES: readonly Aabb[] = OBSTACLES.map((o) => o.box);

/** Points just outside each side of every obstacle: where a seeker should go look. */
export function hidingSpots(): Vec2[] {
  const spots: Vec2[] = [];
  const grown = OBSTACLE_BOXES.map((b) => inflate(b, 0.5));
  for (const { minX, maxX, minZ, maxZ } of OBSTACLE_BOXES) {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const candidates = [
      { x: minX - 1, z: cz },
      { x: maxX + 1, z: cz },
      { x: cx, z: minZ - 1 },
      { x: cx, z: maxZ + 1 },
    ];
    for (const p of candidates) {
      if (Math.abs(p.x) > MAP_HALF - 1 || Math.abs(p.z) > MAP_HALF - 1) continue;
      if (grown.some((b) => pointInAabb(p, b))) continue;
      if (distance(p, BASE) < 3) continue;
      spots.push(p);
    }
  }
  return spots;
}
