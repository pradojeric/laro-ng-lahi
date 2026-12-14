import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import { add, distance, scale } from '../../core/vec2';
import { distanceToSegment } from '../../entities/collision';
import { exposure, guardPoint, isSafeToRetrieve, TayaBrain, ThrowerBrain, throwerSkillFor } from './ai';
import {
  CAN_HOME, createTumbangState, FIELD, MAX_LEVEL, PLAYER_ID, stepTumbang, TAYA_ID, tuningFor, type TumbangEvent,
  type TumbangState,
} from './sim';

const DT = 1 / 60;

function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => (x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/** Moves only the taya, as the sim would. */
function moveTaya(s: TumbangState, cmd: InputCommand): void {
  s.taya.pos = add(s.taya.pos, scale(cmd.move, tuningFor(s.level).tayaSpeed * DT));
}

function grounded(s: TumbangState, i: number, x: number, z: number): void {
  const t = s.throwers[i];
  t.slipper = { state: 'ground', pos: { x, z }, from: { x, z }, target: { x, z } };
}

describe('TayaBrain', () => {
  it('guards between the can and the nearest slipper on the ground', () => {
    const s = createTumbangState(['ai-1']);
    grounded(s, 1, 4, -4);
    grounded(s, 0, -6, -7);
    const brain = new TayaBrain(() => 0.99); // no fake chases in the first seconds
    for (let i = 0; i < 90; i++) moveTaya(s, brain.think(s, DT));
    const slipper = s.throwers[1].slipper.pos;
    expect(distanceToSegment(s.taya.pos, CAN_HOME, slipper)).toBeLessThan(0.3);
    expect(distance(s.taya.pos, guardPoint(s, tuningFor(0).guardReach))).toBeLessThan(0.3);
  });

  it('chases the most exposed thrower, not just the nearest', () => {
    const s = createTumbangState(['ai-1']);
    s.taya.pos = { x: 0, z: 3 };
    s.throwers[0].pos = { x: 1.5, z: FIELD.throwLineZ - 0.3 }; // nearer, but one step from safety
    s.throwers[1].pos = { x: -3, z: 1 }; // further, but deep in the field
    expect(exposure(s, s.throwers[1], 4.1)).toBeGreaterThan(exposure(s, s.throwers[0], 4.1));
    const cmd = new TayaBrain(lcg(1)).think(s, DT);
    expect(cmd.move.x).toBeLessThan(0);
  });

  it('fakes a chase toward the line now and then, then goes back to guarding', () => {
    const s = createTumbangState(['ai-1']);
    s.level = 5;
    const brain = new TayaBrain(lcg(2));
    let faked = false;
    let returned = false;
    for (let i = 0; i < 60 * 12; i++) {
      moveTaya(s, brain.think(s, DT));
      if (brain.faking) faked = true;
      if (faked && !brain.faking && distance(s.taya.pos, guardPoint(s, tuningFor(5).guardReach)) < 0.3) returned = true;
    }
    expect(faked).toBe(true);
    expect(returned).toBe(true);
  });
});

describe('ThrowerBrain retrieving', () => {
  it('waits while the taya guards its slipper', () => {
    const s = createTumbangState(['ai-1']);
    const me = s.throwers[1];
    grounded(s, 1, 2, -1.5);
    s.taya.pos = { x: 1.5, z: -0.5 };
    expect(isSafeToRetrieve(s, me)).toBe(false);
    expect(new ThrowerBrain('ai-1', lcg(1)).think(s, DT).move).toEqual({ x: 0, z: 0 });
  });

  it('runs for its slipper while the knocked can is far from home', () => {
    const s = createTumbangState(['ai-1']);
    const me = s.throwers[1];
    grounded(s, 1, -3, 1);
    s.can.upright = false;
    s.can.pos = { x: 6, z: -6 };
    s.taya.pos = { x: 0, z: 1 };
    expect(isSafeToRetrieve(s, me)).toBe(true);
    const cmd = new ThrowerBrain('ai-1', lcg(1)).think(s, DT);
    expect(cmd.move.z).toBeLessThan(0);
    expect(cmd.sprint).toBe(false); // still behind the line
  });

  it('runs while the taya is busy chasing someone else', () => {
    const s = createTumbangState(['ai-1']);
    grounded(s, 1, -5, 0);
    s.taya.pos = { x: 4, z: 2 };
    s.throwers[0].pos = { x: 4.5, z: 3 }; // the player, past the line and close to the taya
    expect(isSafeToRetrieve(s, s.throwers[1])).toBe(true);
  });
});

describe('a round of computer throwers and taya', () => {
  it('keeps going: slippers get picked up and brought back, without throwers running into tags', () => {
    let safes = 0;
    let tags = 0;
    for (const seed of [1, 2, 3]) {
      const ids = ['ai-1', 'ai-2'];
      const s = createTumbangState(ids);
      const rng = lcg(seed);
      const throwers = ids.map((id) => new ThrowerBrain(id, rng));
      const taya = new TayaBrain(rng);
      while (!s.over) {
        const inputs: Record<string, InputCommand> = { [PLAYER_ID]: IDLE_INPUT, [TAYA_ID]: taya.think(s, DT) };
        for (const b of throwers) inputs[b.id] = b.think(s, DT);
        const events: TumbangEvent[] = stepTumbang(s, inputs, DT);
        safes += events.filter((e) => e.kind === 'safe').length;
        tags += events.filter((e) => e.kind === 'tagged').length;
      }
    }
    expect(safes).toBeGreaterThan(3);
    expect(tags).toBe(0);
  });
});

describe('playing taya against computer throwers', () => {
  it('eventually risks a run for a slipper the taya camps next to', () => {
    const s = createTumbangState(['ai-1'], 'taya');
    const me = s.throwers[0];
    grounded(s, 0, 2, -1.5);
    s.taya.pos = { x: 1.5, z: -0.5 };
    const brain = new ThrowerBrain('ai-1', lcg(1));
    expect(brain.think(s, DT).move).toEqual({ x: 0, z: 0 });
    let ran = false;
    for (let i = 0; i < 30 / DT && !ran; i++) ran = brain.think(s, DT).move.z < 0;
    expect(ran).toBe(true);
    expect(me.out).toBe(false);
  });

  it('aims tighter and throws sooner at higher levels', () => {
    expect(throwerSkillFor(MAX_LEVEL).aimNoise).toBeLessThan(throwerSkillFor(0).aimNoise);
    expect(throwerSkillFor(MAX_LEVEL).waitMin).toBeLessThan(throwerSkillFor(0).waitMin);
  });

  it('gives a chasing taya tags and a taya that never chases none', () => {
    const play = (seed: number, chase: boolean): number => {
      const ids = ['ai-1', 'ai-2', 'ai-3'];
      const s = createTumbangState(ids, 'taya');
      const rng = lcg(seed);
      const throwers = ids.map((id) => new ThrowerBrain(id, rng));
      const taya = new TayaBrain(rng);
      while (!s.over) {
        const inputs: Record<string, InputCommand> = { [TAYA_ID]: chase ? taya.think(s, DT) : IDLE_INPUT };
        for (const b of throwers) inputs[b.id] = b.think(s, DT);
        stepTumbang(s, inputs, DT);
      }
      return s.tags;
    };
    expect(play(1, true) + play(2, true)).toBeGreaterThan(2);
    expect(play(1, false)).toBe(0);
  });
});
