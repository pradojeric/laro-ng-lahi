import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import { GuardBrain } from './ai';
import { GuardControl } from './guard-control';
import { RunnerBrain, runnerSkillFor } from './runner-ai';
import { COURT, createPatinteroState, MAX_LEVEL, RUNNER_ID, stepPatintero, type PatinteroState } from './sim';

const DT = 1 / 60;

function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => (x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/** Plays a guard-role round with computer guards; `idle` leaves the player's guard standing still. */
function playRound(seed: number, idle: boolean): PatinteroState {
  const s = createPatinteroState('guard');
  const guards = s.guards.map((g, i) => new GuardBrain(g.id, (i % 3) * 0.06));
  const runner = new RunnerBrain(lcg(seed));
  const control = new GuardControl();
  while (!s.over) {
    const mine = control.update(s);
    const inputs: Record<string, InputCommand> = { [RUNNER_ID]: runner.think(s, DT) };
    for (const b of guards) inputs[b.guardId] = idle && b.guardId === mine ? IDLE_INPUT : b.think(s, DT);
    stepPatintero(s, inputs, DT);
  }
  return s;
}

describe('RunnerBrain', () => {
  it('makes round trips past computer guards and keeps getting tagged sometimes', () => {
    const s = playRound(3, false);
    expect(s.score).toBeGreaterThan(2);
    expect(s.tags).toBeGreaterThan(2);
  });

  it('beats a guard that stands still more often than one that defends', () => {
    let defended = 0;
    let idle = 0;
    for (let seed = 1; seed <= 3; seed++) {
      defended += playRound(seed, false).tags;
      idle += playRound(seed, true).tags;
    }
    expect(defended).toBeGreaterThan(idle);
  });

  it('runs straight for the far end with no guards in the way', () => {
    const s = createPatinteroState('guard');
    s.guards = [];
    const brain = new RunnerBrain(lcg(1));
    for (let i = 0; i < 6 / DT && s.phase === 'going'; i++) stepPatintero(s, { [RUNNER_ID]: brain.think(s, DT) }, DT);
    expect(s.runner.z).toBeGreaterThan(COURT.endZ);
  });

  it('feints and dodges more at higher levels', () => {
    expect(runnerSkillFor(MAX_LEVEL).feintChance).toBeGreaterThan(runnerSkillFor(0).feintChance);
    expect(runnerSkillFor(MAX_LEVEL).reaction).toBeLessThan(runnerSkillFor(0).reaction);
  });
});

describe('GuardControl', () => {
  it('follows the next line ahead, with slack so it does not flicker at a line', () => {
    const s = createPatinteroState('guard');
    const c = new GuardControl();
    s.runner = { x: 0, z: COURT.guardLines[0] - 1 };
    expect(c.update(s)).toBe('guard-0');
    s.runner.z = COURT.guardLines[0] + 0.5; // just past: keep the line
    expect(c.update(s)).toBe('guard-0');
    s.runner.z = COURT.guardLines[0] + 1.2; // clearly past: next line
    expect(c.update(s)).toBe('guard-1');
    s.runner.z = COURT.guardLines[0] + 0.6; // drifting back a little: no flip
    expect(c.update(s)).toBe('guard-1');
  });

  it('keeps a manual switch until the runner reaches another line', () => {
    const s = createPatinteroState('guard');
    const c = new GuardControl();
    s.runner = { x: 0, z: COURT.guardLines[0] - 1 };
    c.update(s);
    const picked = c.cycle(s);
    expect(picked).not.toBe('guard-0');
    expect(c.update(s)).toBe(picked);
    s.runner.z = COURT.guardLines[0] + 1.2;
    expect(c.update(s)).toBe('guard-1');
  });
});
