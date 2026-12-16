import { describe, expect, it } from 'vitest';
import { distance } from '../../core/vec2.js';
import {
  BASES,
  CENTER_FIELD_DIR,
  DIAMOND,
  FIRST_BASE,
  HOME,
  MOUND,
  SECOND_BASE,
  THIRD_BASE,
  aimAngleToDir,
  clampToBasepathCorridor,
  isFairPoint,
  isInSafeZone,
  isOverFence,
  isPastInfieldBases,
  sprayAngleOf,
} from './diamond.js';
import {
  BALL,
  createBall,
  isLivePegThrow,
  isPitchPastPlate,
  kickTimingTier,
  launchKick,
  launchPitch,
  launchThrow,
  predictLanding,
  stepBall,
} from './ball.js';

describe('diamond geometry', () => {
  it('places bases at 10m diamond spacing with mound at center', () => {
    expect(distance(HOME, FIRST_BASE)).toBeCloseTo(DIAMOND.baseSpacing, 5);
    expect(distance(FIRST_BASE, SECOND_BASE)).toBeCloseTo(DIAMOND.baseSpacing, 5);
    expect(distance(SECOND_BASE, THIRD_BASE)).toBeCloseTo(DIAMOND.baseSpacing, 5);
    expect(distance(THIRD_BASE, HOME)).toBeCloseTo(DIAMOND.baseSpacing, 5);
    expect(MOUND).toEqual({ x: -5, z: -5 });
    expect(BASES).toHaveLength(4);
  });

  it('classifies fair/foul, past-infield, and over-fence points accurately', () => {
    expect(isFairPoint({ x: -5, z: -5 })).toBe(true);
    expect(isFairPoint({ x: 0, z: -8 })).toBe(true);
    expect(isFairPoint({ x: -8, z: 0 })).toBe(true);
    expect(isFairPoint({ x: 1.5, z: -5 })).toBe(false);
    expect(isFairPoint({ x: -5, z: 1.5 })).toBe(false);

    expect(isPastInfieldBases({ x: -5, z: -5 })).toBe(false);
    expect(isPastInfieldBases({ x: -11, z: -4 })).toBe(true);
    expect(isPastInfieldBases({ x: -4, z: -11 })).toBe(true);

    expect(isOverFence({ x: -16, z: -16 })).toBe(true); // ~22.6m fair
    expect(isOverFence({ x: -14, z: -14 })).toBe(false); // ~19.8m fair
    expect(isOverFence({ x: 16, z: -20 })).toBe(false); // foul
  });

  it('clamps runners within the 2.5m basepath corridor and detects safe zones', () => {
    expect(isInSafeZone({ x: 0.3, z: -9.8 }, 1)).toBe(true);
    expect(isInSafeZone({ x: 2, z: -10 }, 1)).toBe(false);

    const deepOutfield = { x: -15, z: -15 };
    const clamped = clampToBasepathCorridor(deepOutfield);
    // Nearest basepath point to (-15, -15) is 2nd base (-10, -10)
    expect(distance(clamped, SECOND_BASE)).toBeCloseTo(DIAMOND.basepathCorridor, 4);
  });

  it('maps spray angles symmetrically around center field', () => {
    const center = aimAngleToDir(0);
    expect(center.x).toBeCloseTo(CENTER_FIELD_DIR.x, 5);
    expect(center.z).toBeCloseTo(CENTER_FIELD_DIR.z, 5);
    expect(sprayAngleOf(center)).toBeCloseTo(0, 5);

    const firstLine = aimAngleToDir(Math.PI / 4);
    expect(firstLine.x).toBeCloseTo(0, 5);
    expect(firstLine.z).toBeCloseTo(-1, 5);
    expect(sprayAngleOf(firstLine)).toBeCloseTo(Math.PI / 4, 5);

    const thirdLine = aimAngleToDir(-Math.PI / 4);
    expect(thirdLine.x).toBeCloseTo(-1, 5);
    expect(thirdLine.z).toBeCloseTo(0, 5);
    expect(sprayAngleOf(thirdLine)).toBeCloseTo(-Math.PI / 4, 5);
  });
});

describe('rubber ball physics', () => {
  it('rolls a pitched ball from mound across home plate and triggers timing windows', () => {
    const ball = createBall();
    launchPitch(ball, MOUND, HOME, 7.5, 0);

    let sawEarly = false;
    let sawGood = false;
    let sawSweet = false;
    let passed = false;

    for (let i = 0; i < 160; i++) {
      const tier = kickTimingTier(ball);
      if (tier === 'early') sawEarly = true;
      if (tier === 'good') sawGood = true;
      if (tier === 'sweet') sawSweet = true;
      if (isPitchPastPlate(ball)) {
        passed = true;
        break;
      }
      stepBall(ball, 1 / 60);
    }

    expect(sawEarly).toBe(true);
    expect(sawGood).toBe(true);
    expect(sawSweet).toBe(true);
    expect(passed).toBe(true);
  });

  it('curves a pitched ball laterally when curveAccel is non-zero', () => {
    const straight = createBall();
    const curved = createBall();
    launchPitch(straight, MOUND, HOME, 7.0, 0);
    launchPitch(curved, MOUND, HOME, 7.0, 2.5);

    for (let i = 0; i < 60; i++) {
      stepBall(straight, 1 / 60);
      stepBall(curved, 1 / 60);
    }

    expect(distance(straight.pos, curved.pos)).toBeGreaterThan(0.5);
  });

  it('accurately predicts fly-ball landing spot and bounces with restitution', () => {
    const ball = createBall(HOME);
    launchKick(ball, HOME, CENTER_FIELD_DIR, 14, 10);
    const pred = predictLanding(ball.pos, ball.y, ball.vel, ball.vy);

    let landedAt = { x: 0, z: 0 };
    let bounceCount = 0;
    for (let i = 0; i < 300; i++) {
      const res = stepBall(ball, 1 / 60);
      if (res.bounced) {
        bounceCount += 1;
        if (bounceCount === 1) landedAt = { ...ball.pos };
      }
    }

    expect(bounceCount).toBeGreaterThanOrEqual(2);
    expect(distance(landedAt, pred.pos)).toBeLessThan(0.5);
    expect(ball.y).toBeCloseTo(BALL.radius, 3);
  });

  it('detects home runs crossing the 22m fence in the air', () => {
    const ball = createBall(HOME);
    launchKick(ball, HOME, CENTER_FIELD_DIR, 22, 13);

    let crossed = false;
    for (let i = 0; i < 200; i++) {
      const res = stepBall(ball, 1 / 60);
      if (res.crossedFenceAir) crossed = true;
    }

    expect(crossed).toBe(true);
    expect(ball.clearedFence).toBe(true);
    expect(ball.maxDistance).toBeGreaterThan(DIAMOND.fenceRadius);
  });

  it('tracks live peg throws before first bounce and disables peg after bounce', () => {
    const ball = createBall(MOUND);
    launchThrow(ball, MOUND, FIRST_BASE, 16);
    expect(isLivePegThrow(ball)).toBe(true);

    let bounced = false;
    for (let i = 0; i < 200; i++) {
      const res = stepBall(ball, 1 / 60);
      if (res.bounced) {
        bounced = true;
        break;
      }
    }

    expect(bounced).toBe(true);
    expect(isLivePegThrow(ball)).toBe(false);
  });
});
