import { advanceAlong } from './footwork';
import { getUpHp } from './damage';
import { defeatChallenger } from './gauntlet';
import { addPoints } from './scoring';
import {
  AI_GETUP_TIMES,
  GETUP_HP,
  GETUP_MASHES,
  KNOCKDOWNS_FOR_TKO,
  KNOCKDOWN_COUNT_TIME,
  KNOCKDOWN_MIN_DOWN,
  ROUND_KNOCKDOWNS_FOR_TKO,
  START_OFFSET,
  type BoxerInput,
  type BoxingEvent,
  type FighterState,
  type StreetBoxingState,
} from './types';

function tierIndex(f: FighterState): number {
  return Math.min(f.knockdownsTaken, 3) - 1;
}

function endsFight(state: StreetBoxingState, defender: FighterState): boolean {
  // Gauntlet challengers stay down for good; the player may rise until the 3rd knockdown of the run.
  if (state.mode === 'gauntlet') return defender.id === 'opponent' || defender.knockdownsTaken >= KNOCKDOWNS_FOR_TKO;
  return defender.knockdownsTaken >= KNOCKDOWNS_FOR_TKO || defender.roundKnockdowns >= ROUND_KNOCKDOWNS_FOR_TKO;
}

function finishFight(state: StreetBoxingState, loser: FighterState, reason: 'ko' | 'tko', events: BoxingEvent[]): void {
  if (loser.id === 'player') {
    state.phase = 'over';
    state.over = true;
    state.won = false;
    state.winReason = 'defeated';
    return;
  }
  if (state.mode === 'gauntlet') {
    defeatChallenger(state, events);
    return;
  }
  state.phase = 'over';
  state.over = true;
  state.won = true;
  state.winReason = reason;
}

export function handleKnockdown(
  state: StreetBoxingState,
  attacker: FighterState,
  defender: FighterState,
  events: BoxingEvent[],
  flash = false,
): void {
  defender.down = true;
  defender.attack = null;
  defender.buffered = null;
  defender.guarding = false;
  defender.slipTimer = 0;
  defender.slipDir = 0;
  defender.dazeTimer = 0;
  advanceAlong(defender, attacker, -0.75);
  defender.knockdownsTaken += 1;
  defender.roundKnockdowns += 1;
  addPoints(state, attacker.id, 150);
  if (attacker.id === 'player') state.knockdownsScored += 1;

  const ko = endsFight(state, defender);
  events.push({ kind: 'knockdown', defender: defender.id, attacker: attacker.id, ko, flash });
  if (ko) {
    finishFight(state, defender, defender.knockdownsTaken >= KNOCKDOWNS_FOR_TKO ? 'tko' : 'ko', events);
    return;
  }

  const tier = tierIndex(defender);
  state.phase = 'knockdown';
  state.knockdown = {
    who: defender.id,
    elapsed: 0,
    mashes: 0,
    required: GETUP_MASHES[tier],
    aiGetUpAt: AI_GETUP_TIMES[tier],
    lastCount: 0,
  };
}

function getUp(state: StreetBoxingState, downed: FighterState, hpFrac: number, events: BoxingEvent[]): void {
  downed.down = false;
  downed.hp = getUpHp(downed, hpFrac);
  downed.sinceHit = 0;
  downed.stamina = downed.maxStamina;
  for (const f of [state.player, state.opponent]) {
    f.pos = { x: 0, z: f.id === 'player' ? START_OFFSET : -START_OFFSET };
    f.attack = null;
    f.buffered = null;
    f.slipTimer = 0;
    f.slipDir = 0;
    f.staggerTimer = 0;
    f.parryTimer = 0;
  }
  state.knockdown = null;
  state.phase = 'fighting';
  events.push({ kind: 'getup', fighter: downed.id, hp: downed.hp });
  events.push({ kind: 'bell' });
}

/**
 * Referee's count. The downed player mashes any punch/guard input to rise (earlier = more HP);
 * the AI rises on a schedule that slows with each knockdown. Reaching the 10-count is a KO.
 */
export function stepKnockdown(state: StreetBoxingState, playerInput: BoxerInput, dt: number, events: BoxingEvent[]): void {
  const kd = state.knockdown;
  if (!kd) return;
  const downed = kd.who === 'player' ? state.player : state.opponent;
  kd.elapsed += dt;

  const count = Math.min(10, Math.floor((kd.elapsed / KNOCKDOWN_COUNT_TIME) * 10) + 1);
  if (count !== kd.lastCount) {
    kd.lastCount = count;
    events.push({ kind: 'count', fighter: kd.who, count });
  }

  const baseHp = GETUP_HP[tierIndex(downed)];
  if (kd.who === 'player') {
    const guardEdge = playerInput.guardHeld && !downed.wasGuardHeld;
    downed.wasGuardHeld = playerInput.guardHeld;
    if (playerInput.lead || playerInput.rear || guardEdge) kd.mashes += 1;
    if (kd.mashes >= kd.required && kd.elapsed >= KNOCKDOWN_MIN_DOWN) {
      getUp(state, downed, baseHp * (1 - 0.4 * Math.min(1, kd.elapsed / KNOCKDOWN_COUNT_TIME)), events);
      return;
    }
  } else if (kd.elapsed >= kd.aiGetUpAt) {
    getUp(state, downed, baseHp, events);
    return;
  }

  if (kd.elapsed >= KNOCKDOWN_COUNT_TIME) {
    state.knockdown = null;
    finishFight(state, downed, 'ko', events);
  }
}
