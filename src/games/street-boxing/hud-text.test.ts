import { expect, it } from 'vitest';
import { roundBanner, statusLines } from './hud-text';
import { createStreetBoxingState, IDLE_BOXER_INPUT, ROUND_BREAK_TIME, stepStreetBoxing } from './sim';

it('shows the opening, break and final round banners only during their windows', () => {
  const state = createStreetBoxingState('gauntlet');
  expect(roundBanner(state)).toBe('ROUND 1');
  state.timeLeft = 1;
  expect(roundBanner(state)).toBeNull();
  for (let i = 0; i < 61; i++) stepStreetBoxing(state, IDLE_BOXER_INPUT, IDLE_BOXER_INPUT, 1 / 60);
  expect(roundBanner(state)).toBe('END OF ROUND 1');
  for (let i = 0; i < ROUND_BREAK_TIME * 60 + 1; i++) stepStreetBoxing(state, IDLE_BOXER_INPUT, IDLE_BOXER_INPUT, 1 / 60);
  expect(roundBanner(state)).toBe('FINAL ROUND');
  state.phase = 'knockdown';
  expect(roundBanner(state)).toBeNull();
});

it('never displays regenerated HP above a fractional ceiling', () => {
  const state = createStreetBoxingState('gauntlet');
  state.opponent.hp = state.opponent.hpCeiling = 82.9;
  expect(statusLines(state).join(' ')).toContain('83/85 (max 83)');
});
