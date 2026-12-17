import { expect, it } from 'vitest';
import { DodgerBrain, ThrowerBrain } from './ai';
import { createDodgeBallState, stepDodgeBall, type DodgeBallRole } from './sim';

function simulate(role: DodgeBallRole, level: number, seed: number) {
  const random = () => {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  };
  const state = createDodgeBallState(role);
  const bots = [
    ...state.throwers.map(t => new ThrowerBrain(t.id, level, random)),
    ...state.dodgers.map((d, i) => new DodgerBrain(d.id, i + 1, level, random)),
  ];
  for (let n = 0; n < 3610 && !state.over; n++) {
    const inputs = Object.fromEntries(bots.map(b => [b.id, b.think(state, 1 / 60)]));
    stepDodgeBall(state, inputs, 1 / 60);
  }
  expect(state.over).toBe(true);
  return state.won;
}

it.each(['dodger', 'thrower'] as const)('keeps both outcomes possible for %s across difficulties', role => {
  const wins = [0, 1, 2].map(level =>
    Array.from({ length: 20 }, (_, i) => simulate(role, level, i + 1)).filter(Boolean).length);
  expect(Math.min(...wins)).toBeGreaterThan(0);
  expect(Math.max(...wins)).toBeLessThan(20);
  expect(wins[0]).toBeGreaterThan(wins[2]);
});
