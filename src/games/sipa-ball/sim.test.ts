import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types.js';
import { BASES, CENTER_FIELD_DIR, FIRST_BASE, HOME, MOUND, SECOND_BASE } from './diamond.js';
import { BALL, launchKick, launchThrow } from './ball.js';
import {
  MATCH_STAR_THRESHOLDS,
  OUTS_PER_HALF,
  TOTAL_INNINGS,
  createSipaBallState,
  matchScore,
  matchStars,
  occupiedBases,
  stepSipaBall,
  type SipaBallEvent,
} from './sim.js';

function stepMany(
  state: ReturnType<typeof createSipaBallState>,
  ticks: number,
  cmd: InputCommand = IDLE_INPUT,
  dt = 1 / 60,
): SipaBallEvent[] {
  const all: SipaBallEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    all.push(...stepSipaBall(state, cmd, dt));
  }
  return all;
}

describe('Sipa Ball 5v5 Match simulation', () => {
  it('records 3 called strikes for a strikeout', () => {
    const s = createSipaBallState(101);
    const events: SipaBallEvent[] = [];

    for (let i = 0; i < 600 && s.outs === 0; i++) {
      events.push(...stepSipaBall(s, IDLE_INPUT, 1 / 60));
    }

    expect(s.outs).toBe(1);
    expect(events.some((e) => e.kind === 'out' && e.reason === 'strikeout')).toBe(true);
  });

  it('treats foul balls as strikes up to 2 and never strikes out on 2 strikes', () => {
    const s = createSipaBallState(202);
    s.phase = 'live';
    s.strikes = 2;
    // Launch a foul grounder past the 1st base line (+x > 0)
    launchKick(s.ball, HOME, { x: 0.7, z: -0.7 }, 10, 2);

    const events = stepMany(s, 35);
    expect(events.some((e) => e.kind === 'foul')).toBe(true);
    expect(s.strikes).toBe(2);
    expect(s.outs).toBe(0);
    expect(s.phase).toBe('dead');
  });

  it('retires batter on a fly catch while keeping existing runners safe', () => {
    const s = createSipaBallState(303);
    s.phase = 'live';
    // Put an existing runner safely on 1st base
    s.runners.push({
      id: 'player-runner-existing',
      team: 'player',
      pos: { ...FIRST_BASE },
      vel: { x: 0, z: 0 },
      facing: { x: -1, z: 0 },
      currentBase: 1,
      targetBase: 2,
      onBase: true,
      forced: false,
      isBatter: false,
      active: true,
      stamina: { value: 1, exhausted: false, restDelay: 0 },
      sprinting: false,
    });

    // Launch fly ball right above the shortstop
    const ss = s.fielders[2];
    launchKick(s.ball, ss.pos, CENTER_FIELD_DIR, 0.2, 1.0);
    s.ball.y = 1.2;

    const events = stepSipaBall(s, IDLE_INPUT, 1 / 60);
    expect(events.some((e) => e.kind === 'flyCatch')).toBe(true);
    expect(events.some((e) => e.kind === 'out' && e.reason === 'fly')).toBe(true);
    expect(s.outs).toBe(1);
    // Existing runner remains safely active on 1st base
    const existing = s.runners.find((r) => r.id === 'player-runner-existing');
    expect(existing?.active).toBe(true);
    expect(existing?.onBase).toBe(true);
  });

  it('records a force-out when a fielder holds the ball on the forced target base', () => {
    const s = createSipaBallState(404);
    s.phase = 'live';
    const batter = s.runners[0];
    batter.pos = { x: 0, z: -4 };
    batter.onBase = false;
    batter.currentBase = 0;
    batter.targetBase = 1;
    batter.forced = true;

    // 1st baseman holds the ball right on 1st base
    const firstBaseman = s.fielders[1];
    firstBaseman.pos = { ...FIRST_BASE };
    firstBaseman.hasBall = true;
    s.ball.mode = 'held';
    s.ball.holderId = firstBaseman.id;
    s.ball.pos = { ...FIRST_BASE };

    const events = stepSipaBall(s, IDLE_INPUT, 1 / 60);
    expect(events.some((e) => e.kind === 'out' && e.reason === 'force' && e.base === 1)).toBe(true);
    expect(batter.active).toBe(false);
    expect(s.outs).toBe(1);
  });

  it('pegs an off-base runner (tama) with a live throw, but spares safe runners on base', () => {
    const s = createSipaBallState(505);
    s.phase = 'live';
    const runner = s.runners[0];
    runner.pos = { x: -3, z: -10 }; // off-base between 1st and 2nd
    runner.currentBase = 1;
    runner.targetBase = 2;
    runner.onBase = false;
    runner.isBatter = false;

    // Throw directly at the off-base runner from close range
    launchThrow(s.ball, { x: -3, z: -9.5 }, runner.pos, 16);
    const events = stepSipaBall(s, IDLE_INPUT, 1 / 60);
    expect(events.some((e) => e.kind === 'pegOut')).toBe(true);
    expect(events.some((e) => e.kind === 'out' && e.reason === 'peg')).toBe(true);
    expect(runner.active).toBe(false);

    // Safe runner standing on 2nd base cannot be pegged
    const s2 = createSipaBallState(506);
    s2.phase = 'live';
    const safeRunner = s2.runners[0];
    safeRunner.pos = { ...SECOND_BASE };
    safeRunner.currentBase = 2;
    safeRunner.targetBase = 3;
    safeRunner.onBase = true;
    safeRunner.isBatter = false;
    launchThrow(s2.ball, { x: -10, z: -9.6 }, SECOND_BASE, 16);
    const ev2 = stepSipaBall(s2, IDLE_INPUT, 1 / 60);
    expect(ev2.some((e) => e.kind === 'pegOut')).toBe(false);
    expect(safeRunner.active).toBe(true);
  });

  it('auto-scores all active runners on a home run clearing the 22m fence', () => {
    const s = createSipaBallState(606);
    s.phase = 'live';
    s.runners.push({
      id: 'player-runner-on2',
      team: 'player',
      pos: { ...SECOND_BASE },
      vel: { x: 0, z: 0 },
      facing: { x: 0, z: 1 },
      currentBase: 2,
      targetBase: 3,
      onBase: true,
      forced: false,
      isBatter: false,
      active: true,
      stamina: { value: 1, exhausted: false, restDelay: 0 },
      sprinting: false,
    });
    expect(occupiedBases(s)).toEqual([false, true, false]);

    launchKick(s.ball, HOME, CENTER_FIELD_DIR, 23, 13.5);
    const events = stepMany(s, 140);
    const hr = events.find((e) => e.kind === 'homeRun');
    expect(hr).toBeDefined();
    expect(s.playerRuns).toBe(2);
  });

  it('switches sides after 3 outs and enters sudden-death extra innings if tied after 3', () => {
    const s = createSipaBallState(707);
    s.inning = TOTAL_INNINGS;
    s.half = 'bottom';
    s.playerRuns = 2;
    s.rivalRuns = 2;
    s.outs = OUTS_PER_HALF - 1;
    s.phase = 'live';

    // Record 3rd out via contact tag
    const runner = s.runners[0];
    runner.pos = { x: 0, z: -5 };
    runner.onBase = false;
    s.fielders[0].pos = { x: 0, z: -5 };
    s.fielders[0].hasBall = true;
    s.ball.mode = 'held';
    s.ball.holderId = s.fielders[0].id;

    stepSipaBall(s, IDLE_INPUT, 1 / 60);
    expect(s.phase).toBe('sideChange');
    expect(s.over).toBe(false);

    // Advance past sideChangeDelay -> should enter Inning 4 Top!
    const events = stepMany(s, 120);
    expect(events.some((e) => e.kind === 'sideChange' && e.inning === 4 && e.half === 'top')).toBe(
      true,
    );
    expect(s.inning).toBe(4);
    expect(s.half).toBe('top');
  });

  it('computes match score (runs + 3 win bonus) and star thresholds accurately', () => {
    const s = createSipaBallState(808);
    s.playerRuns = 3;
    s.rivalRuns = 1;
    s.won = true;
    // 3 runs + 3 win bonus = 6 -> 2 stars ([3, 6, 10])
    expect(matchScore(s)).toBe(6);
    expect(matchStars(s)).toBe(2);
    expect(MATCH_STAR_THRESHOLDS).toEqual([3, 6, 10]);

    s.playerRuns = 7;
    expect(matchScore(s)).toBe(10);
    expect(matchStars(s)).toBe(3);

    s.won = false;
    s.playerRuns = 2;
    expect(matchScore(s)).toBe(2);
    expect(matchStars(s)).toBe(0);
  });

  it('keeps pitcher at mound and allows human pitching charge-and-release in bottom half', () => {
    const s = createSipaBallState(909);
    s.half = 'bottom';
    s.phase = 'ready';
    s.fielders[0].pos = { ...MOUND };
    s.fielders[0].hasBall = true;

    const holdCmd: InputCommand = { ...IDLE_INPUT, dodge: true, aim: BASES[0] };
    stepMany(s, 25, holdCmd);
    expect(s.pitchCharging).toBe(true);
    expect(s.pitchCharge).toBeGreaterThan(0.3);

    // Release pitch
    const ev = stepSipaBall(s, IDLE_INPUT, 1 / 60);
    expect(ev.some((e) => e.kind === 'pitch')).toBe(true);
    expect(s.phase).toBe('pitch');
    expect(s.ball.mode).toBe('pitched');
  });

  it('progresses foul strikes 0 -> 1 -> 2 -> 2 across actual kicks without resetting on kick', () => {
    const s = createSipaBallState(1010);
    const expectedStrikes = [1, 2, 2];

    for (const expected of expectedStrikes) {
      // Put a pitched ball right in the sweet spot and kick it foul
      s.phase = 'pitch';
      s.ball.mode = 'pitched';
      s.ball.pos = { x: -0.1, z: -0.1 };
      s.ball.y = BALL.radius;
      s.kickBtnHeld = false;
      const kickEvents = stepSipaBall(s, { ...IDLE_INPUT, dodge: true, aim: { x: 4, z: -4 } }, 1 / 60);
      expect(kickEvents.some((e) => e.kind === 'kick')).toBe(true);
      // Force foul trajectory so test is deterministic regardless of spray RNG
      launchKick(s.ball, HOME, { x: 0.7, z: -0.7 }, 10, 2);
      const foulEvents = stepMany(s, 45);
      expect(foulEvents.some((e) => e.kind === 'foul')).toBe(true);
      expect(s.strikes).toBe(expected);
      expect(s.outs).toBe(0);
      // Let dead-ball timer reset fielders for next pitch
      stepMany(s, 75);
    }
  });

  it('keeps a pushed runner forced when trailing runner reaches an occupied base', () => {
    const s = createSipaBallState(1111);
    s.phase = 'live';
    const lead = {
      id: 'player-runner-lead',
      team: 'player' as const,
      pos: { ...FIRST_BASE },
      vel: { x: 0, z: 0 },
      facing: { x: -1, z: 0 },
      currentBase: 1 as const,
      targetBase: 2 as const,
      onBase: true,
      forced: false,
      isBatter: false,
      active: true,
      stamina: { value: 1, exhausted: false, restDelay: 0 },
      sprinting: false,
    };
    s.runners.push(lead);
    const batter = s.runners[0];
    batter.pos = { x: 0, z: -9.5 };
    batter.onBase = false;
    batter.currentBase = 0;
    batter.targetBase = 1;
    batter.forced = true;
    // Keep ball out in center so fielders don't immediately tag
    launchKick(s.ball, { x: -12, z: -12 }, CENTER_FIELD_DIR, 1, 0);
    s.ball.bounces = 1;

    stepSipaBall(s, { ...IDLE_INPUT, move: { x: 0, z: -1 } }, 1 / 60);
    expect(batter.currentBase).toBe(1);
    expect(lead.onBase).toBe(false);
    expect(lead.forced).toBe(true);
    expect(lead.targetBase).toBe(2);
  });

  it('emits homeRun before a single gameOver on a multi-run walk-off home run', () => {
    const s = createSipaBallState(1212);
    s.inning = TOTAL_INNINGS;
    s.half = 'bottom';
    s.playerRuns = 2;
    s.rivalRuns = 1;
    s.phase = 'live';
    s.runners.push({
      id: 'rival-runner-on2',
      team: 'rival',
      pos: { ...SECOND_BASE },
      vel: { x: 0, z: 0 },
      facing: { x: 0, z: 1 },
      currentBase: 2,
      targetBase: 3,
      onBase: true,
      forced: false,
      isBatter: false,
      active: true,
      stamina: { value: 1, exhausted: false, restDelay: 0 },
      sprinting: false,
    });

    launchKick(s.ball, HOME, CENTER_FIELD_DIR, 23, 13.5);
    const events = stepMany(s, 140);
    const hrIdx = events.findIndex((e) => e.kind === 'homeRun');
    const gameOverEvents = events.filter((e) => e.kind === 'gameOver');
    const goIdx = events.findIndex((e) => e.kind === 'gameOver');

    expect(hrIdx).toBeGreaterThanOrEqual(0);
    expect(gameOverEvents).toHaveLength(1);
    expect(hrIdx).toBeLessThan(goIdx);
    expect(s.over).toBe(true);
    expect(s.won).toBe(false);
    expect(s.rivalRuns).toBe(3);
  });

  it('snaps out-of-bounds fielding aim to a valid in-bounds throwTarget and throws there', () => {
    const s = createSipaBallState(1313);
    s.half = 'bottom';
    s.phase = 'live';
    const pitcher = s.fielders[0];
    pitcher.pos = { ...MOUND };
    pitcher.hasBall = true;
    pitcher.throwCooldown = 0;
    s.controlledId = pitcher.id;
    s.ball.mode = 'held';
    s.ball.holderId = pitcher.id;
    s.ball.pos = { ...MOUND };

    // Aim way outside the field near the 1st-base side
    const farAim = { x: 40, z: -50 };
    stepSipaBall(s, { ...IDLE_INPUT, aim: farAim }, 1 / 60);
    expect(s.throwTarget).not.toBeNull();
    expect(s.throwTarget!.kind).toBe('base');
    expect(s.throwTarget!.base).toBe(1);
    expect(s.throwTarget!.pos).toEqual(FIRST_BASE);

    // Press throw -> actual throw target matches the snapped in-bounds target
    const ev = stepSipaBall(s, { ...IDLE_INPUT, aim: farAim, throwHeld: true }, 1 / 60);
    const thrown = ev.find((e) => e.kind === 'throw');
    expect(thrown).toBeDefined();
    if (thrown && thrown.kind === 'throw') {
      expect(thrown.target).toEqual(FIRST_BASE);
    }
  });

  it('locks onto an off-base runner when aiming near them', () => {
    const s = createSipaBallState(1414);
    s.half = 'bottom';
    s.phase = 'live';
    const pitcher = s.fielders[0];
    pitcher.pos = { ...MOUND };
    pitcher.hasBall = true;
    s.controlledId = pitcher.id;
    s.ball.mode = 'held';
    s.ball.holderId = pitcher.id;
    s.ball.pos = { ...MOUND };

    const runner = s.runners[0];
    runner.pos = { x: -4.5, z: -10 };
    runner.vel = { x: -4, z: 0 };
    runner.currentBase = 1;
    runner.targetBase = 2;
    runner.onBase = false;
    runner.isBatter = false;

    stepSipaBall(s, { ...IDLE_INPUT, aim: { x: -5.2, z: -9.5 } }, 1 / 60);
    expect(s.throwTarget).not.toBeNull();
    expect(s.throwTarget!.kind).toBe('runner');
    expect(s.throwTarget!.actorId).toBe(runner.id);
  });

  it('keeps thrown balls clamped inside playable bounds and magnet-catches with nearby teammates', () => {
    const s = createSipaBallState(1515);
    s.half = 'bottom';
    s.phase = 'live';
    // Move fielders out of the way to test boundary clamp on a hard throw toward the outfield fence
    for (const f of s.fielders) f.pos = { x: 0, z: 0 };
    launchThrow(s.ball, { x: -14, z: -14 }, { x: -30, z: -30 }, 24, 3);
    stepMany(s, 60);
    expect(Math.hypot(s.ball.pos.x, s.ball.pos.z)).toBeLessThanOrEqual(22);

    // Magnet catch: teammate 1.3 m away from incoming thrown ball catches it cleanly
    const s2 = createSipaBallState(1516);
    s2.half = 'bottom';
    s2.phase = 'live';
    const firstBaseman = s2.fielders[1];
    firstBaseman.pos = { x: 0, z: -10 };
    s2.throwerId = s2.fielders[0].id;
    s2.throwIgnoreTimer = 0.2;
    launchThrow(s2.ball, { x: -1.3, z: -10 }, { x: 0, z: -10 }, 16);
    stepSipaBall(s2, IDLE_INPUT, 1 / 60);
    expect(s2.ball.mode).toBe('held');
    expect(s2.ball.holderId).toBe(firstBaseman.id);
  });
});
