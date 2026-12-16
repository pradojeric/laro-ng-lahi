import { stepAttack } from './combat';
import { applyFighterInputs, createFighter, resetFighterForRound, resolveRingBounds, stepFighterTimers } from './fighter';
import { choosePerk, defeatChallenger, offerPerks } from './gauntlet';
import { stepKnockdown } from './knockdown';
import { BOUT_OPPONENT, GAUNTLET_CHALLENGERS } from './roster';
import {
  BOUT_ROUNDS,
  BOUT_ROUND_TIME,
  GAUNTLET_ROUND_TIME,
  MAX_HP,
  MIN_SPACING,
  ROUND_BREAK_TIME,
  ROUND_HEAL,
  type BoxerInput,
  type BoxingEvent,
  type BoxingMode,
  type StreetBoxingState,
} from './types';

export function createStreetBoxingState(mode: BoxingMode): StreetBoxingState {
  const challenger = mode === 'gauntlet' ? GAUNTLET_CHALLENGERS[0] : BOUT_OPPONENT;
  return {
    mode,
    phase: 'fighting',
    phaseTimer: 0,
    round: 1,
    maxRounds: mode === 'bout' ? BOUT_ROUNDS : GAUNTLET_CHALLENGERS.length,
    timeLeft: mode === 'bout' ? BOUT_ROUND_TIME : GAUNTLET_ROUND_TIME,
    challengerIndex: 0,
    challenger,
    player: createFighter('player', MAX_HP),
    opponent: createFighter('opponent', challenger.maxHp),
    knockdown: null,
    playerPoints: 0,
    opponentPoints: 0,
    boutPlayerPoints: 0,
    boutOpponentPoints: 0,
    jabsLanded: 0,
    straightsLanded: 0,
    hooksLanded: 0,
    uppercutsLanded: 0,
    bestCombo: 0,
    parries: 0,
    slipCounters: 0,
    guardBreaks: 0,
    knockdownsScored: 0,
    challengersDefeated: 0,
    perks: [],
    perkOffer: [],
    rngSeed: 0x5eed,
    won: false,
    winReason: null,
    over: false,
  };
}

export function fighterDistance(state: StreetBoxingState): number {
  return Math.abs(state.player.pos - state.opponent.pos);
}

function resolveTimeUp(state: StreetBoxingState, events: BoxingEvent[]): void {
  if (state.mode === 'gauntlet') {
    // Decided by points scored in this bout, so running the clock behind a guard doesn't win.
    if (state.boutPlayerPoints >= state.boutOpponentPoints) {
      defeatChallenger(state, events);
    } else {
      state.phase = 'over';
      state.over = true;
      state.won = false;
      state.winReason = 'time-loss';
    }
    return;
  }

  if (state.round < state.maxRounds) {
    state.phase = 'round-break';
    state.phaseTimer = ROUND_BREAK_TIME;
    events.push({ kind: 'round-end', round: state.round, nextRound: state.round + 1 });
    return;
  }

  const won =
    state.playerPoints > state.opponentPoints ||
    (state.playerPoints === state.opponentPoints && state.player.hp >= state.opponent.hp);
  state.phase = 'over';
  state.over = true;
  state.won = won;
  state.winReason = won ? 'decision' : 'time-loss';
}

function stepTransition(state: StreetBoxingState, dt: number, events: BoxingEvent[]): void {
  state.phaseTimer -= dt;
  if (state.phaseTimer > 0) return;
  if (state.phase === 'round-break') {
    state.round += 1;
    state.timeLeft = BOUT_ROUND_TIME;
    resetFighterForRound(state.player, ROUND_HEAL, true);
    resetFighterForRound(state.opponent, ROUND_HEAL, true);
    state.phase = 'fighting';
    events.push({ kind: 'bell' });
  } else if (state.phase === 'next-challenger') {
    offerPerks(state, events);
  } else if (state.phase === 'perk-choice') {
    events.push(...choosePerk(state, 0));
  }
}

export function stepStreetBoxing(state: StreetBoxingState, playerInput: BoxerInput, opponentInput: BoxerInput, dt: number): BoxingEvent[] {
  const events: BoxingEvent[] = [];
  if (state.over) return events;

  if (state.phase === 'knockdown') {
    stepKnockdown(state, playerInput, dt, events);
    return events;
  }
  if (state.phase !== 'fighting') {
    stepTransition(state, dt, events);
    return events;
  }

  state.timeLeft = Math.max(0, state.timeLeft - dt);

  stepFighterTimers(state.player, dt, events);
  stepFighterTimers(state.opponent, dt, events);

  applyFighterInputs(state.player, playerInput, dt, events);
  applyFighterInputs(state.opponent, opponentInput, dt, events);
  resolveRingBounds(state.player, state.opponent, MIN_SPACING);

  stepAttack(state, state.player, state.opponent, dt, events);
  if (state.phase === 'fighting') stepAttack(state, state.opponent, state.player, dt, events);
  resolveRingBounds(state.player, state.opponent, MIN_SPACING);

  if (state.phase === 'fighting' && state.timeLeft <= 0) resolveTimeUp(state, events);
  return events;
}
