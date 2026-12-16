import { describe, expect, it } from 'vitest';
import {
  GAUNTLET_ROUND_TIME,
  ROUND_BREAK_TIME,
  BODY_DAMAGE_MULT,
  BODY_MAX_STAMINA_LOSS_MULT,
  BODY_STAMINA_DRAIN_MULT,
  GETUP_HP,
  IDLE_BOXER_INPUT,
  LEAD_POWER_PUNCH,
  MAX_STAMINA,
  MIN_MAX_STAMINA,
  KNOCKDOWN_COUNT_TIME,
  NEXT_CHALLENGER_TIME,
  PERK_CHOICE_TIME,
  PUNCH_SPEC,
  RING_HALF,
  choosePerk,
  createStreetBoxingState,
  handSide,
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
  state.player.pos.z = dist / 2;
  state.opponent.pos.z = -dist / 2;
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
    step(state, input({ lead: true }));
    advance(state, 0.2);
    expect(state.player.stamina).toBeCloseTo(50 - PUNCH_SPEC.jab.staminaCost * 1.5, 5);
  });
});

describe('street-boxing input buffer & combos', () => {
  it('buffers a punch pressed during recovery instead of dropping it', () => {
    const state = placed(1.8);
    step(state, input({ lead: true }));
    advance(state, 0.24);
    step(state, input({ lead: true })); // same punch: cannot cancel, must be buffered
    const events = advance(state, 0.5);
    expect(hits(events)).toHaveLength(1);
    expect(state.jabsLanded).toBe(2);
  });

  it('cancels jab recovery into a straight and scales combo damage', () => {
    const state = placed(1.8);
    step(state, input({ lead: true }));
    advance(state, 0.24);
    step(state, input({ rear: true }));
    expect(state.player.attack?.kind).toBe('straight');
    const straight = hits(advance(state, 0.4)).find((h) => h.punch === 'straight');
    expect(straight?.combo).toBe(2);
    expect(straight?.damage).toBe(Math.round(PUNCH_SPEC.straight.damage * 1.08));
  });
});

describe('street-boxing hooks & uppercuts', () => {
  it('turns a punch thrown during a slip into a hook from the throwing hand', () => {
    const state = placed(1.6);
    const events = step(state, input({ slip: -1, lead: true }));
    expect(state.player.attack?.kind).toBe('hook');
    expect(state.player.attack?.hand).toBe('lead');
    expect(state.player.attack?.side).toBe(handSide(state.player, 'lead'));
    expect(events.some((e) => e.kind === 'punch' && e.punch === 'hook')).toBe(true);
  });

  it('turns a straight thrown while guarding into an uppercut', () => {
    const state = placed(1.6);
    advance(state, 0.3, input({ guardHeld: true }));
    step(state, input({ guardHeld: true, rear: true }));
    expect(state.player.attack?.kind).toBe('uppercut');
  });

  it('evades a hook by slipping away from it, and takes extra damage slipping into it', () => {
    const away = placed(1.6);
    step(away, IDLE_BOXER_INPUT, input({ hookMod: true, rear: true })); // opponent rear hook comes from +x
    expect(away.opponent.attack?.side).toBe(1);
    advance(away, 0.1);
    const evade = [...step(away, input({ slip: -1 })), ...advance(away, 0.2)];
    expect(evade.some((e) => e.kind === 'slip-evade' && e.punch === 'hook')).toBe(true);
    expect(away.player.hp).toBe(100);

    const into = placed(1.6);
    step(into, IDLE_BOXER_INPUT, input({ hookMod: true, rear: true }));
    advance(into, 0.1);
    const hit = hits([...step(into, input({ slip: 1 })), ...advance(into, 0.2)])[0];
    expect(hit?.slippedInto).toBe(true);
    expect(hit?.damage).toBe(Math.round(PUNCH_SPEC.hook.damage * 1.25));
  });

  it('lets half of a hook through a held guard', () => {
    const state = placed(1.6);
    advance(state, 0.3, input({ guardHeld: true }));
    step(state, input({ guardHeld: true }), input({ hookMod: true, rear: true }));
    const events = advance(state, 0.3, input({ guardHeld: true }));
    const block = events.find((e) => e.kind === 'block');
    expect(block?.kind === 'block' && block.chip).toBe(Math.round(PUNCH_SPEC.hook.damage * 0.5));
  });

  it('catches a slipping defender with an uppercut', () => {
    const state = placed(1.4);
    step(state, IDLE_BOXER_INPUT, input({ guardHeld: true, rear: true }));
    advance(state, 0.2);
    const events = [...step(state, input({ slip: 1 })), ...advance(state, 0.2)];
    expect(hits(events).some((h) => h.punch === 'uppercut')).toBe(true);
    expect(state.player.hp).toBe(100 - PUNCH_SPEC.uppercut.damage);
  });

  it('interrupts an uppercut windup with a jab', () => {
    const state = placed(1.4);
    const events = [...step(state, input({ lead: true }), input({ guardHeld: true, rear: true })), ...advance(state, 0.2)];
    const jab = hits(events).find((h) => h.attacker === 'player');
    expect(jab?.interrupt).toBe(true);
    expect(state.opponent.attack).toBeNull();
    expect(state.player.hp).toBe(100);
  });
});

