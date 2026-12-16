import { describe, expect, it } from 'vitest';
import { BoxerBrain } from './ai';
import {
  BOUT_OPPONENT,
  HAYMAKER_DAMAGE_BONUS,
  HAYMAKER_EXTRA_RECOVERY,
  HAYMAKER_MAX_CHARGE,
  HAYMAKER_MIN_CHARGE,
  IDLE_BOXER_INPUT,
  PUNCH_SPEC,
  createStreetBoxingState,
  stepStreetBoxing,
  type BoxerInput,
  type BoxingEvent,
  type ChallengerProfile,
  type StreetBoxingState,
} from './sim';

const DT = 1 / 60;

function input(overrides: Partial<BoxerInput> = {}): BoxerInput {
  return { ...IDLE_BOXER_INPUT, ...overrides };
}

function placed(dist: number): StreetBoxingState {
  const state = createStreetBoxingState('bout');
  state.player.pos.z = dist / 2;
  state.opponent.pos.z = -dist / 2;
  return state;
}

/** Press the rear hand, keep it held for `holdSeconds`, then release; returns all events until `totalSeconds`. */
function holdRear(state: StreetBoxingState, holdSeconds: number, totalSeconds: number, extra: Partial<BoxerInput> = {}): BoxingEvent[] {
  const events: BoxingEvent[] = [];
  const ticks = Math.ceil(totalSeconds / DT);
  for (let i = 0; i < ticks; i++) {
    const held = i * DT < holdSeconds;
    events.push(...stepStreetBoxing(state, input({ ...extra, rear: i === 0, rearHeld: held }), IDLE_BOXER_INPUT, DT));
  }
  return events;
}

function hits(events: BoxingEvent[]) {
  return events.filter((e): e is Extract<BoxingEvent, { kind: 'hit' }> => e.kind === 'hit');
}

describe('street-boxing haymakers', () => {
  it('fires a quick tap as a normal punch', () => {
    const state = placed(1.6);
    const hit = hits(holdRear(state, 0.08, 0.5))[0];
    expect(hit?.charge).toBe(0);
    expect(hit?.damage).toBe(PUNCH_SPEC.straight.damage);
  });

  it('charges while the button stays held past the windup, and hits harder at full charge', () => {
    const state = placed(1.6);
    const events = holdRear(state, 2, 1.2);
    expect(events.some((e) => e.kind === 'haymaker-charge' && e.fighter === 'player')).toBe(true);
    const hit = hits(events)[0];
    expect(hit?.charge).toBe(1); // fired on its own at max charge
    expect(hit?.damage).toBe(Math.round(PUNCH_SPEC.straight.damage * (1 + HAYMAKER_DAMAGE_BONUS)));
  });

  it('scales with how long it was charged', () => {
    const state = placed(1.6);
    const half = HAYMAKER_MAX_CHARGE / 2;
    const hit = hits(holdRear(state, PUNCH_SPEC.straight.windup + half, 1.2))[0];
    expect(hit?.charge).toBeGreaterThan(0.35);
    expect(hit?.charge).toBeLessThan(0.65);
  });

  it('releases a very short charge as a normal punch', () => {
    const state = placed(1.6);
    const hit = hits(holdRear(state, PUNCH_SPEC.straight.windup + HAYMAKER_MIN_CHARGE / 2, 1))[0];
    expect(hit?.charge).toBe(0);
  });

  it('never charges a jab', () => {
    const state = placed(1.6);
    const events: BoxingEvent[] = [];
    for (let i = 0; i < 40; i++) events.push(...stepStreetBoxing(state, input({ lead: i === 0, leadHeld: true }), IDLE_BOXER_INPUT, DT));
    expect(events.some((e) => e.kind === 'haymaker-charge')).toBe(false);
    expect(hits(events)[0]?.charge).toBe(0);
  });

  it('charges hooks and uppercuts too', () => {
    const hook = placed(1.4);
    const hookEvents = holdRear(hook, 2, 1.2, { hookMod: true });
    expect(hits(hookEvents)[0]).toMatchObject({ punch: 'hook', charge: 1 });
    const upper = placed(1.4);
    const upperEvents = holdRear(upper, 2, 1.2, { guardHeld: true });
    expect(hits(upperEvents)[0]).toMatchObject({ punch: 'uppercut', charge: 1 });
  });

  it('costs extra stamina and recovers slower', () => {
    const tap = placed(1.6);
    holdRear(tap, 0.05, PUNCH_SPEC.straight.windup + 0.05);
    const tapStamina = tap.player.stamina;
    const hay = placed(1.6);
    holdRear(hay, 2, PUNCH_SPEC.straight.windup + HAYMAKER_MAX_CHARGE + 0.05);
    expect(hay.player.stamina).toBeLessThan(tapStamina);
    expect(hay.player.attack?.recoveryTime).toBeCloseTo(PUNCH_SPEC.straight.recovery + HAYMAKER_EXTRA_RECOVERY, 5);
  });

  it('is broken by any clean hit while charging', () => {
    const state = placed(1.6);
    const events: BoxingEvent[] = [];
    for (let i = 0; i < 60; i++) {
      // Opponent jabs once the player is charging.
      const oppJab = state.player.attack?.phase === 'charge' && state.opponent.attack === null && !events.some((e) => e.kind === 'punch' && e.fighter === 'opponent');
      events.push(...stepStreetBoxing(state, input({ rear: i === 0, rearHeld: true }), input({ lead: oppJab }), DT));
    }
    const jab = hits(events).find((h) => h.attacker === 'opponent');
    expect(jab?.interrupt).toBe(true);
    expect(hits(events).some((h) => h.attacker === 'player')).toBe(false);
  });

  it('makes the AI break, cover or back off from a charging haymaker instead of parrying it', () => {
    const profile: ChallengerProfile = { ...BOUT_OPPONENT, aggression: 1, parryChance: 1, slipChance: 0, guardChance: 0, reactionDelay: 0.05 };
    for (const seed of [1, 7, 19, 42]) {
      const state = placed(1.6);
      state.challenger = profile;
      const brain = new BoxerBrain(seed);
      const events: BoxingEvent[] = [];
      for (let i = 0; i < 60; i++) {
        events.push(...stepStreetBoxing(state, input({ rear: i === 0, rearHeld: true }), brain.decide(state, DT), DT));
      }
      expect(events.some((e) => e.kind === 'parry'), `seed ${seed}`).toBe(false);
      expect(hits(events).some((h) => h.attacker === 'player' && h.charge > 0), `seed ${seed}`).toBe(false);
    }
  });
});
