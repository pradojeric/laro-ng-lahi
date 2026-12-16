import { distance } from '../../core/vec2';
import { movePair, resolveRingBounds } from './footwork';
import { stepAttack } from './combat';
import { stepHealthRegen } from './damage';
import { applyFighterInputs, createFighter, resetFighterForRound, stepFighterTimers } from './fighter';
import { choosePerk, defeatChallenger, offerPerks } from './gauntlet';
import { closeRound, decide, freshRoundStats, noteRingControl, startJudgedRound } from './judges';
import { stepKnockdown } from './knockdown';
import { BOUT_OPPONENT, GAUNTLET_CHALLENGERS } from './roster';
import {
  BOUT_ROUNDS,
  BOUT_ROUND_TIME,
  GAUNTLET_ROUNDS,
  GAUNTLET_ROUND_TIME,
  MAX_HP,
  ROUND_BREAK_TIME,
  ROUND_CEILING_HEAL,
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
    // Rounds per fight: the bout, or each gauntlet challenger.
    maxRounds: mode === 'bout' ? BOUT_ROUNDS : GAUNTLET_ROUNDS,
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
    roundStats: { player: freshRoundStats(0), opponent: freshRoundStats(0) },
    cards: [],
    decision: null,
    won: false,
    winReason: null,
    over: false,
  };
}

export function fighterDistance(state: StreetBoxingState): number {
  return distance(state.player.pos, state.opponent.pos);
}

export function roundTime(state: StreetBoxingState): number {
  return state.mode === 'bout' ? BOUT_ROUND_TIME : GAUNTLET_ROUND_TIME;
}

/** The bell: score the round on the judges' cards, then a round break or, after the last round, the decision. */
function resolveTimeUp(state: StreetBoxingState, events: BoxingEvent[]): void {
  const card = closeRound(state);
  if (state.round < state.maxRounds) {
    state.phase = 'round-break';
    state.phaseTimer = ROUND_BREAK_TIME;
    events.push({ kind: 'round-end', round: state.round, nextRound: state.round + 1, card });
    return;
  }

  const decision = decide(state.cards);
  state.decision = decision;
  events.push({ kind: 'decision', card, decision });
  if (state.mode === 'gauntlet') {
    // Barangay rules: a draw goes to the local fighter, so only losing on the cards ends the run.
    if (decision.winner !== 'opponent') {
      defeatChallenger(state, events, true);
      return;
    }
    state.phase = 'over';
    state.over = true;
    state.won = false;
    state.winReason = 'time-loss';
    return;
  }
  state.phase = 'over';
  state.over = true;
  state.won = decision.winner === 'player';
  state.winReason = decision.winner === null ? 'draw' : state.won ? 'decision' : 'time-loss';
}

function stepTransition(state: StreetBoxingState, dt: number, events: BoxingEvent[]): void {
  state.phaseTimer -= dt;
  if (state.phaseTimer > 0) return;
  if (state.phase === 'round-break') {
    state.round += 1;
    state.timeLeft = roundTime(state);
    resetFighterForRound(state.player, ROUND_HEAL, ROUND_CEILING_HEAL, true);
    resetFighterForRound(state.opponent, ROUND_HEAL, ROUND_CEILING_HEAL, true);
    startJudgedRound(state);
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
  stepHealthRegen(state.player, dt);
  stepHealthRegen(state.opponent, dt);

  applyFighterInputs(state.player, playerInput, dt, events);
  applyFighterInputs(state.opponent, opponentInput, dt, events);
  movePair(state.player, state.opponent, playerInput.circle, opponentInput.circle, dt);
  resolveRingBounds(state.player, state.opponent);

  stepAttack(state, state.player, state.opponent, dt, events);
  if (state.phase === 'fighting') stepAttack(state, state.opponent, state.player, dt, events);
  resolveRingBounds(state.player, state.opponent);
  if (state.phase === 'fighting') noteRingControl(state, dt);

  if (state.phase === 'fighting' && state.timeLeft <= 0) resolveTimeUp(state, events);
  return events;
}
