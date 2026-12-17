import { expect, it } from 'vitest';
import { Charge, Match } from './match';

it.each(['thrower', 'dodger'] as const)('alternates from %s and stops after a sweep', role => {
  const match = new Match(role);
  expect(match.state.dodgers).toHaveLength(5);
  match.state.over = match.state.won = true;
  match.advance();
  expect(match.state.playerRole).not.toBe(role);
  expect(match.state.over).toBe(false);
  match.state.over = match.state.won = true;
  match.advance();
  match.advance();
  expect(match.wins).toBe(2);
  expect(match.stars).toBe(3);
  expect(match.score).toBe(120);
});

it.each([true, false])('resolves a split match with final win %s', won => {
  const match = new Match('dodger');
  for (const outcome of [false, true, won]) {
    expect(match.finished).toBe(false);
    match.state.over = true;
    match.state.won = outcome;
    match.advance();
  }
  expect(match.finished).toBe(true);
  expect(match.stars).toBe(won ? 2 : 0);
});

it('handles taps, capped holds, unrelated releases and cancellation', () => {
  const charge = new Charge();
  charge.start('slot1');
  expect(charge.release('slot1')?.charge).toBe(0);
  charge.start('slot2');
  charge.tick(2);
  expect(charge.release('slot1')).toBeUndefined();
  expect(charge.release('slot2')?.charge).toBe(1);
  charge.start('slot3');
  charge.cancel();
  expect(charge.release('slot3')).toBeUndefined();
});
