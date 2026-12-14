import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import {
  createTumbangState, FIELD, inSweetSpot, MAX_LEVEL, PLAYER_ID, stepTumbang, TAYA_ID, TAYA_STAR_THRESHOLDS, TUNING,
  tumbangScore, tumbangStars, type TumbangEvent,
} from './sim';

const DT = 1 / 60;
const aimAt = (x: number, z: number, held: boolean): InputCommand => ({
  ...IDLE_INPUT,
  throwHeld: held,
  aim: { x, z },
});

function throwAtCan(holdTicks: number, s = createTumbangState([])): TumbangEvent[] {
  s.taya.pos = { x: 8, z: -8 };
  const events: TumbangEvent[] = [];
  for (let i = 0; i < holdTicks; i++) events.push(...stepTumbang(s, { [PLAYER_ID]: aimAt(0, 0, true) }, DT));
  for (let i = 0; i < 120; i++) events.push(...stepTumbang(s, { [PLAYER_ID]: aimAt(0, 0, false) }, DT));
  return events;
}

describe('stepTumbang', () => {
  it('knocks the can down with a throw strong enough to reach it', () => {
    const events = throwAtCan(30);
    expect(events.some((e) => e.kind === 'thrown')).toBe(true);
    expect(events.some((e) => e.kind === 'knocked')).toBe(true);
  });

  it('misses with a throw that falls short', () => {
    expect(throwAtCan(2).some((e) => e.kind === 'knocked')).toBe(false);
  });

  it('tags a player past the line while the can stands', () => {
    const s = createTumbangState([]);
    s.throwers[0].pos = { x: 0, z: FIELD.throwLineZ - 2 };
    s.taya.pos = { x: 0, z: FIELD.throwLineZ - 1.6 };
    stepTumbang(s, {}, DT);
    expect(s.over).toBe(true);
    expect(s.playerTagged).toBe(true);
  });

  it('cannot tag anyone while the can is down', () => {
    const s = createTumbangState([]);
    s.can.upright = false;
    s.can.pos = { x: -8, z: -8 };
    s.throwers[0].pos = { x: 0, z: FIELD.throwLineZ - 2 };
    s.taya.pos = { x: 0, z: FIELD.throwLineZ - 1.6 };
    stepTumbang(s, {}, DT);
    expect(s.over).toBe(false);
  });

  it('cannot tag a player behind the line', () => {
    const s = createTumbangState([]);
    s.throwers[0].pos = { x: 0, z: FIELD.throwLineZ + 0.1 };
    s.taya.pos = { x: 0, z: FIELD.throwLineZ - 0.3 };
    stepTumbang(s, {}, DT);
    expect(s.over).toBe(false);
  });

  it('counts a save when the player brings a slipper back behind the line', () => {
    const s = createTumbangState([]);
    const me = s.throwers[0];
    me.pos = { x: 0, z: FIELD.throwLineZ - 1 };
    me.slipper = { state: 'ground', pos: { ...me.pos }, from: { ...me.pos }, target: { ...me.pos } };
    s.taya.pos = { x: 8, z: -8 };
    for (let i = 0; i < 60; i++) stepTumbang(s, { [PLAYER_ID]: { ...IDLE_INPUT, move: { x: 0, z: 1 } } }, DT);
    expect(s.saves).toBe(1);
  });

  it('lets the taya restore the can by carrying it home', () => {
    const s = createTumbangState([]);
    s.can.upright = false;
    s.can.pos = { x: 0, z: -3 };
    s.taya.pos = { x: 0, z: -3 };
    const events: TumbangEvent[] = [];
    for (let i = 0; i < 120 && !s.can.upright; i++) {
      events.push(...stepTumbang(s, { taya: { ...IDLE_INPUT, move: { x: 0, z: 1 } } }, DT));
    }
    expect(s.can.upright).toBe(true);
    expect(events.some((e) => e.kind === 'canReset')).toBe(true);
  });

  it('raises the level when the player knocks the can', () => {
    const s = createTumbangState([]);
    throwAtCan(30, s);
    expect(s.knocks).toBe(1);
    expect(s.level).toBe(1);
  });

  it('makes the taya faster at higher levels', () => {
    const run = (level: number) => {
      const s = createTumbangState([]);
      s.level = level;
      stepTumbang(s, { taya: { ...IDLE_INPUT, move: { x: 1, z: 0 } } }, 1);
      return s.taya.pos.x;
    };
    expect(run(0)).toBeCloseTo(TUNING.tayaSpeed);
    expect(run(3)).toBeGreaterThan(run(0));
  });

  it('gives no stars for surviving without scoring', () => {
    const s = createTumbangState([]);
    s.timeLeft = DT / 2;
    stepTumbang(s, {}, DT);
    expect(s.over).toBe(true);
    expect(tumbangStars(s)).toBe(0);
    s.knocks = 2;
    expect(tumbangStars(s)).toBe(1);
  });

  it('runs faster while sprinting', () => {
    const run = (sprint: boolean) => {
      const s = createTumbangState([]);
      stepTumbang(s, { [PLAYER_ID]: { ...IDLE_INPUT, move: { x: 1, z: 0 }, sprint } }, 0.1);
      return s.throwers[0].pos.x;
    };
    expect(run(true)).toBeCloseTo(run(false) * TUNING.sprintMultiplier);
  });

  it('cannot be tagged mid-roll, and rolls only once per cooldown', () => {
    const s = createTumbangState([]);
    const me = s.throwers[0];
    me.pos = { x: 0, z: FIELD.throwLineZ - 2 };
    s.taya.pos = { x: 0, z: FIELD.throwLineZ - 2.6 };
    const roll = { ...IDLE_INPUT, move: { x: 1, z: 0 }, dodge: true };
    const events = stepTumbang(s, { [PLAYER_ID]: roll }, DT);
    expect(events.some((e) => e.kind === 'rolled')).toBe(true);
    s.taya.pos = { ...me.pos };
    stepTumbang(s, { [PLAYER_ID]: roll }, DT);
    expect(s.over).toBe(false);
    stepTumbang(s, { [PLAYER_ID]: IDLE_INPUT }, DT);
    expect(stepTumbang(s, { [PLAYER_ID]: roll }, DT).some((e) => e.kind === 'rolled')).toBe(false);
  });

  it('can be tagged once the roll ends', () => {
    const s = createTumbangState([]);
    const me = s.throwers[0];
    me.pos = { x: 0, z: FIELD.throwLineZ - 2 };
    s.taya.pos = { x: 8, z: -8 };
    stepTumbang(s, { [PLAYER_ID]: { ...IDLE_INPUT, move: { x: 1, z: 0 }, dodge: true } }, DT);
    stepTumbang(s, { [PLAYER_ID]: IDLE_INPUT }, TUNING.rollTime);
    s.taya.pos = { ...me.pos };
    stepTumbang(s, { [PLAYER_ID]: IDLE_INPUT }, DT);
    expect(s.playerTagged).toBe(true);
  });

  it('makes a sweet-spot throw only inside the band', () => {
    expect(inSweetSpot(TUNING.fullCharge * 0.5)).toBe(false);
    expect(inSweetSpot(TUNING.fullCharge * 0.7)).toBe(true);
    expect(inSweetSpot(TUNING.fullCharge)).toBe(false);
  });

  it('flies a sweet-spot throw faster and knocks a can a plain throw would miss', () => {
    const throwFrom = (holdTicks: number) => {
      const s = createTumbangState([]);
      s.taya.pos = { x: 8, z: -8 };
      // Aim so the slipper's path passes 0.7 m beside the can: outside the plain hit radius, inside the sweet one.
      const aim = { x: 0.7, z: 0 };
      const events: TumbangEvent[] = [];
      for (let i = 0; i < holdTicks; i++) events.push(...stepTumbang(s, { [PLAYER_ID]: aimAt(aim.x, aim.z, true) }, DT));
      events.push(...stepTumbang(s, { [PLAYER_ID]: aimAt(aim.x, aim.z, false) }, DT));
      const flown = s.throwers[0].slipper;
      const firstStep = Math.hypot(flown.pos.x - flown.from.x, flown.pos.z - flown.from.z);
      for (let i = 0; i < 120; i++) events.push(...stepTumbang(s, { [PLAYER_ID]: aimAt(aim.x, aim.z, false) }, DT));
      return { events, firstStep };
    };
    const plain = throwFrom(Math.round(0.9 * 60));
    const sweet = throwFrom(Math.round(0.7 * 60));
    expect(plain.events.some((e) => e.kind === 'sweetThrow')).toBe(false);
    expect(sweet.events.some((e) => e.kind === 'sweetThrow')).toBe(true);
    expect(sweet.firstStep).toBeGreaterThan(plain.firstStep);
    expect(plain.events.some((e) => e.kind === 'knocked')).toBe(false);
    expect(sweet.events.some((e) => e.kind === 'knocked')).toBe(true);
  });
});

