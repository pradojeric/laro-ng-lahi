import type { Stars } from '../../core/scoring';
import type { FighterId, StreetBoxingState } from './types';

export function addPoints(state: StreetBoxingState, who: FighterId, pts: number): void {
  if (who === 'player') {
    state.playerPoints += pts;
    state.boutPlayerPoints += pts;
  } else {
    state.opponentPoints += pts;
    state.boutOpponentPoints += pts;
  }
}

export function streetBoxingScore(state: StreetBoxingState): number {
  const hpBonus = state.won ? Math.round(state.player.hp * 4) : 0;
  const koBonus = state.winReason === 'ko' || state.winReason === 'tko' ? 250 : state.winReason === 'gauntlet-clear' ? 400 : 0;
  const gauntletBonus = state.mode === 'gauntlet' ? state.challengersDefeated * 180 : 0;
  return state.playerPoints + hpBonus + koBonus + gauntletBonus;
}

export function streetBoxingStars(state: StreetBoxingState): Stars {
  const score = streetBoxingScore(state);
  const style = state.parries + state.slipCounters;
  if (state.mode === 'gauntlet') {
    if (!state.won) return state.challengersDefeated >= 2 ? 1 : 0;
    if (score >= 4500 || (style >= 6 && state.player.knockdownsTaken === 0)) return 3;
    return 2;
  }
  if (!state.won) return 0;
  const koWin = state.winReason === 'ko' || state.winReason === 'tko';
  if (koWin && (score >= 1600 || (state.player.knockdownsTaken === 0 && style >= 3))) return 3;
  if (koWin || state.player.knockdownsTaken === 0 || score >= 1050) return 2;
  return 1;
}
