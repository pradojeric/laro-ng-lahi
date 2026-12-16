import { describe, expect, it } from 'vitest';
import {
  GAUNTLET_ROUND_TIME,
  GETUP_HP,
  IDLE_BOXER_INPUT,
  KNOCKDOWN_COUNT_TIME,
  NEXT_CHALLENGER_TIME,
  PERK_CHOICE_TIME,
  PUNCH_SPEC,
  RING_HALF,
  choosePerk,
  createStreetBoxingState,
  stepStreetBoxing,
  type BoxerInput,
  type BoxingEvent,
  type StreetBoxingState,
} from './sim';

const DT = 1 / 60;

function input(overrides: Partial<BoxerInput> = {}): BoxerInput {
  return { ...IDLE_BOXER_INPUT, ...overrides };
}

function step(state: StreetBoxingState, p: BoxerInput = IDLE_BOXER_INPUT, o: BoxerInput = IDLE_BOXER_INPUT): BoxingEvent[] {
  return stepStreetBoxing(state, p, o, DT);
}

function advance(state: StreetBoxingState, seconds: number, p: BoxerInput = IDLE_BOXER_INPUT, o: BoxerInput = IDLE_BOXER_INPUT): BoxingEvent[] {
  const all: BoxingEvent[] = [];
  for (let i = 0; i < Math.ceil(seconds / DT); i++) all.push(...step(state, p, o));
  return all;
}

function placed(dist: number, mode: 'bout' | 'gauntlet' = 'bout'): StreetBoxingState {
  const state = createStreetBoxingState(mode);
  state.player.pos = dist / 2;
  state.opponent.pos = -dist / 2;
  return state;
}

function hits(events: BoxingEvent[]) {
  return events.filter((e): e is Extract<BoxingEvent, { kind: 'hit' }> => e.kind === 'hit');
}

describe('street-boxing parry & stamina balance', () => {
  it('punishes a whiffed parry tap with a long cooldown and a brief guard lock', () => {
    const state = placed(2.9);
    step(state, input({ guardHeld: true }));
    const events = advance(state, 0.22);
    expect(events.some((e) => e.kind === 'parry-whiff' && e.fighter === 'player')).toBe(true);
    expect(state.player.parryCooldown).toBeGreaterThan(0.7);

    step(state, input({ guardHeld: true }));
    expect(state.player.guarding).toBe(false);
    expect(state.player.parryTimer).toBe(0);
  });

  it('pauses regen after a punch and charges extra stamina for a whiff', () => {
    const state = placed(2.9); // out of jab range
    state.player.stamina = 50;
    step(state, input({ jab: true }));
    advance(state, 0.2);
    expect(state.player.stamina).toBeCloseTo(50 - PUNCH_SPEC.jab.staminaCost * 1.5, 5);
  });
});

describe('street-boxing input buffer & combos', () => {
  it('buffers a punch pressed during recovery instead of dropping it', () => {
    const state = placed(1.8);
    step(state, input({ jab: true }));
    advance(state, 0.24);
    step(state, input({ jab: true })); // same punch: cannot cancel, must be buffered
    const events = advance(state, 0.5);
    expect(hits(events)).toHaveLength(1);
    expect(state.jabsLanded).toBe(2);
  });

  it('cancels jab recovery into a straight and scales combo damage', () => {
    const state = placed(1.8);
    step(state, input({ jab: true }));
    advance(state, 0.24);
    step(state, input({ straight: true }));
    expect(state.player.attack?.kind).toBe('straight');
    const straight = hits(advance(state, 0.4)).find((h) => h.punch === 'straight');
    expect(straight?.combo).toBe(2);
    expect(straight?.damage).toBe(Math.round(PUNCH_SPEC.straight.damage * 1.08));
  });
});

