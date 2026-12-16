import { describe, expect, it } from 'vitest';
import { BASES, FIRST_BASE, HOME, MOUND, SECOND_BASE, THIRD_BASE } from './diamond.js';
import { createBall, launchKick, launchPitch } from './ball.js';
import {
  chooseAiKick,
  chooseAiPitch,
  chooseFielderThrow,
  stepFielderAi,
  stepRunnerAi,
  type AiFielderView,
  type AiRunnerView,
} from './ai.js';

function makeFielders(): AiFielderView[] {
  return [
    { id: 'f-p', role: 'pitcher', pos: { ...MOUND }, hasBall: false, throwCooldown: 0 },
    { id: 'f-1', role: 'first', pos: { ...FIRST_BASE }, hasBall: false, throwCooldown: 0 },
    { id: 'f-2', role: 'shortstop', pos: { ...SECOND_BASE }, hasBall: false, throwCooldown: 0 },
    { id: 'f-3', role: 'third', pos: { ...THIRD_BASE }, hasBall: false, throwCooldown: 0 },
    { id: 'f-of', role: 'outfield', pos: { x: -13, z: -13 }, hasBall: false, throwCooldown: 0 },
  ];
}

describe('Sipa Ball AI', () => {
  it('generates varied legal pitch plans', () => {
    let seed = 42;
    const rng = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const speeds = new Set<number>();
    for (let i = 0; i < 20; i++) {
      const plan = chooseAiPitch(rng, i % 3, 1 + (i % 3));
      expect(plan.speed).toBeGreaterThanOrEqual(5.5);
      expect(plan.speed).toBeLessThanOrEqual(11);
      expect(Math.abs(plan.targetOffset)).toBeLessThanOrEqual(0.5);
      expect(plan.delay).toBeGreaterThan(0.5);
      speeds.add(Math.round(plan.speed));
    }
    expect(speeds.size).toBeGreaterThanOrEqual(3);
  });

  it('swings only when pitched ball is in kick window', () => {
    const ball = createBall();
    launchPitch(ball, MOUND, HOME, 7.5, 0);
    // Still near mound -> should never swing
    expect(chooseAiKick(ball, () => 0.01, 2).swing).toBe(false);

    // Move ball into sweet spot at home plate
    ball.pos = { x: -0.1, z: -0.1 };
    const decision = chooseAiKick(ball, () => 0.1, 1);
    expect(decision.swing).toBe(true);
  });

  it('chooses force-out when a forced runner has a covered target base', () => {
    const fielders = makeFielders();
    fielders[0].hasBall = true; // pitcher has ball
    const runners: AiRunnerView[] = [
      {
        id: 'r-1',
        pos: { x: 0, z: -4 },
        vel: { x: 0, z: -5 },
        currentBase: 0,
        targetBase: 1,
        onBase: false,
        forced: true,
        isBatter: true,
        active: true,
      },
    ];

    const throwChoice = chooseFielderThrow(fielders[0], runners, fielders);
    expect(throwChoice.kind).toBe('force');
    expect(throwChoice.target).toEqual(BASES[1]);
  });

  it('chooses peg (tama) when an unforced runner is off-base within range', () => {
    const fielders = makeFielders();
    fielders[0].hasBall = true; // pitcher at (-5, -5)
    const runners: AiRunnerView[] = [
      {
        id: 'r-2',
        pos: { x: -5, z: -10 }, // halfway between 1st and 2nd, 5m from pitcher
        vel: { x: -4.5, z: 0 },
        currentBase: 1,
        targetBase: 2,
        onBase: false,
        forced: false,
        isBatter: false,
        active: true,
      },
    ];

    const throwChoice = chooseFielderThrow(fielders[0], runners, fielders);
    expect(throwChoice.kind).toBe('peg');
    expect(throwChoice.target).not.toBeNull();
    // Should lead the runner in -x direction
    expect(throwChoice.target!.x).toBeLessThan(runners[0].pos.x);
  });

  it('returns ball to pitcher mound once all runners are safely on base', () => {
    const fielders = makeFielders();
    fielders[1].hasBall = true; // 1st baseman has ball
    const runners: AiRunnerView[] = [
      {
        id: 'r-1',
        pos: { ...FIRST_BASE },
        vel: { x: 0, z: 0 },
        currentBase: 1,
        targetBase: 2,
        onBase: true,
        forced: false,
        isBatter: false,
        active: true,
      },
    ];

    const throwChoice = chooseFielderThrow(fielders[1], runners, fielders);
    expect(throwChoice.kind).toBe('mound');
    expect(throwChoice.target).toEqual(MOUND);
  });

  it('sends only the nearest fielder to chase a live fly ball while others cover bases', () => {
    const fielders = makeFielders();
    const ball = createBall(HOME);
    launchKick(ball, HOME, { x: -0.707, z: -0.707 }, 19, 10);
    // Landing spot is deep center near outfielder
    const ofAction = stepFielderAi(fielders[4], fielders, ball, []);
    const firstAction = stepFielderAi(fielders[1], fielders, ball, []);
    expect(ofAction.sprint).toBe(true);
    expect(firstAction.sprint).toBe(false);
  });

  it('auto-holds existing base runners on an airborne fly ball until bounce', () => {
    const fielders = makeFielders();
    const ball = createBall(HOME);
    launchKick(ball, HOME, { x: -0.707, z: -0.707 }, 15, 10);

    const existingRunner: AiRunnerView = {
      id: 'r-1',
      pos: { ...FIRST_BASE },
      vel: { x: 0, z: 0 },
      currentBase: 1,
      targetBase: 2,
      onBase: true,
      forced: false,
      isBatter: false,
      active: true,
    };

    const action = stepRunnerAi(existingRunner, [existingRunner], ball, fielders, false);
    expect(action.wantsHold).toBe(true);
    expect(action.move).toEqual({ x: 0, z: 0 });
  });
});
