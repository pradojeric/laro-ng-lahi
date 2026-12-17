import { describe, expect, it } from 'vitest';
import { GAME_CATALOG } from '../games/catalog';
import { resolveCircle } from '../entities/collision';
import {
  HUB_BOUNDS,
  HUB_COLLIDERS,
  HUB_NPCS,
  HUB_GAMES,
  HUB_SPAWN,
  zoneAt,
} from './hub-layout';

describe('hub-layout', () => {
  it('places every catalog game group inside bounds and clear of colliders', () => {
    const catalogIds = Object.keys(GAME_CATALOG).sort();
    const groupIds = HUB_GAMES.map((p) => p.id).sort();
    expect(groupIds).toEqual(catalogIds);

    for (const group of HUB_GAMES) {
      expect(Math.abs(group.pos.x)).toBeLessThan(HUB_BOUNDS - 1.5);
      expect(Math.abs(group.pos.z)).toBeLessThan(HUB_BOUNDS - 1.5);
      // A player standing anywhere near the group center should not be pushed by a collider.
      const solved = resolveCircle(group.pos, 1.35, HUB_COLLIDERS);
      expect(solved.x).toBeCloseTo(group.pos.x, 3);
      expect(solved.z).toBeCloseTo(group.pos.z, 3);
    }
  });

  it('places player spawn inside bounds and clear of colliders', () => {
    expect(Math.abs(HUB_SPAWN.x)).toBeLessThan(HUB_BOUNDS - 1);
    expect(Math.abs(HUB_SPAWN.z)).toBeLessThan(HUB_BOUNDS - 1);
    const solved = resolveCircle(HUB_SPAWN, 0.5, HUB_COLLIDERS);
    expect(solved.x).toBeCloseTo(HUB_SPAWN.x, 3);
    expect(solved.z).toBeCloseTo(HUB_SPAWN.z, 3);
  });

  it('keeps NPC spawn points inside bounds and clear of colliders', () => {
    for (const npc of HUB_NPCS) {
      expect(npc.points.length).toBeGreaterThan(0);
      for (const pt of npc.points) {
        expect(Math.abs(pt.x)).toBeLessThan(HUB_BOUNDS - 0.5);
        expect(Math.abs(pt.z)).toBeLessThan(HUB_BOUNDS - 0.5);
        const solved = resolveCircle(pt, 0.35, HUB_COLLIDERS);
        expect(solved.x).toBeCloseTo(pt.x, 3);
        expect(solved.z).toBeCloseTo(pt.z, 3);
      }
    }
  });

  it('resolves named barangay zones across the hub', () => {
    expect(zoneAt(HUB_SPAWN)).toBe('Fiesta Plaza');
    expect(zoneAt({ x: -14, z: -20 })).toBe('Barangay Hall');
    expect(zoneAt({ x: 14, z: -20 })).toBe('Covered Court');
    expect(zoneAt({ x: -22, z: 2 })).toBe('Residential Eskinita');
    expect(zoneAt({ x: 22, z: 6 })).toBe('Chapel & Mango Grove');
    expect(zoneAt({ x: -4, z: 14 })).toBe('Main Kalye');
    expect(zoneAt({ x: -16, z: 24 })).toBe('Fiesta Talipapa');
  });
});
