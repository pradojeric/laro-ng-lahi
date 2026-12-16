import { describe, expect, it } from 'vitest';
import { applyChip, applyCleanHit, getUpHp, healBetweenRounds, raiseMaxHp, stepHealthRegen } from './damage';
import { createFighter } from './fighter';
import {
  HP_CEILING_FLOOR,
  HP_CEILING_LOSS,
  HP_REGEN_DELAY,
  HP_REGEN_RATE,
  IDLE_BOXER_INPUT,
  PUNCH_SPEC,
  ROUND_BREAK_TIME,
  ROUND_CEILING_HEAL,
  BOUT_ROUND_TIME,
  choosePerk,
  createStreetBoxingState,
  stepStreetBoxing,
} from './sim';

const DT = 1 / 60;

function regen(f: ReturnType<typeof createFighter>, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) stepHealthRegen(f, DT);
}

describe('street-boxing health vs damage', () => {
  it('lowers the ceiling by a fraction of each clean head shot, but not for body shots', () => {
    const head = createFighter('opponent', 100);
    applyCleanHit(head, 20, 20, 'head');
    expect(head.hp).toBe(80);
    expect(head.hpCeiling).toBeCloseTo(100 - 20 * HP_CEILING_LOSS, 5);

    const body = createFighter('opponent', 100);
    applyCleanHit(body, 20, 20, 'body');
    expect(body.hpCeiling).toBe(100);
  });

  it('waits out the regen delay, then recovers HP up to the ceiling only', () => {
    const f = createFighter('player', 100);
    applyCleanHit(f, 30, 30, 'head');
    const ceiling = f.hpCeiling;
    regen(f, HP_REGEN_DELAY - 0.1);
    expect(f.hp).toBe(70);
    regen(f, 1);
    expect(f.hp).toBeGreaterThan(70);
    expect(f.hp).toBeLessThanOrEqual(70 + HP_REGEN_RATE * 1 + 1e-6);
    regen(f, 30);
    expect(f.hp).toBeCloseTo(ceiling, 5);
  });

  it('restarts the regen delay on every clean hit, but not on blocked chip', () => {
    const f = createFighter('player', 100);
    applyCleanHit(f, 10, 10, 'head');
    regen(f, HP_REGEN_DELAY + 0.5);
    applyChip(f, 3);
    const afterChip = f.hp;
    regen(f, 0.5);
    expect(f.hp).toBeGreaterThan(afterChip);

    applyCleanHit(f, 10, 10, 'head');
    const afterHit = f.hp;
    regen(f, 0.5);
    expect(f.hp).toBe(afterHit);
  });

  it('never lets the ceiling fall below its floor', () => {
    const f = createFighter('opponent', 100);
    for (let i = 0; i < 40; i++) {
      f.hp = 100;
      applyCleanHit(f, 30, 30, 'head');
    }
    expect(f.hpCeiling).toBe(100 * HP_CEILING_FLOOR);
  });

  it('heals HP and some ceiling between rounds, never past max', () => {
    const f = createFighter('player', 100);
    f.hp = 40;
    f.hpCeiling = 60;
    healBetweenRounds(f, 50, 10);
    expect(f.hpCeiling).toBe(70);
    expect(f.hp).toBe(70);
    healBetweenRounds(f, 50, Infinity);
    expect(f.hpCeiling).toBe(100);
    expect(f.hp).toBe(100);
  });

  it('caps get-up HP at the ceiling', () => {
    const f = createFighter('player', 100);
    f.hpCeiling = 30;
    expect(getUpHp(f, 0.4)).toBe(30);
    f.hpCeiling = 90;
    expect(getUpHp(f, 0.4)).toBe(40);
  });

  it('raises the ceiling with max HP', () => {
    const f = createFighter('player', 100);
    f.hpCeiling = 80;
    f.hp = 50;
    raiseMaxHp(f, 20);
    expect([f.maxHp, f.hpCeiling, f.hp]).toEqual([120, 100, 70]);
  });
});

describe('street-boxing health vs damage in a match', () => {
  it('wears the ceiling down when a punch lands and recovers it a little at the round break', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos.z = 0.8;
    state.opponent.pos.z = -0.8;
    stepStreetBoxing(state, { ...IDLE_BOXER_INPUT, rear: true }, IDLE_BOXER_INPUT, DT);
    for (let i = 0; i < 30; i++) stepStreetBoxing(state, IDLE_BOXER_INPUT, IDLE_BOXER_INPUT, DT);
    const lost = PUNCH_SPEC.straight.damage * HP_CEILING_LOSS;
    expect(state.opponent.hpCeiling).toBeCloseTo(100 - lost, 5);

    state.timeLeft = DT;
    stepStreetBoxing(state, IDLE_BOXER_INPUT, IDLE_BOXER_INPUT, DT);
    expect(state.phase).toBe('round-break');
    for (let i = 0; i < Math.ceil(ROUND_BREAK_TIME / DT) + 1; i++) stepStreetBoxing(state, IDLE_BOXER_INPUT, IDLE_BOXER_INPUT, DT);
    expect(state.round).toBe(2);
    expect(state.timeLeft).toBeCloseTo(BOUT_ROUND_TIME, 0);
    expect(state.opponent.hpCeiling).toBe(Math.min(100, 100 - lost + ROUND_CEILING_HEAL));
    expect(state.opponent.hp).toBeLessThanOrEqual(state.opponent.hpCeiling);
  });

  it('gives the player a fresh ceiling for each gauntlet challenger', () => {
    const state = createStreetBoxingState('gauntlet');
    state.player.hpCeiling = 55;
    state.player.hp = 40;
    state.phase = 'perk-choice';
    state.perkOffer = ['second-wind'];
    choosePerk(state, 0);
    expect(state.player.hpCeiling).toBe(state.player.maxHp);
    expect(state.player.hp).toBeGreaterThan(40);
  });
});
