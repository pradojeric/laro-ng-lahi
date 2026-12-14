import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import {
  COURT, createPatinteroState, GUARD_STAR_THRESHOLDS, HOME, MAX_LEVEL, patinteroScore, patinteroStars, RUNNER_ID,
  stepPatintero, tuningFor, TUNING,
} from './sim';

const DT = 1 / 60;
const moving = (x: number, z: number): InputCommand => ({ ...IDLE_INPUT, move: { x, z } });

describe('stepPatintero', () => {
  it('scores a point for a round trip to the far end and back', () => {
    const s = createPatinteroState();
    s.guards = [];
    while (s.phase === 'going') stepPatintero(s, { [RUNNER_ID]: moving(0, 1) }, DT);
    expect(s.runner.z).toBeGreaterThan(COURT.endZ);
    while (s.score === 0) stepPatintero(s, { [RUNNER_ID]: moving(0, -1) }, DT);
    expect(s.score).toBe(1);
    expect(s.level).toBe(1);
    expect(s.phase).toBe('going');
  });

  it('moves guards faster at higher levels', () => {
    const slow = createPatinteroState();
    const fast = createPatinteroState();
    fast.level = MAX_LEVEL;
    const cmd = { [slow.guards[0].id]: moving(1, 0) };
    stepPatintero(slow, cmd, DT);
    stepPatintero(fast, cmd, DT);
    expect(fast.guards[0].pos.x).toBeGreaterThan(slow.guards[0].pos.x);
    expect(tuningFor(MAX_LEVEL).reaction).toBeLessThan(tuningFor(0).reaction);
  });

  it('needs two round trips for the first star', () => {
    const s = createPatinteroState();
    s.score = 1;
    expect(patinteroStars(s)).toBe(0);
    s.score = 2;
    expect(patinteroStars(s)).toBe(1);
  });

  it('keeps line guards on their line', () => {
    const s = createPatinteroState();
    const g = s.guards[0];
    stepPatintero(s, { [g.id]: moving(1, 1) }, DT);
    expect(g.pos.z).toBe(g.lineZ);
    expect(g.pos.x).toBeGreaterThan(-1.5);
  });

  it('costs a life and sends the runner home when tagged', () => {
    const s = createPatinteroState();
    s.runner = { ...s.guards[0].pos };
    const events = stepPatintero(s, {}, DT);
    expect(events).toContain('tagged');
    expect(s.lives).toBe(TUNING.lives - 1);
    expect(s.runner).toEqual(HOME);
  });

  it('ends the round on the last life', () => {
    const s = createPatinteroState();
    s.lives = 1;
    s.runner = { ...s.guards[0].pos };
    expect(stepPatintero(s, {}, DT)).toContain('out');
    expect(s.over).toBe(true);
  });

  it('runs faster while sprinting, and spends stamina doing it', () => {
    const walk = createPatinteroState();
    const dash = createPatinteroState();
    walk.guards = [];
    dash.guards = [];
    stepPatintero(walk, { [RUNNER_ID]: moving(0, 1) }, 0.1);
    stepPatintero(dash, { [RUNNER_ID]: { ...moving(0, 1), sprint: true } }, 0.1);
    expect(dash.runner.z - HOME.z).toBeCloseTo((walk.runner.z - HOME.z) * TUNING.sprintMultiplier);
    expect(dash.stamina.value).toBeLessThan(1);
    expect(walk.stamina.value).toBe(1);
  });

  it('dodges sideways in a quick burst, once per press, with a cooldown', () => {
    const s = createPatinteroState();
    s.guards = [];
    const press = { ...moving(1, 0), dodge: true };
    expect(stepPatintero(s, { [RUNNER_ID]: press }, DT)).toContain('dodged');
    for (let i = 0; i < 10; i++) stepPatintero(s, { [RUNNER_ID]: { ...IDLE_INPUT, dodge: true } }, DT);
    const dodged = s.runner.x - HOME.x;
    expect(dodged).toBeGreaterThan(TUNING.runnerSpeed * 11 * DT * 1.5);
    expect(s.dodgeDir.z).toBe(0);
    // Released and pressed again during the cooldown: nothing happens.
    stepPatintero(s, { [RUNNER_ID]: IDLE_INPUT }, DT);
    expect(stepPatintero(s, { [RUNNER_ID]: press }, DT)).not.toContain('dodged');
    stepPatintero(s, { [RUNNER_ID]: IDLE_INPUT }, TUNING.dodgeCooldown);
    expect(stepPatintero(s, { [RUNNER_ID]: press }, DT)).toContain('dodged');
  });

  it('dodges away from the nearest guard when standing still', () => {
    const s = createPatinteroState();
    s.runner = { x: 0, z: COURT.guardLines[0] - 1 };
    s.guards = [{ id: 'g', kind: 'line', lineZ: COURT.guardLines[0], pos: { x: 1, z: COURT.guardLines[0] } }];
    stepPatintero(s, { [RUNNER_ID]: { ...IDLE_INPUT, dodge: true } }, DT);
    expect(s.dodgeDir.x).toBe(-1);
    expect(s.runner.x).toBeLessThan(0);
  });
});

describe('stepPatintero as guard', () => {
  it('scores a tag instead of costing a life, and keeps going', () => {
    const s = createPatinteroState('guard');
    s.lives = 1;
    s.runner = { ...s.guards[0].pos };
    const events = stepPatintero(s, {}, DT);
    expect(events).toContain('tagged');
    expect(events).not.toContain('out');
    expect(s.over).toBe(false);
    expect(s.tags).toBe(1);
    expect(s.level).toBe(1);
    expect(patinteroScore(s)).toBe(1);
  });

  it("doesn't raise the level when the runner scores, and keeps guards at level-0 speed", () => {
    const s = createPatinteroState('guard');
    s.guards = [];
    s.phase = 'returning';
    s.runner = { x: 0, z: COURT.startZ + 0.01 };
    expect(stepPatintero(s, { [RUNNER_ID]: moving(0, -1) }, DT)).toContain('scored');
    expect(s.level).toBe(0);

    const a = createPatinteroState('guard');
    const b = createPatinteroState('runner');
    a.level = MAX_LEVEL;
    b.level = 0;
    const cmd = { [a.guards[0].id]: moving(1, 0) };
    stepPatintero(a, cmd, DT);
    stepPatintero(b, cmd, DT);
    expect(a.guards[0].pos.x).toBeCloseTo(b.guards[0].pos.x);
  });

  it('awards guard stars by tags', () => {
    const s = createPatinteroState('guard');
    s.score = 10;
    expect(patinteroStars(s)).toBe(0);
    s.tags = GUARD_STAR_THRESHOLDS[0];
    expect(patinteroStars(s)).toBe(1);
    s.tags = GUARD_STAR_THRESHOLDS[2];
    expect(patinteroStars(s)).toBe(3);
  });
});