describe('street-boxing ropes & daze', () => {
  it('pins a fighter on the ropes: no backing off and extra damage taken', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos.z = RING_HALF - 0.2;
    state.opponent.pos.z = state.player.pos.z - 1.8;
    step(state);
    expect(state.player.onRopes).toBe(true);
    advance(state, 0.3, input({ forward: -1 }));
    expect(state.player.pos.z).toBeCloseTo(RING_HALF - 0.2, 5);

    const hit = hits([...step(state, IDLE_BOXER_INPUT, input({ lead: true })), ...advance(state, 0.2)])[0];
    expect(hit?.onRopes).toBe(true);
    expect(hit?.damage).toBe(Math.round(PUNCH_SPEC.jab.damage * 1.15));
  });

  it('dazes a fighter after three quick clean hits and blocks parries while dazed', () => {
    const state = placed(1.4);
    const events = advance(state, 1.1, IDLE_BOXER_INPUT, input({ lead: true }));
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
    step(state, IDLE_BOXER_INPUT, input({ lead: true }));
    advance(state, 0.2);
    expect(state.phase).toBe('knockdown');
    expect(state.knockdown?.who).toBe('player');
    return state;
  }

  it('lets the player mash back up with less HP than before the 55% heal', () => {
    const state = knockPlayerDown('bout');
    let rose: BoxingEvent | undefined;
    for (let i = 0; i < 120 && !rose; i++) {
      rose = step(state, input({ lead: i % 2 === 0 })).find((e) => e.kind === 'getup');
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
    advance(ahead, 2 * GAUNTLET_ROUND_TIME + ROUND_BREAK_TIME + 0.2);
    expect(ahead.phase).toBe('next-challenger');

    const behind = createStreetBoxingState('gauntlet');
    behind.boutOpponentPoints = 60;
    advance(behind, 2 * GAUNTLET_ROUND_TIME + ROUND_BREAK_TIME + 0.2);
    expect(behind.over).toBe(true);
    expect(behind.winReason).toBe('time-loss');
  });

  it('auto-picks a perk when the choice times out', () => {
    const state = placed(1.4, 'gauntlet');
    state.opponent.hp = 5;
    step(state, input({ lead: true }));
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

describe('street-boxing two-hand controls', () => {
  it('throws a jab with the lead hand and a straight with the rear hand', () => {
    const lead = placed(1.6);
    step(lead, input({ lead: true }));
    expect(lead.player.attack).toMatchObject({ kind: 'jab', hand: 'lead' });
    const rear = placed(1.6);
    step(rear, input({ rear: true }));
    expect(rear.player.attack).toMatchObject({ kind: 'straight', hand: 'rear' });
  });

  it('turns either hand into a hook from opposite sides while the hook modifier is held', () => {
    const lead = placed(1.6);
    step(lead, input({ hookMod: true, lead: true }));
    const rear = placed(1.6);
    step(rear, input({ hookMod: true, rear: true }));
    expect(lead.player.attack).toMatchObject({ kind: 'hook', hand: 'lead' });
    expect(rear.player.attack).toMatchObject({ kind: 'hook', hand: 'rear' });
    expect(lead.player.attack?.side).toBe(-(rear.player.attack?.side ?? 0));
  });

  it('mirrors hook sides between the two fighters, who face each other', () => {
    expect(handSide({ facing: -1 }, 'lead')).toBe(-handSide({ facing: 1 }, 'lead'));
  });

  it('throws a lead uppercut that is quicker and lighter than the rear one', () => {
    const lead = placed(1.4);
    const rear = placed(1.4);
    step(lead, input({ guardHeld: true, lead: true }));
    step(rear, input({ guardHeld: true, rear: true }));
    expect(lead.player.attack).toMatchObject({ kind: 'uppercut', hand: 'lead' });
    expect(lead.player.attack!.windupTime).toBeLessThan(rear.player.attack!.windupTime);
    const leadHit = hits(advance(lead, 0.4))[0];
    const rearHit = hits(advance(rear, 0.4))[0];
    expect(leadHit?.damage).toBe(Math.round(PUNCH_SPEC.uppercut.damage * LEAD_POWER_PUNCH.damageMult));
    expect(rearHit?.damage).toBe(PUNCH_SPEC.uppercut.damage);
  });

  it('cancels a lead hook into a rear hook and counts it as a combo', () => {
    const state = placed(1.6);
    step(state, input({ hookMod: true, lead: true }));
    advance(state, 0.3);
    step(state, input({ hookMod: true, rear: true }));
    expect(state.player.attack).toMatchObject({ kind: 'hook', hand: 'rear' });
    const rearHook = hits(advance(state, 0.35)).find((h) => h.punch === 'hook');
    expect(rearHook?.combo).toBe(2);
  });
});

describe('street-boxing body shots', () => {
  it('lands a body shot for less HP but drains stamina and max stamina', () => {
    const state = placed(1.6);
    state.opponent.stamina = 80;
    step(state, input({ bodyMod: true, rear: true }));
    expect(state.player.attack).toMatchObject({ kind: 'straight', target: 'body' });
    const hit = hits(advance(state, 0.4))[0];
    const base = PUNCH_SPEC.straight.damage;
    expect(hit?.target).toBe('body');
    expect(hit?.damage).toBe(Math.round(base * BODY_DAMAGE_MULT));
    expect(hit?.staminaDrain).toBe(Math.round(base * BODY_STAMINA_DRAIN_MULT));
    expect(state.opponent.maxStamina).toBeCloseTo(MAX_STAMINA - base * BODY_MAX_STAMINA_LOSS_MULT, 5);
    expect(state.opponent.stamina).toBeLessThan(80 - Math.round(base * BODY_STAMINA_DRAIN_MULT) + 10);
  });

  it('goes under a high guard and is stopped by a low guard', () => {
    const high = placed(1.6);
    advance(high, 0.3, IDLE_BOXER_INPUT, input({ guardHeld: true }));
    step(high, input({ bodyMod: true, lead: true }), input({ guardHeld: true }));
    const highEvents = advance(high, 0.3, IDLE_BOXER_INPUT, input({ guardHeld: true }));
    expect(hits(highEvents).some((h) => h.target === 'body')).toBe(true);

    const low = placed(1.6);
    advance(low, 0.3, IDLE_BOXER_INPUT, input({ guardHeld: true, bodyMod: true }));
    expect(low.opponent.guardLow).toBe(true);
    step(low, input({ bodyMod: true, lead: true }), input({ guardHeld: true, bodyMod: true }));
    const lowEvents = advance(low, 0.3, IDLE_BOXER_INPUT, input({ guardHeld: true, bodyMod: true }));
    expect(lowEvents.some((e) => e.kind === 'block' && e.target === 'body')).toBe(true);
    expect(hits(lowEvents)).toHaveLength(0);
  });

  it('leaves the head open while guarding low', () => {
    const state = placed(1.6);
    advance(state, 0.3, IDLE_BOXER_INPUT, input({ guardHeld: true, bodyMod: true }));
    step(state, input({ lead: true }), input({ guardHeld: true, bodyMod: true }));
    const events = advance(state, 0.3, IDLE_BOXER_INPUT, input({ guardHeld: true, bodyMod: true }));
    expect(hits(events).some((h) => h.target === 'head')).toBe(true);
  });

  it('never takes max stamina below the floor, and regen stops at the lowered max', () => {
    const state = placed(1.6);
    state.opponent.maxStamina = MIN_MAX_STAMINA + 1;
    state.opponent.stamina = 0;
    step(state, input({ bodyMod: true, guardHeld: true, rear: true })); // body uppercut
    advance(state, 0.6);
    expect(state.opponent.maxStamina).toBe(MIN_MAX_STAMINA);
    advance(state, 6);
    expect(state.opponent.stamina).toBeCloseTo(MIN_MAX_STAMINA, 5);
  });

  it('restores the player\'s max stamina for each new gauntlet challenger', () => {
    const state = createStreetBoxingState('gauntlet');
    state.player.maxStamina = 60;
    state.phase = 'perk-choice';
    state.perkOffer = ['iron-chin'];
    choosePerk(state, 0);
    expect(state.player.maxStamina).toBe(MAX_STAMINA);
    expect(state.player.stamina).toBe(MAX_STAMINA);
  });
});

describe('street-boxing chains & guard feedback', () => {
  it('chains a jab into a hook by slipping during early recovery', () => {
    const state = placed(1.6);
    step(state, input({ lead: true }));
    advance(state, 0.24);
    step(state, input({ slip: 1, lead: true }));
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
