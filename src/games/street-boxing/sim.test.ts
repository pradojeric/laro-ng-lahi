import { describe, expect, it } from 'vitest';
import {
  BOUT_ROUND_TIME,
  GAUNTLET_CHALLENGERS,
  IDLE_BOXER_INPUT,
  AI_GETUP_TIMES,
  GETUP_HP,
  MIN_SPACING,
  NEXT_CHALLENGER_TIME,
  PUNCH_SPEC,
  RING_HALF,
  ROUND_BREAK_TIME,
  choosePerk,
  createStreetBoxingState,
  fighterDistance,
  stepStreetBoxing,
  streetBoxingScore,
  streetBoxingStars,
  type BoxerInput,
  type BoxingEvent,
  type StreetBoxingState,
} from './sim';
import { BoxerBrain } from './ai';

function input(overrides: Partial<BoxerInput> = {}): BoxerInput {
  return { ...IDLE_BOXER_INPUT, ...overrides };
}

function advance(
  state: StreetBoxingState,
  seconds: number,
  playerIn: BoxerInput = IDLE_BOXER_INPUT,
  oppIn: BoxerInput = IDLE_BOXER_INPUT,
  dt = 1 / 60,
): BoxingEvent[] {
  const all: BoxingEvent[] = [];
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) {
    all.push(...stepStreetBoxing(state, playerIn, oppIn, dt));
  }
  return all;
}

