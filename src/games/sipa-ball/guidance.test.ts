import { describe, expect, it } from 'vitest';
import { IDLE_INPUT } from '../../core/types.js';
import { launchPitch } from './ball.js';
import { FIRST_BASE, HOME, MOUND, SECOND_BASE } from './diamond.js';
import { createDerbyState, stepDerby } from './derby.js';
import { derbyToastFor, matchToastFor } from './feedback.js';
import { controlledRunner, derbyGoal, lockedTarget, matchGoal } from './guidance.js';
import { createSipaBallState, stepSipaBall } from './sim.js';

const dt = 1 / 60;
const kick = { ...IDLE_INPUT, dodge: true };

describe('Plate feedback', () => {
  it.each([
    [-5, 'Too early'], [-1.4, 'Too early'], [1.2, 'Too late'],
  ] as const)('explains a missed swing at (%s, same) in both modes', (coord, hint) => {
    const match = createSipaBallState();
    const derby = createDerbyState();
    for (const s of [match, derby]) {
      s.phase = 'pitch';
      launchPitch(s.ball, MOUND, HOME, 7);
      s.ball.pos = { x: coord, z: coord };
      s.strikes = 2;
    }
    expect(matchToastFor(stepSipaBall(match, kick, dt)[0])).toBe(`${hint} · Strike 3 — Strikeout!`);
    expect(derbyToastFor(stepDerby(derby, kick, dt)[0])).toBe(`${hint} · Strike 3 — Strikeout!`);
    expect(match.outs).toBe(1);
    expect(derby.outsLeft).toBe(9);
  });

  it.each([[-0.8, 'good'], [-0.2, 'sweet']] as const)('keeps contact at %s in the %s window', (coord, tier) => {
    const s = createSipaBallState();
    s.phase = 'pitch';
    launchPitch(s.ball, MOUND, HOME, 7);
    s.ball.pos = { x: coord, z: coord };
    expect(stepSipaBall(s, kick, dt)[0]).toMatchObject({ kind: 'kick', tier });
    expect(matchGoal(s)).toContain('Run to 1st');
  });

  it('distinguishes a taken pitch from a mistimed swing', () => {
    const s = createDerbyState();
    s.phase = 'pitch';
    launchPitch(s.ball, MOUND, HOME, 7);
    s.ball.pos = { x: 1.6, z: 1.6 };
    expect(derbyToastFor(stepDerby(s, IDLE_INPUT, dt)[0])).toMatch(/called strike 1/i);
  });
});

describe('5v5 guidance', () => {
  it('moves the target on arrival and clears it at side change', () => {
    const s = createSipaBallState();
    s.phase = 'pitch';
    launchPitch(s.ball, MOUND, HOME, 7);
    s.ball.pos = { ...HOME };
    stepSipaBall(s, kick, dt);
    const batter = s.runners[0];
    batter.pos = { ...FIRST_BASE };
    stepSipaBall(s, IDLE_INPUT, dt);
    expect(matchGoal(s)).toContain('Safe at 1st · Next 2nd');
    expect(controlledRunner(s)?.targetBase).toBe(2);
    s.phase = 'sideChange';
    expect(controlledRunner(s)).toBeNull();
    expect(matchGoal(s)).toContain('Palit-Taya');
  });

  it('tracks pitch power until release, then shows only a current lock', () => {
    const s = createSipaBallState();
    s.phase = 'sideChange';
    s.phaseTimer = 0;
    stepSipaBall(s, IDLE_INPUT, dt);
    for (let i = 0; i < 60; i++) stepSipaBall(s, kick, dt);
    expect(matchGoal(s)).toContain('100%');
    stepSipaBall(s, IDLE_INPUT, dt);
    expect(matchGoal(s)).not.toContain('%');
    s.phase = 'live';
    const pitcher = s.fielders[0];
    pitcher.hasBall = true;
    s.controlledId = pitcher.id;
    s.throwTarget = { kind: 'base', base: 2, pos: SECOND_BASE };
    expect(matchGoal(s)).toContain('2nd');
    s.throwTarget = { kind: 'runner', actorId: s.batterId, pos: HOME };
    expect(matchGoal(s)).toContain('Tama');
    pitcher.hasBall = false;
    expect(lockedTarget(s)).toBeNull();
    expect(matchGoal(s)).not.toContain('Tama');
  });
});

describe('Derby guidance', () => {
  it('previews the fifth pitch and clears the bonus for the sixth', () => {
    const s = createDerbyState();
    s.streak = 2;
    for (let n = 4; n <= 6; n++) {
      s.phase = 'result';
      s.pitchCount = n - 1;
      s.phaseTimer = 0;
      stepDerby(s, IDLE_INPUT, dt);
      expect(derbyGoal(s)).toContain(`Pitch ${n}`);
      expect(derbyGoal(s).includes('Ginto')).toBe(n === 5);
      expect(derbyGoal(s)).toContain(n === 5 ? 'Next HR ×4' : 'Next HR ×2');
    }
  });

  it('updates milestones during golden flights and separates the total from the bonuses', () => {
    const s = createDerbyState();
    s.phase = 'flight';
    s.isGoldenPitch = true;
    for (const [distance, next] of [[21, 'Fence 22'], [22, 'Kanto 26'], [26, 'Bubong 30'], [30, 'Bubong range']] as const) {
      s.ball.pos = { x: -distance, z: 0 };
      expect(derbyGoal(s)).toContain(`${distance} m · ${next}`);
    }
    expect(derbyToastFor({
      kind: 'homeRun', tier: 'kanto', label: 'Kanto Shot!', basePoints: 20, distance: 29.9,
      isGolden: true, streak: 3, multiplier: 2, points: 80,
    })).toBe('Kanto Shot! 29.9 m · 20 ×2 streak ×2 Ginto = +80');
    s.phase = 'result';
    expect(derbyGoal(s)).not.toContain('Ginto');
  });
});