describe('stepTumbang as taya', () => {
  it('has only computer throwers, and scores a tag that raises the level', () => {
    const s = createTumbangState(['ai-1', 'ai-2'], 'taya');
    expect(s.throwers.some((t) => t.id === PLAYER_ID)).toBe(false);
    const t = s.throwers[0];
    t.pos = { x: 2, z: 2 };
    s.taya.pos = { x: 2, z: 2.3 };
    const events = stepTumbang(s, {}, DT);
    expect(events).toContainEqual({ kind: 'tagged', id: t.id });
    expect(s.tags).toBe(1);
    expect(s.level).toBe(1);
    expect(s.over).toBe(false);
    expect(tumbangScore(s)).toBe(1);
  });

  it('brings a tagged thrower back behind the line, slipper in hand, after a short wait', () => {
    const s = createTumbangState(['ai-1'], 'taya');
    const t = s.throwers[0];
    t.pos = { x: 2, z: 2 };
    s.taya.pos = { x: 2, z: 2.3 };
    stepTumbang(s, {}, DT);
    expect(t.out).toBe(true);
    s.taya.pos = { x: -8, z: -8 };
    const events: TumbangEvent[] = [];
    for (let i = 0; i < TUNING.respawnTime / DT + 2; i++) events.push(...stepTumbang(s, {}, DT));
    expect(events).toContainEqual({ kind: 'rejoined', id: t.id });
    expect(t.out).toBe(false);
    expect(t.pos.z).toBeGreaterThan(FIELD.throwLineZ);
    expect(t.slipper.state).toBe('held');
  });

  it('keeps the taya at level-0 speed as the level rises', () => {
    const a = createTumbangState(['ai-1'], 'taya');
    const b = createTumbangState(['ai-1'], 'thrower');
    a.level = MAX_LEVEL;
    const go: InputCommand = { ...IDLE_INPUT, move: { x: 1, z: 0 } };
    stepTumbang(a, { [TAYA_ID]: go }, DT);
    stepTumbang(b, { [TAYA_ID]: go }, DT);
    expect(a.taya.pos.x).toBeCloseTo(b.taya.pos.x);
  });

  it('awards taya stars by tags', () => {
    const s = createTumbangState(['ai-1'], 'taya');
    expect(tumbangStars(s)).toBe(0);
    s.tags = TAYA_STAR_THRESHOLDS[0];
    expect(tumbangStars(s)).toBe(1);
  });
});

describe('player taya handling', () => {
  it('grabs the can from further off, and sets it up anywhere inside the circle', () => {
    const s = createTumbangState(['ai-1'], 'taya');
    s.can = { pos: { x: 3, z: -3 }, upright: false, vel: { x: 0, z: 0 } };
    s.taya.pos = { x: 3 + TUNING.playerGrabRadius - 0.1, z: -3 };
    stepTumbang(s, {}, DT);
    expect(s.taya.carrying).toBe(true);
    s.taya.pos = { x: FIELD.circleRadius - 0.1, z: 0 };
    expect(stepTumbang(s, {}, DT)).toContainEqual({ kind: 'canReset' });
    expect(s.can.upright).toBe(true);
  });
});
