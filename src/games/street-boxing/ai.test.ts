import { describe, expect, it } from 'vitest';
import { BoxerBrain } from './ai';
import {
  BOUT_OPPONENT,
  IDLE_BOXER_INPUT,
  createStreetBoxingState,
  stepStreetBoxing,
  type BoxerInput,
  type BoxingEvent,
  type ChallengerProfile,
  type StreetBoxingState,
} from './sim';

const DT = 1 / 60;

function placed(dist: number, profile?: Partial<ChallengerProfile>): StreetBoxingState {
  const state = createStreetBoxingState('bout');
  state.challenger = { ...BOUT_OPPONENT, ...profile };
  state.player.pos.z = dist / 2;
  state.opponent.pos.z = -dist / 2;
  return state;
}

function run(state: StreetBoxingState, brain: BoxerBrain, seconds: number, playerIn: (i: number) => BoxerInput = () => IDLE_BOXER_INPUT) {
  const events: { t: number; e: BoxingEvent }[] = [];
  for (let i = 0; i < Math.ceil(seconds / DT); i++) {
    const oppIn = brain.decide(state, DT);
    for (const e of stepStreetBoxing(state, playerIn(i), oppIn, DT)) events.push({ t: i * DT, e });
  }
  return events;
}

const passive: Partial<ChallengerProfile> = { aggression: 0, parryChance: 0, guardChance: 0, slipChance: 1 };

describe('BoxerBrain', () => {
  it('cannot react to a punch faster than its reaction delay', () => {
    const slow = placed(2.0, { ...passive, reactionDelay: 0.35 });
    const slowEvents = run(slow, new BoxerBrain(1), 0.5, (i) => ({ ...IDLE_BOXER_INPUT, rear: i === 0 }));
    expect(slowEvents.some(({ e }) => e.kind === 'slip' && e.fighter === 'opponent')).toBe(false);

    const fast = placed(2.0, { ...passive, reactionDelay: 0.05 });
    const fastEvents = run(fast, new BoxerBrain(1), 0.5, (i) => ({ ...IDLE_BOXER_INPUT, rear: i === 0 }));
    expect(fastEvents.some(({ e }) => e.kind === 'slip' && e.fighter === 'opponent')).toBe(true);
  });

  it('throws its combo strings back to back', () => {
    const state = placed(1.8, { aggression: 1, comboChance: 1, combos: [['jab', 'straight']], guardChance: 0, slipChance: 0, parryChance: 0 });
    const punches = run(state, new BoxerBrain(3), 2).filter(({ e }) => e.kind === 'punch' && e.fighter === 'opponent');
    const pairIdx = punches.findIndex(({ e }, i) => e.kind === 'punch' && e.punch === 'jab' && punches[i + 1]?.e.kind === 'punch' && (punches[i + 1].e as { punch: string }).punch === 'straight');
    expect(pairIdx).toBeGreaterThanOrEqual(0);
    expect(punches[pairIdx + 1].t - punches[pairIdx].t).toBeLessThan(0.45);
  });

  it('throws the hook at the end of a jab-hook combo', () => {
    const state = placed(1.6, { aggression: 1, comboChance: 1, combos: [['jab', 'hook']], guardChance: 0, slipChance: 0, parryChance: 0 });
    const punches = run(state, new BoxerBrain(9), 2).filter(({ e }) => e.kind === 'punch' && e.fighter === 'opponent');
    expect(punches.some(({ e }) => e.kind === 'punch' && e.punch === 'hook')).toBe(true);
  });

  it('switches to hooks and uppercuts against a turtling guard', () => {
    const state = placed(1.5, { aggression: 1, comboChance: 0, straightRatio: 0, hookRatio: 0, uppercutRatio: 0, guardChance: 0, slipChance: 0, parryChance: 0 });
    const punches = run(state, new BoxerBrain(5), 6, () => ({ ...IDLE_BOXER_INPUT, guardHeld: true }))
      .map(({ e }) => e)
      .filter((e): e is Extract<BoxingEvent, { kind: 'punch' }> => e.kind === 'punch' && e.fighter === 'opponent');
    expect(punches.some((p) => p.punch === 'uppercut' || p.punch === 'hook')).toBe(true);
  });

  it('guards low against a body shot it reads', () => {
    const state = placed(1.6, { aggression: 0, parryChance: 0, slipChance: 0, guardChance: 1, reactionDelay: 0.05 });
    const brain = new BoxerBrain(4);
    const events = run(state, brain, 0.5, (i) => ({ ...IDLE_BOXER_INPUT, bodyMod: true, rear: i === 0 }));
    expect(events.some(({ e }) => e.kind === 'block' && e.target === 'body' && e.defender === 'opponent')).toBe(true);
  });

  it('targets the body more often against a high guard than a low guard', () => {
    function bodyAttempts(low: boolean) {
      const state = placed(1.6, { aggression: 1, reactionDelay: 0.1 });
      return run(state, new BoxerBrain(7), 5, () => ({ ...IDLE_BOXER_INPUT, guardHeld: true, bodyMod: low }))
        .filter(({ e }) => e.kind === 'punch' && e.target === 'body').length;
    }
    expect(bodyAttempts(false)).toBeGreaterThan(bodyAttempts(true));
  });

  it('holds through windup and lands a haymaker against a dazed opponent', () => {
    const state = placed(1.4, { reactionDelay: 0.1 });
    state.player.dazeTimer = 1;
    const events = run(state, new BoxerBrain(1), 1);
    expect(events.some(({ e }) => e.kind === 'hit' && e.charge > 0)).toBe(true);
  });

  it('backs off to regenerate only when there is room below the damage ceiling', () => {
    const state = placed(2);
    state.opponent.hpCeiling = 60;
    state.opponent.hp = 35;
    const brain = new BoxerBrain(3);
    expect(brain.decide(state, DT).forward).toBe(-1);
    state.opponent.hp = 60;
    expect(brain.decide(state, DT).forward).toBe(0);
  });

  it('finishes a full AI-vs-AI bout', () => {
    const state = createStreetBoxingState('bout');
    const red = new BoxerBrain(11, 'player', BOUT_OPPONENT);
    const blue = new BoxerBrain(29);
    for (let i = 0; i < 60 * 200 && !state.over; i++) {
      stepStreetBoxing(state, red.decide(state, DT), blue.decide(state, DT), DT);
    }
    expect(state.over).toBe(true);
  });
});

it('steps off a side rope toward open space instead of only pushing forward', () => {
  const s = placed(2, { aggression: 0 });
  s.player.pos.x = s.opponent.pos.x = 4.1;
  const brain = new BoxerBrain(9);
  run(s, brain, 0.6);
  expect(s.opponent.pos.x).toBeLessThan(3.75);
  expect(s.opponent.onRopes).toBe(false);
});

it('matches sustained lateral movement after the reaction delay', () => {
  const s = placed(2, { aggression: 0, reactionDelay: 0.2 });
  const brain = new BoxerBrain(5);
  const inputs: number[] = [];
  for (let i = 0; i < 17; i++) {
    const ai = brain.decide(s, DT);
    inputs.push(ai.circle);
    stepStreetBoxing(s, { ...IDLE_BOXER_INPUT, circle: -1 }, ai, DT);
  }
  expect(inputs.slice(0, 11).every(n => n === 0)).toBe(true);
  expect(inputs.at(-1)).toBe(-1);
});
