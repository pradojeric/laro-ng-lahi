import { createFighter, resetFighterForRound } from './fighter';
import { GAUNTLET_CHALLENGERS, PERK_IDS, challengerLabel } from './roster';
import {
  GAUNTLET_HEAL,
  GAUNTLET_ROUND_TIME,
  NEXT_CHALLENGER_TIME,
  PERK_CHOICE_TIME,
  type BoxingEvent,
  type PerkId,
  type StreetBoxingState,
} from './types';

function rand(state: StreetBoxingState): number {
  state.rngSeed = (state.rngSeed * 1664525 + 1013904223) >>> 0;
  return state.rngSeed / 0x100000000;
}

/** Current challenger is beaten: finish the run or announce the next fighter. */
export function defeatChallenger(state: StreetBoxingState, events: BoxingEvent[]): void {
  state.challengersDefeated += 1;
  const nextIdx = state.challengerIndex + 1;
  if (nextIdx >= GAUNTLET_CHALLENGERS.length) {
    state.phase = 'over';
    state.over = true;
    state.won = true;
    state.winReason = 'gauntlet-clear';
    return;
  }
  state.phase = 'next-challenger';
  state.phaseTimer = NEXT_CHALLENGER_TIME;
  events.push({ kind: 'challenger-defeated', challengerIndex: state.challengerIndex, nextName: challengerLabel(GAUNTLET_CHALLENGERS[nextIdx]) });
}

/** Draws up to 3 perks the player does not own yet and opens the choice. */
export function offerPerks(state: StreetBoxingState, events: BoxingEvent[]): void {
  const pool = PERK_IDS.filter((p) => !state.perks.includes(p));
  const offer: PerkId[] = [];
  while (offer.length < 3 && pool.length > 0) {
    offer.push(pool.splice(Math.floor(rand(state) * pool.length), 1)[0]);
  }
  if (offer.length === 0) {
    startNextChallenger(state, events);
    return;
  }
  state.perkOffer = offer;
  state.phase = 'perk-choice';
  state.phaseTimer = PERK_CHOICE_TIME;
  events.push({ kind: 'perk-offer', perks: offer });
}

function applyPerk(state: StreetBoxingState, perk: PerkId): void {
  const p = state.player;
  switch (perk) {
    case 'iron-chin':
      p.maxHp += 20;
      p.hp += 20;
      break;
    case 'quick-hands':
      p.windupMult *= 0.88;
      break;
    case 'second-wind':
      p.regenMult *= 1.3;
      break;
    case 'counter-puncher':
      p.counterBonus += 0.25;
      break;
    case 'thick-gloves':
      p.chipMult *= 0.5;
      break;
    case 'hometown-crowd':
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.15));
      break;
  }
}

/** Picks offered perk `index` (out-of-range picks the first) and rings in the next challenger. */
export function choosePerk(state: StreetBoxingState, index: number): BoxingEvent[] {
  const events: BoxingEvent[] = [];
  if (state.phase !== 'perk-choice' || state.perkOffer.length === 0) return events;
  const perk = state.perkOffer[index] ?? state.perkOffer[0];
  applyPerk(state, perk);
  state.perks.push(perk);
  state.perkOffer = [];
  events.push({ kind: 'perk-chosen', perk });
  startNextChallenger(state, events);
  return events;
}

export function startNextChallenger(state: StreetBoxingState, events: BoxingEvent[]): void {
  state.challengerIndex += 1;
  state.round = state.challengerIndex + 1;
  state.challenger = GAUNTLET_CHALLENGERS[state.challengerIndex];
  state.timeLeft = GAUNTLET_ROUND_TIME;
  state.boutPlayerPoints = 0;
  state.boutOpponentPoints = 0;
  resetFighterForRound(state.player, GAUNTLET_HEAL, true);
  state.opponent = createFighter('opponent', state.challenger.maxHp);
  state.phase = 'fighting';
  events.push({ kind: 'bell' });
}