describe('street-boxing hooks & uppercuts', () => {
  it('turns a punch thrown during a slip into a hook from that side', () => {
    const state = placed(1.6);
    const events = step(state, input({ slip: -1, jab: true }));
    expect(state.player.attack?.kind).toBe('hook');
    expect(state.player.attack?.side).toBe(-1);
    expect(events.some((e) => e.kind === 'punch' && e.punch === 'hook')).toBe(true);
  });

  it('turns a straight thrown while guarding into an uppercut', () => {
    const state = placed(1.6);
    advance(state, 0.3, input({ guardHeld: true }));
    step(state, input({ guardHeld: true, straight: true }));
    expect(state.player.attack?.kind).toBe('uppercut');
  });

  it('evades a hook by slipping away from it, and takes extra damage slipping into it', () => {
    const away = placed(1.6);
    step(away, IDLE_BOXER_INPUT, input({ slip: 1, jab: true })); // opponent hook from +x
    advance(away, 0.1);
    const evade = [...step(away, input({ slip: -1 })), ...advance(away, 0.2)];
    expect(evade.some((e) => e.kind === 'slip-evade' && e.punch === 'hook')).toBe(true);
    expect(away.player.hp).toBe(100);

    const into = placed(1.6);
    step(into, IDLE_BOXER_INPUT, input({ slip: 1, jab: true }));
    advance(into, 0.1);
    const hit = hits([...step(into, input({ slip: 1 })), ...advance(into, 0.2)])[0];
    expect(hit?.slippedInto).toBe(true);
    expect(hit?.damage).toBe(Math.round(PUNCH_SPEC.hook.damage * 1.25));
  });

  it('lets half of a hook through a held guard', () => {
    const state = placed(1.6);
    advance(state, 0.3, input({ guardHeld: true }));
    step(state, input({ guardHeld: true }), input({ slip: 1, jab: true }));
    const events = advance(state, 0.3, input({ guardHeld: true }));
    const block = events.find((e) => e.kind === 'block');
    expect(block?.kind === 'block' && block.chip).toBe(Math.round(PUNCH_SPEC.hook.damage * 0.5));
  });

  it('catches a slipping defender with an uppercut', () => {
    const state = placed(1.4);
    step(state, IDLE_BOXER_INPUT, input({ guardHeld: true, straight: true }));
    advance(state, 0.2);
    const events = [...step(state, input({ slip: 1 })), ...advance(state, 0.2)];
    expect(hits(events).some((h) => h.punch === 'uppercut')).toBe(true);
    expect(state.player.hp).toBe(100 - PUNCH_SPEC.uppercut.damage);
  });

  it('interrupts an uppercut windup with a jab', () => {
    const state = placed(1.4);
    const events = [...step(state, input({ jab: true }), input({ guardHeld: true, straight: true })), ...advance(state, 0.2)];
    const jab = hits(events).find((h) => h.attacker === 'player');
    expect(jab?.interrupt).toBe(true);
    expect(state.opponent.attack).toBeNull();
    expect(state.player.hp).toBe(100);
  });
});

describe('street-boxing ropes & daze', () => {
  it('pins a fighter on the ropes: no backing off and extra damage taken', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos = RING_HALF - 0.2;
    state.opponent.pos = state.player.pos - 1.8;
    step(state);
    expect(state.player.onRopes).toBe(true);
    advance(state, 0.3, input({ forward: -1 }));
    expect(state.player.pos).toBeCloseTo(RING_HALF - 0.2, 5);

    const hit = hits([...step(state, IDLE_BOXER_INPUT, input({ jab: true })), ...advance(state, 0.2)])[0];
    expect(hit?.onRopes).toBe(true);
    expect(hit?.damage).toBe(Math.round(PUNCH_SPEC.jab.damage * 1.15));
  });

  it('dazes a fighter after three quick clean hits and blocks parries while dazed', () => {
    const state = placed(1.4);
    const events = advance(state, 1.1, IDLE_BOXER_INPUT, input({ jab: true }));
    expect(events.some((e) => e.kind === 'dazed' && e.fighter === 'player')).toBe(true);
    expect(state.player.dazeTimer).toBeGreaterThan(0);
    step(state, input({ guardHeld: true }));
    expect(state.player.parryTimer).toBe(0);
  });
});

