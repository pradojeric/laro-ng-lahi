import { describe, expect, it } from 'vitest';
import { distanceToSegment, pushOutOfAabb, segmentAabbHit } from './collision';
import { NavGrid } from './nav-grid';

const box = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };

describe('pushOutOfAabb', () => {
  it('leaves a circle that does not overlap untouched', () => {
    expect(pushOutOfAabb({ x: 3, z: 0 }, 0.5, box)).toEqual({ x: 3, z: 0 });
  });

  it('pushes an overlapping circle to the nearest face', () => {
    const p = pushOutOfAabb({ x: 1.2, z: 0 }, 0.5, box);
    expect(p.x).toBeCloseTo(1.5);
    expect(p.z).toBeCloseTo(0);
  });

  it('pushes a center inside the box out through the closest side', () => {
    expect(pushOutOfAabb({ x: 0, z: 0.9 }, 0.5, box)).toEqual({ x: 0, z: 1.5 });
  });
});

describe('segmentAabbHit', () => {
  it('returns the entry fraction for a crossing segment', () => {
    expect(segmentAabbHit({ x: -3, z: 0 }, { x: 3, z: 0 }, box)).toBeCloseTo(1 / 3);
  });

  it('returns null when the segment misses', () => {
    expect(segmentAabbHit({ x: -3, z: 2 }, { x: 3, z: 2 }, box)).toBeNull();
  });
});

describe('distanceToSegment', () => {
  it('measures perpendicular distance inside the segment', () => {
    expect(distanceToSegment({ x: 0, z: 2 }, { x: -1, z: 0 }, { x: 1, z: 0 })).toBeCloseTo(2);
  });
});

describe('NavGrid', () => {
  it('finds a path around an obstacle without crossing it', () => {
    const wall = { minX: -0.5, maxX: 0.5, minZ: -4, maxZ: 4 };
    const nav = new NavGrid(-6, -6, 6, 6, 0.5, [wall], 0.3);
    const path = nav.findPath({ x: -3, z: 0 }, { x: 3, z: 0 });
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ x: 3, z: 0 });
    let prev = { x: -3, z: 0 };
    for (const p of path) {
      expect(segmentAabbHit(prev, p, wall)).toBeNull();
      prev = p;
    }
  });
});
