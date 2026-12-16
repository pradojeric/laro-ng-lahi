import { expect, it } from 'vitest';
import { distance } from '../../core/vec2';
import { CircleTaps } from './footwork';
import { createStreetBoxingState, fighterDistance, IDLE_BOXER_INPUT as idle, MIN_SPACING, MOVE_SPEED, RING_HALF, stepStreetBoxing } from './sim';

const dt = 1 / 60;

it('circles a stationary opponent through a full turn without drifting or scoring pressure', () => {
  const s = createStreetBoxingState('bout');
  s.opponent.pos = { x: 0, z: 0 };
  s.player.pos = { x: 0, z: 2 };
  let crossed = false;
  for (let i = 0; i < Math.round(4 * Math.PI / (MOVE_SPEED * 0.75 * dt)); i++) {
    stepStreetBoxing(s, { ...idle, circle: -1 }, idle, dt);
    crossed ||= s.player.pos.z < -1.98;
    expect(fighterDistance(s)).toBeCloseTo(2, 6);
  }
  expect(crossed).toBe(true);
  expect(s.player.pos.z).toBeCloseTo(2, 2);
  expect(s.roundStats.player.control).toBe(0);
});

it('limits diagonal speed and separates both fighters against straight ropes', () => {
  const s = createStreetBoxingState('bout');
  const start = { ...s.player.pos };
  stepStreetBoxing(s, { ...idle, forward: 1, circle: 1 }, idle, dt);
  expect(distance(start, s.player.pos)).toBeLessThanOrEqual(MOVE_SPEED * dt + 1e-6);
  s.player.pos = { x: RING_HALF, z: 0.1 };
  s.opponent.pos = { x: RING_HALF, z: -0.1 };
  for (let i = 0; i < 200; i++) {
    stepStreetBoxing(s, { ...idle, forward: 1, circle: 1 }, { ...idle, forward: 1, circle: -1 }, dt);
    expect(fighterDistance(s)).toBeGreaterThanOrEqual(MIN_SPACING - 1e-6);
    for (const f of [s.player, s.opponent]) expect(Math.max(Math.abs(f.pos.x), Math.abs(f.pos.z))).toBeLessThanOrEqual(RING_HALF + 1e-6);
  }
});

it('requires two distinct same-direction taps within 250 ms and consumes each pair', () => {
  const taps = new CircleTaps();
  expect(taps.press(-1, 0)).toBe(0);
  expect(taps.press(-1, 251)).toBe(0);
  expect(taps.press(1, 300)).toBe(0);
  expect(taps.press(1, 550)).toBe(1);
  expect(taps.press(1, 600)).toBe(0);
  taps.reset();
  expect(taps.press(1, 620)).toBe(0);
});

it('allows real square corners and stops both axes at the ropes', () => {
  const s = createStreetBoxingState('bout');
  s.player.pos = { x: 5, z: 5 };
  stepStreetBoxing(s, idle, idle, dt);
  expect(s.player.pos).toEqual({ x: RING_HALF, z: RING_HALF });
  expect(s.player.onRopes).toBe(true);
  stepStreetBoxing(s, { ...idle, forward: 1 }, idle, dt);
  expect(s.player.pos.x).toBeLessThan(RING_HALF);
  expect(s.player.pos.z).toBeLessThan(RING_HALF);
});

it('resolves reach and knockback across the ring after a quarter turn', () => {
  const s = createStreetBoxingState('bout');
  s.player.pos = { x: 0.9, z: 1 };
  s.opponent.pos = { x: -0.9, z: 1 };
  stepStreetBoxing(s, { ...idle, lead: true }, idle, dt);
  for (let i = 0; i < 12; i++) stepStreetBoxing(s, idle, idle, dt);
  expect(s.opponent.hp).toBeLessThan(s.opponent.maxHp);
  expect(s.opponent.pos.x).toBeLessThan(-0.9);
  expect(s.opponent.pos.z).toBeCloseTo(1);
  s.opponent.pos.x = -4;
  for (let i = 0; i < 40; i++) stepStreetBoxing(s, idle, idle, dt);
  const hp = s.opponent.hp;
  stepStreetBoxing(s, { ...idle, rear: true }, idle, dt);
  for (let i = 0; i < 24; i++) stepStreetBoxing(s, idle, idle, dt);
  expect(s.opponent.hp).toBe(hp);
});

it('resumes circling after a slip and rejects a second slip during cooldown', () => {
  const s = createStreetBoxingState('bout');
  const direction = { ...idle, circle: 1, slip: 1 as const };
  stepStreetBoxing(s, direction, idle, dt);
  while (s.player.slipTimer > 0) stepStreetBoxing(s, { ...idle, circle: 1 }, idle, dt);
  const x = s.player.pos.x;
  expect(s.player.slipCooldown).toBeGreaterThan(0);
  const events = stepStreetBoxing(s, direction, idle, dt);
  expect(events.some(e => e.kind === 'slip')).toBe(false);
  expect(s.player.pos.x).toBeGreaterThan(x);
});
