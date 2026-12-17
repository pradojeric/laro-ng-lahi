import { describe, expect, it } from 'vitest';
import type { InputCommand } from '../../core/types';
import { add, angleOf, distance, length, scale, sub } from '../../core/vec2';
import { resolveCircle } from '../../entities/collision';
import { NavGrid } from '../../entities/nav-grid';
import { SeekerBrain } from './ai';
import { hidingSpots, MAP_HALF, OBSTACLE_BOXES } from './map';
import { createTaguanState, TUNING, type TaguanState } from './sim';

const DT = 1 / 60;
const nav = new NavGrid(-MAP_HALF, -MAP_HALF, MAP_HALF, MAP_HALF, 0.5, OBSTACLE_BOXES, TUNING.agentRadius + 0.1);

function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => (x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

function seekingState(): TaguanState {
  const s = createTaguanState();
  s.phase = 'seeking';
  return s;
}

/** Moves the seeker the way the sim does, without the sim's catch and sighting rules. */
function moveSeeker(s: TaguanState, cmd: InputCommand): void {
  const p = resolveCircle(add(s.seeker.pos, scale(cmd.move, TUNING.seekerSpeed * DT)), TUNING.agentRadius, OBSTACLE_BOXES);
  s.seeker.pos = p;
  if (cmd.aim) s.seeker.facing = angleOf(sub(cmd.aim, p));
  else if (length(cmd.move) > 1e-6) s.seeker.facing = angleOf(cmd.move);
}

describe('SeekerBrain', () => {
  it('never reads where the hider is', () => {
    const a = seekingState();
    const b = seekingState();
    b.hiders[0].pos = { x: -12, z: 12 };
    const ba = new SeekerBrain(nav, hidingSpots(), lcg(7));
    const bb = new SeekerBrain(nav, hidingSpots(), lcg(7));
    for (let i = 0; i < 600; i++) {
      const ca = ba.think(a, DT);
      const cb = bb.think(b, DT);
      expect(cb).toEqual(ca);
      moveSeeker(a, ca);
      moveSeeker(b, cb);
    }
  });

  it('does not go back to a spot it has checked until it has checked them all', () => {
    const spots = hidingSpots();
    for (const seed of [1, 2, 3]) {
      const s = seekingState();
      const brain = new SeekerBrain(nav, spots, lcg(seed));
      const visits: string[] = [];
      for (let i = 0; i < 60 * 40; i++) {
        moveSeeker(s, brain.think(s, DT));
        const d = brain.destination;
        const key = d ? `${d.x},${d.z}` : null;
        if (key && visits[visits.length - 1] !== key) visits.push(key);
        if (brain.checkedCount === 0 && i > 0) break; // started over
      }
      expect(visits.length).toBeGreaterThan(3);
      expect(new Set(visits).size).toBe(visits.length);
    }
  });

  it('goes to where it heard a sprint and looks around there', () => {
    const s = seekingState();
    s.seeker = { pos: { x: 6, z: 0 }, facing: 0 };
    const noise = { x: 6, z: -5 };
    s.hiders[0].noise = { pos: { ...noise }, radius: TUNING.sprintNoiseRadius };
    const brain = new SeekerBrain(nav, hidingSpots(), lcg(3));
    let closest = Infinity;
    let lookedAround = false;
    for (let i = 0; i < 60 * 3; i++) {
      const cmd = brain.think(s, DT);
      if (i === 0) s.hiders[0].noise.radius = 0; // one burst of noise only
      moveSeeker(s, cmd);
      closest = Math.min(closest, distance(s.seeker.pos, noise));
      if (closest < 0.5 && cmd.aim) lookedAround = true;
    }
    expect(closest).toBeLessThan(0.5);
    expect(lookedAround).toBe(true);
  });

  it('hears further at higher levels', () => {
    const near = (level: number) => {
      const s = seekingState();
      s.level = level;
      s.seeker = { pos: { x: 6, z: 0 }, facing: Math.PI };
      s.hiders[0].noise = { pos: { x: 6, z: 7.5 }, radius: TUNING.sprintNoiseRadius };
      const brain = new SeekerBrain(nav, hidingSpots(), () => 0);
      brain.think(s, DT);
      return brain.destination?.z === 7.5;
    };
    expect(near(0)).toBe(false);
    expect(near(5)).toBe(true);
  });
});
