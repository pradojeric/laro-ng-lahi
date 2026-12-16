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
  state.player.pos = dist / 2;
  state.opponent.pos = -dist / 2;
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
    const slowEvents = run(slow, new BoxerBrain(1), 0.5, (i) => ({ ...IDLE_BOXER_INPUT, straight: i === 0 }));
    expect(slowEvents.some(({ e }) => e.kind === 'slip' && e.fighter === 'opponent')).toBe(false);

    const fast = placed(2.0, { ...passive, reactionDelay: 0.05 });
    const fastEvents = run(fast, new BoxerBrain(1), 0.5, (i) => ({ ...IDLE_BOXER_INPUT, straight: i === 0 }));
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
