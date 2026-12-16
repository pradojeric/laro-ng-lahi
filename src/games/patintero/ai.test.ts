import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import { GuardBrain, linesAhead } from './ai';
import { COURT, createPatinteroState, MAX_LEVEL, RUNNER_ID, stepPatintero, type PatinteroState } from './sim';

const DT = 1 / 60;

/** Scripted runner: approaches each line on the side away from its guard, then sprints and dodges across. */
function runnerBot(s: PatinteroState, heldDodge: { v: boolean }): InputCommand {
  const dir = s.phase === 'going' ? 1 : -1;
  const ahead = s.guards
    .filter((g) => g.kind === 'line' && (g.lineZ - s.runner.z) * dir > -0.3)
    .sort((a, b) => Math.abs(a.lineZ - s.runner.z) - Math.abs(b.lineZ - s.runner.z))[0];
  let mx = 0;
  let mz = dir;
  let dodge = false;
  let sprint = false;
  const pat = s.guards.find((g) => g.kind === 'center')!;
  if (ahead) {
    const dz = Math.abs(ahead.lineZ - s.runner.z);
    const gap = s.runner.x - ahead.pos.x;
    // Open side: away from the guard, but bounce off the walls.
    let side = Math.sign(gap) || 1;
    if (Math.abs(s.runner.x) > COURT.halfWidth - 0.4 && Math.sign(s.runner.x) === side) side = -side;
    if (dz < 2.2) {
      if (Math.abs(gap) < 1.0) {
        mz = 0.2 * dir;
        mx = side;
        dodge = !heldDodge.v;
      } else {
        sprint = true;
        mx = side * 0.4;
      }
    } else {
      mx = side * 0.5;
    }
  }
  // Keep clear of the patotot's column when it's close in z.
  if (Math.abs(pat.pos.z - s.runner.z) < 2 && Math.abs(s.runner.x) < 1.2) mx = Math.sign(s.runner.x) || 1;
  heldDodge.v = dodge;
  const len = Math.hypot(mx, mz) || 1;
  return { ...IDLE_INPUT, move: { x: mx / len, z: mz / len }, sprint, dodge };
}

/** Runs the guard's brain for a few ticks and returns which way it steers. */
function steer(brain: GuardBrain, s: PatinteroState, ticks: number, eachTick?: () => void): number {
  let x = 0;
  for (let i = 0; i < ticks; i++) {
    eachTick?.();
    x = brain.think(s, DT).move.x;
  }
  return x;
}

describe('GuardBrain', () => {
  it('leads a runner who is moving across its line at high levels', () => {
    const s = createPatinteroState();
    s.level = MAX_LEVEL;
    const g = s.guards[0];
    s.runner = { x: -1, z: g.lineZ - 1.5 };
    g.pos.x = 0;
    const brain = new GuardBrain(g.id, 0);
    // Runner sprints toward +x; the guard stands slightly ahead of where the runner is now.
    const x = steer(brain, s, 30, () => { s.runner.x += 6 * DT; g.pos.x = s.runner.x + 0.4; });
    expect(x).toBeGreaterThan(0);
  });

  it('mirrors the runner without leading at level 0, as before', () => {
    const s = createPatinteroState();
    const g = s.guards[0];
    s.runner = { x: -1, z: g.lineZ - 1.5 };
    const brain = new GuardBrain(g.id, 0);
    const x = steer(brain, s, 30, () => { s.runner.x += 6 * DT; g.pos.x = s.runner.x + 0.4; });
    expect(x).toBeLessThan(0);
  });

  it('does not mistake being sent home for movement', () => {
    const s = createPatinteroState();
    s.level = MAX_LEVEL;
    const g = s.guards[0];
    s.runner = { x: 2.5, z: g.lineZ - 1 };
    g.pos.x = 0;
    const brain = new GuardBrain(g.id, 0);
    steer(brain, s, 20);
    s.runner = { x: 0, z: g.lineZ - 1 }; // teleport, as after a tag
    g.pos.x = 0;
    expect(Math.abs(steer(brain, s, 20))).toBeLessThan(0.05);
  });

  it('has the second line ahead cover the half the first guard leaves open', () => {
    const s = createPatinteroState();
    s.level = MAX_LEVEL;
    s.runner = { x: 0, z: COURT.startZ - 2 };
    const [first, second] = linesAhead(s);
    first.pos.x = 2;
    second.pos.x = 0;
    const brain = new GuardBrain(second.id, 0);
    expect(steer(brain, s, 10)).toBeLessThan(0);
  });

  it('funnels the runner as a second-line teammate in guard role even at level 0', () => {
    const s = createPatinteroState('guard');
    s.runner = { x: 0, z: COURT.startZ - 2 };
    const [first, second] = linesAhead(s);
    first.pos.x = 2.2;
    second.pos.x = 0.5;
    const brain = new GuardBrain(second.id, 0);
    expect(steer(brain, s, 10)).toBeLessThan(0);
  });

  it('recenters deeper back lines in guard role instead of leaving them on the sideline', () => {
    const s = createPatinteroState('guard');
    s.runner = { x: 2, z: COURT.startZ - 2 };
    const ahead = linesAhead(s);
    const deep = ahead[2];
    deep.pos.x = 2.5;
    const brain = new GuardBrain(deep.id, 0);
    expect(steer(brain, s, 10)).toBeLessThan(0);
  });

  it('has the patotot pressure the active corridor across inner/mid lanes in guard role', () => {
    const s = createPatinteroState('guard');
    const pat = s.guards.find((g) => g.kind === 'center')!;
    pat.pos.z = 5;
    // Runner is beyond level-0 centerAwareness (2.0) but within guard-role support awareness (2.25).
    s.runner = { x: 2.1, z: -7 };
    const brain = new GuardBrain(pat.id, 0);
    let mz = 0;
    for (let i = 0; i < 10; i++) mz = brain.think(s, DT, 'guard-0').move.z;
    expect(mz).toBeLessThan(0);
  });
});

describe('guards against a scripted runner', () => {
  it('can still be beaten at level 0', () => {
    let total = 0;
    for (let trial = 0; trial < 6; trial++) {
      const s = createPatinteroState();
      const brains = s.guards.map((g, i) => new GuardBrain(g.id, (i % 3) * 0.06 + trial * 0.01));
      const held = { v: false };
      while (!s.over) {
        const inputs: Record<string, InputCommand> = { [RUNNER_ID]: runnerBot(s, held) };
        for (const b of brains) inputs[b.guardId] = b.think(s, DT);
        stepPatintero(s, inputs, DT);
      }
      total += s.score;
    }
    expect(total).toBeGreaterThan(0);
  });
});