describe('street-boxing simulation', () => {
  it('enforces 1D ring bounds and minimum spacing so fighters always face each other without overlapping', () => {
    const state = createStreetBoxingState('bout');
    advance(state, 2, input({ forward: 1 }), input({ forward: 1 }));
    expect(state.player.pos.z).toBeGreaterThan(state.opponent.pos.z);
    expect(fighterDistance(state)).toBeGreaterThanOrEqual(MIN_SPACING - 1e-4);

    advance(state, 3, input({ forward: -1 }), input({ forward: -1 }));
    expect(state.player.pos.z).toBeLessThanOrEqual(RING_HALF);
    expect(state.opponent.pos.z).toBeGreaterThanOrEqual(-RING_HALF);
  });

  it('lands jab and straight punches when in range and whiffs when out of range', () => {
    const state = createStreetBoxingState('bout');
    // Start distance is 2.9 (> jab reach 2.15 and straight reach 2.68)
    stepStreetBoxing(state, input({ lead: true }), IDLE_BOXER_INPUT, 1 / 60);
    const whiffEvents = advance(state, 0.45);
    expect(whiffEvents.some((e) => e.kind === 'hit')).toBe(false);
    expect(state.opponent.hp).toBe(100);

    // Move into jab range
    state.player.pos.z = 0.9;
    state.opponent.pos.z = -0.9; // dist = 1.8 <= 2.15
    stepStreetBoxing(state, input({ lead: true }), IDLE_BOXER_INPUT, 1 / 60);
    const jabEvents = advance(state, 0.45);
    expect(jabEvents.some((e) => e.kind === 'hit' && e.punch === 'jab')).toBe(true);
    expect(state.opponent.hp).toBe(100 - PUNCH_SPEC.jab.damage);
    expect(state.jabsLanded).toBe(1);

    // Straight punch also lands at longer range
    state.player.pos.z = 1.15;
    state.opponent.pos.z = -1.15; // dist = 2.3 <= 2.68
    stepStreetBoxing(state, input({ rear: true }), IDLE_BOXER_INPUT, 1 / 60);
    const straightEvents = advance(state, 0.45);
    expect(straightEvents.some((e) => e.kind === 'hit' && e.punch === 'straight')).toBe(true);
    expect(state.straightsLanded).toBe(1);
  });

  it('staggers the attacker on a timed parry and boosts the follow-up counter punch', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos.z = 1.0;
    state.opponent.pos.z = -1.0; // dist = 2.0

    // Opponent starts a straight punch (0.30s windup)
    stepStreetBoxing(state, IDLE_BOXER_INPUT, input({ rear: true }), 1 / 60);
    advance(state, 0.2);

    // Player taps guard right before impact -> parry!
    const parryEvents = [
      ...stepStreetBoxing(state, input({ guardHeld: true }), IDLE_BOXER_INPUT, 1 / 60),
      ...advance(state, 0.14, input({ guardHeld: false }), IDLE_BOXER_INPUT),
    ];
    expect(parryEvents.some((e) => e.kind === 'parry' && e.defender === 'player')).toBe(true);
    expect(state.player.hp).toBe(100);
    expect(state.opponent.staggerTimer).toBeGreaterThan(0.5);
    expect(state.parries).toBe(1);

    // Counter straight deals 1.5x damage
    stepStreetBoxing(state, input({ rear: true }), IDLE_BOXER_INPUT, 1 / 60);
    const counterEvents = advance(state, 0.35);
    const hit = counterEvents.find((e) => e.kind === 'hit');
    expect(hit).toBeDefined();
    expect(hit?.kind === 'hit' && hit.counter).toBe('parry');
    expect(hit?.kind === 'hit' && hit.damage).toBe(Math.round(PUNCH_SPEC.straight.damage * 1.5));
  });

  it('blocks incoming hits when holding guard and triggers Guard Break when stamina empties', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos.z = 1.0;
    state.opponent.pos.z = -1.0;

    // Hold guard past parry window (0.22s)
    advance(state, 0.3, input({ guardHeld: true }), IDLE_BOXER_INPUT);
    expect(state.player.parryTimer).toBe(0);
    expect(state.player.guarding).toBe(true);

    // Opponent throws straight while player holds guard with low stamina
    state.player.stamina = 15;
    stepStreetBoxing(state, input({ guardHeld: true }), input({ rear: true }), 1 / 60);
    const events = advance(state, 0.35, input({ guardHeld: true }), IDLE_BOXER_INPUT);

    const block = events.find((e) => e.kind === 'block');
    expect(block).toBeDefined();
    expect(block?.kind === 'block' && block.guardBreak).toBe(true);
    expect(state.player.staggerTimer).toBeGreaterThan(0);
    expect(state.player.hp).toBe(100 - Math.round(PUNCH_SPEC.straight.damage * PUNCH_SPEC.straight.guardChip));
  });

  it('evades straight punches with a slip and grants a slip-counter damage bonus', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos.z = 1.0;
    state.opponent.pos.z = -1.0;

    // Opponent starts straight
    stepStreetBoxing(state, IDLE_BOXER_INPUT, input({ rear: true }), 1 / 60);
    advance(state, 0.18);

    // Player slips right just before impact
    const slipEvents = [
      ...stepStreetBoxing(state, input({ slip: 1 }), IDLE_BOXER_INPUT, 1 / 60),
      ...advance(state, 0.16),
    ];
    expect(slipEvents.some((e) => e.kind === 'slip-evade' && e.defender === 'player')).toBe(true);
    expect(state.player.hp).toBe(100);
    expect(state.player.counterKind).toBe('slip');

    // Follow up with a jab after slip finishes -> slip counter!
    advance(state, 0.2);
    stepStreetBoxing(state, input({ lead: true }), IDLE_BOXER_INPUT, 1 / 60);
    const counterEvents = advance(state, 0.25);
    const hit = counterEvents.find((e) => e.kind === 'hit');
    expect(hit?.kind === 'hit' && hit.counter).toBe('slip');
    expect(hit?.kind === 'hit' && hit.damage).toBe(Math.round(PUNCH_SPEC.jab.damage * 1.35));
    expect(state.slipCounters).toBe(1);
  });

  it('handles knockdowns, recovery, and 2-knockdown round TKO in 1v1 Bout', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos.z = 0.9;
    state.opponent.pos.z = -0.9;
    state.opponent.hp = PUNCH_SPEC.jab.damage;

    // First knockdown -> knockdown recovery phase
    stepStreetBoxing(state, input({ lead: true }), IDLE_BOXER_INPUT, 1 / 60);
    const kd1 = advance(state, 0.25);
    expect(kd1.some((e) => e.kind === 'knockdown' && !e.ko)).toBe(true);
    expect(state.phase).toBe('knockdown');
    expect(state.over).toBe(false);

    // AI rises on its scheduled count with reduced HP (no longer heals to 55%)
    const getUp = advance(state, AI_GETUP_TIMES[0] + 0.1);
    expect(getUp.some((e) => e.kind === 'getup' && e.fighter === 'opponent')).toBe(true);
    expect(state.phase).toBe('fighting');
    expect(state.opponent.down).toBe(false);
    expect(state.opponent.hp).toBe(Math.round(state.opponent.maxHp * GETUP_HP[0]));

    // Second knockdown in same round -> immediate KO/TKO win!
    state.player.pos.z = 0.9;
    state.opponent.pos.z = -0.9;
    state.opponent.hp = 5;
    stepStreetBoxing(state, input({ lead: true }), IDLE_BOXER_INPUT, 1 / 60);
    const kd2 = advance(state, 0.25);
    expect(kd2.some((e) => e.kind === 'knockdown' && e.ko)).toBe(true);
    expect(state.over).toBe(true);
    expect(state.won).toBe(true);
    expect(streetBoxingScore(state)).toBeGreaterThan(0);
    expect(streetBoxingStars(state)).toBeGreaterThanOrEqual(2);
  });

  it('advances across 3 rounds and awards a points decision when time expires', () => {
    const state = createStreetBoxingState('bout');
    state.playerPoints = 250;
    state.opponentPoints = 100;

    // End Round 1
    advance(state, BOUT_ROUND_TIME + 0.05);
    expect(state.phase).toBe('round-break');
    advance(state, ROUND_BREAK_TIME + 0.05);
    expect(state.round).toBe(2);
    expect(state.phase).toBe('fighting');

    // End Round 2
    advance(state, BOUT_ROUND_TIME + 0.05);
    advance(state, ROUND_BREAK_TIME + 0.05);
    expect(state.round).toBe(3);

    // End Round 3 -> Decision win
    advance(state, BOUT_ROUND_TIME + 0.05);
    expect(state.over).toBe(true);
    expect(state.won).toBe(true);
    expect(state.winReason).toBe('decision');
  });

  it('progresses through all 4 challengers in Barangay Gauntlet mode', () => {
    const state = createStreetBoxingState('gauntlet');
    for (let i = 0; i < GAUNTLET_CHALLENGERS.length; i++) {
      expect(state.challengerIndex).toBe(i);
      state.player.pos.z = 0.9;
      state.opponent.pos.z = -0.9;
      state.opponent.hp = 5;
      stepStreetBoxing(state, input({ lead: true }), IDLE_BOXER_INPUT, 1 / 60);
      advance(state, 0.25);

      if (i < GAUNTLET_CHALLENGERS.length - 1) {
        expect(state.phase).toBe('next-challenger');
        expect(state.over).toBe(false);
        advance(state, NEXT_CHALLENGER_TIME + 0.1);
        expect(state.phase).toBe('perk-choice');
        expect(state.perkOffer).toHaveLength(3);
        choosePerk(state, 0);
        expect(state.phase).toBe('fighting');
      }
    }
    expect(state.over).toBe(true);
    expect(state.won).toBe(true);
    expect(state.winReason).toBe('gauntlet-clear');
    expect(state.challengersDefeated).toBe(GAUNTLET_CHALLENGERS.length);
    expect(streetBoxingStars(state)).toBeGreaterThanOrEqual(2);
  });

  it('runs BoxerBrain cleanly without throwing across active fighting ticks', () => {
    const state = createStreetBoxingState('bout');
    const brain = new BoxerBrain(42);
    for (let i = 0; i < 180; i++) {
      const oppIn = brain.decide(state, 1 / 60);
      stepStreetBoxing(state, IDLE_BOXER_INPUT, oppIn, 1 / 60);
    }
    expect(state.timeLeft).toBeLessThan(BOUT_ROUND_TIME);
  });
});
