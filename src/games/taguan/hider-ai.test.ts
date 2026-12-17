import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import { add, distance, fromAngle } from '../../core/vec2';
import { NavGrid } from '../../entities/nav-grid';
import { SeekerBrain } from './ai';
import { HiderBrain, hiderSkillFor } from './hider-ai';
import { hidingSpots, MAP_HALF, OBSTACLE_BOXES } from './map';
import { canSee, createTaguanState, HIDER_ID, MAX_LEVEL, SEEKER_ID, stepTaguan, TUNING, visionFor, type TaguanState } from './sim';

// Isolate the last hider at 1–1 for individual movement and outcome tests.
function decidingPoint(role: 'hider' | 'seeker' = 'hider') {
  const s = createTaguanState(role);
  s.hiders[1].outcome = 'saved';
  s.hiders[2].outcome = 'caught';
  return s;
}

const DT = 1 / 60;
const nav = new NavGrid(-MAP_HALF, -MAP_HALF, MAP_HALF, MAP_HALF, 0.5, OBSTACLE_BOXES, TUNING.agentRadius + 0.1);
const spots = hidingSpots();

function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => (x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/** Runs the sim with the hider AI and a fixed seeker command until `done` or the time runs out. */
function run(s: TaguanState, hider: HiderBrain, seeker: (s: TaguanState) => InputCommand, seconds: number, done: () => boolean): void {
  for (let i = 0; i < seconds / DT && !done(); i++) {
    stepTaguan(s, { [HIDER_ID]: hider.think(s, DT), [SEEKER_ID]: seeker(s) }, DT);
  }
}

describe('HiderBrain', () => {
  it('gets far enough from base during the count for a save to count', () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = decidingPoint('seeker');
      run(s, new HiderBrain(nav, spots, lcg(seed)), () => IDLE_INPUT, 20, () => s.phase !== 'counting');
      expect(s.phase).toBe('seeking');
      expect(s.hiders[0].leftBase).toBe(true);
    }
  });

  it('dashes home for a save when the seeker wanders off', () => {
    const s = decidingPoint('seeker');
    s.level = MAX_LEVEL;
    const brain = new HiderBrain(nav, spots, lcg(5));
    run(s, brain, () => IDLE_INPUT, 20, () => s.phase !== 'counting');
    s.seeker = { pos: { x: -12, z: -12 }, facing: Math.PI };
    run(s, brain, () => IDLE_INPUT, 20, () => s.phase === 'over');
    expect(s.outcome).toBe('saved');
  });

  it('stays put while a seeker by base keeps watch, and so outlasts it', () => {
    const s = decidingPoint('seeker');
    run(s, new HiderBrain(nav, spots, lcg(6)), () => IDLE_INPUT, 80, () => s.phase === 'over');
    expect(s.outcome).toBe('survived');
  });

  it('slips out of view when the seeker looks its way', () => {
    const s = decidingPoint('seeker');
    s.phase = 'seeking';
    s.hiders[0] = { ...s.hiders[0], pos: { x: 6, z: -2 }, leftBase: true };
    // Facing the hider down a clear line, just beyond sight range.
    s.seeker = { pos: { x: -3.4, z: -2 }, facing: Math.PI / 2 };
    expect(canSee(s.seeker, s.hiders[0].pos, OBSTACLE_BOXES, visionFor(s, s.hiders[0]))).toBe(false);
    const brain = new HiderBrain(nav, spots, lcg(7));
    for (let i = 0; i < 90; i++) stepTaguan(s, { [HIDER_ID]: brain.think(s, DT), [SEEKER_ID]: IDLE_INPUT }, DT);
    expect(distance(s.hiders[0].pos, { x: 6, z: -2 })).toBeGreaterThan(1);
    expect(s.phase).toBe('seeking');
  });

  it('plays a full round against the computer seeker without getting stuck', () => {
    const outcomes = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = decidingPoint('seeker');
      const rng = lcg(seed);
      const hider = new HiderBrain(nav, spots, rng);
      const seeker = new SeekerBrain(nav, spots, rng);
      run(s, hider, (st) => seeker.think(st, DT), 80, () => s.phase === 'over' || s.rounds > 0);
      expect(s.outcome).not.toBeNull();
      outcomes.add(s.outcome ?? '');
    }
    expect(outcomes.size).toBeGreaterThan(1);
  });

  it('never hides where a seeker spinning in place at base can spot it (no free "pung")', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const s = decidingPoint('seeker');
      let t = 0;
      const spin = (st: TaguanState): InputCommand => ({ ...IDLE_INPUT, aim: add(st.seeker.pos, fromAngle((t += DT) * 4 * Math.PI)) });
      run(s, new HiderBrain(nav, spots, lcg(seed)), spin, 80, () => s.phase === 'over' || s.rounds > 0);
      expect(s.outcome).toBe('survived');
    }
  });

  it('takes fewer risks and reacts faster at higher levels', () => {
    expect(hiderSkillFor(MAX_LEVEL).dashMargin).toBeLessThan(hiderSkillFor(0).dashMargin);
    expect(hiderSkillFor(MAX_LEVEL).reaction).toBeLessThan(hiderSkillFor(0).reaction);
  });
});