describe('street-boxing knockdown count', () => {
  function knockPlayerDown(mode: 'bout' | 'gauntlet'): StreetBoxingState {
    const state = placed(1.4, mode);
    state.player.hp = 5;
    step(state, IDLE_BOXER_INPUT, input({ jab: true }));
    advance(state, 0.2);
    expect(state.phase).toBe('knockdown');
    expect(state.knockdown?.who).toBe('player');
    return state;
  }

  it('lets the player mash back up with less HP than before the 55% heal', () => {
    const state = knockPlayerDown('bout');
    let rose: BoxingEvent | undefined;
    for (let i = 0; i < 120 && !rose; i++) {
      rose = step(state, input({ jab: i % 2 === 0 })).find((e) => e.kind === 'getup');
    }
    expect(rose).toBeDefined();
    expect(state.phase).toBe('fighting');
    expect(state.player.hp).toBeGreaterThan(30);
    expect(state.player.hp).toBeLessThanOrEqual(100 * GETUP_HP[0]);
  });

  it('counts the player out if they do not mash', () => {
    const state = knockPlayerDown('bout');
    const events = advance(state, KNOCKDOWN_COUNT_TIME + 0.1);
    const counts = events.filter((e) => e.kind === 'count');
    expect(counts.at(-1)).toMatchObject({ count: 10 });
    expect(state.over).toBe(true);
    expect(state.won).toBe(false);
  });

  it('lets the player get up in the Gauntlet instead of losing instantly', () => {
    const state = knockPlayerDown('gauntlet');
    expect(state.over).toBe(false);
  });
});

describe('street-boxing gauntlet rules', () => {
  it('decides gauntlet time-ups by bout points, not HP', () => {
    const ahead = createStreetBoxingState('gauntlet');
    ahead.boutPlayerPoints = 120;
    ahead.boutOpponentPoints = 60;
    ahead.player.hp = 10;
    advance(ahead, GAUNTLET_ROUND_TIME + 0.05);
    expect(ahead.phase).toBe('next-challenger');

    const behind = createStreetBoxingState('gauntlet');
    behind.boutOpponentPoints = 60;
    advance(behind, GAUNTLET_ROUND_TIME + 0.05);
    expect(behind.over).toBe(true);
    expect(behind.winReason).toBe('time-loss');
  });

  it('auto-picks a perk when the choice times out', () => {
    const state = placed(1.4, 'gauntlet');
    state.opponent.hp = 5;
    step(state, input({ jab: true }));
    advance(state, 0.2);
    advance(state, NEXT_CHALLENGER_TIME + 0.1);
    expect(state.phase).toBe('perk-choice');
    const offered = state.perkOffer[0];
    advance(state, PERK_CHOICE_TIME + 0.1);
    expect(state.phase).toBe('fighting');
    expect(state.perks).toEqual([offered]);
    expect(state.challengerIndex).toBe(1);
  });

  it('applies the chosen perk', () => {
    const state = createStreetBoxingState('gauntlet');
    state.phase = 'perk-choice';
    state.perkOffer = ['iron-chin', 'quick-hands', 'second-wind'];
    choosePerk(state, 0);
    expect(state.player.maxHp).toBe(120);
    expect(state.perks).toEqual(['iron-chin']);
    expect(state.phase).toBe('fighting');
  });
});

describe('street-boxing chains & guard feedback', () => {
  it('chains a jab into a hook by slipping during early recovery', () => {
    const state = placed(1.6);
    step(state, input({ jab: true }));
    advance(state, 0.24);
    step(state, input({ slip: 1, jab: true }));
    expect(state.player.attack?.kind).toBe('hook');
    const hook = hits(advance(state, 0.35)).find((h) => h.punch === 'hook');
    expect(hook?.combo).toBe(2);
  });

  it('does not report a parry whiff while guard is simply held', () => {
    const state = placed(2.9);
    const events = advance(state, 0.4, input({ guardHeld: true }));
    expect(events.some((e) => e.kind === 'parry-whiff')).toBe(false);
    expect(state.player.guarding).toBe(true);
  });
});
