import { starLine } from '../../ui/stars';
import { roundTime } from './match';
import { cardText, decisionText } from './judges';
import {
  HP_REGEN_DELAY,
  GAUNTLET_CHALLENGERS,
  MAX_STAMINA,
  PERKS,
  TIRED_STAMINA,
  currentChallengerLabel,
  streetBoxingScore,
  streetBoxingStars,
  type StreetBoxingState,
} from './sim';

/** HUD status lines, combat cues and the result screen text for Street Boxing. */

function barText(cur: number, max: number): string {
  return `${Math.ceil(cur)}/${max}`;
}

/** HP plus the damage ceiling once it has dropped, e.g. "62/100 (max 84)". */
function hpText(f: StreetBoxingState['player']): string {
  const ceiling = Math.ceil(f.hpCeiling);
  return ceiling < f.maxHp ? `${barText(f.hp, f.maxHp)} (max ${ceiling})` : barText(f.hp, f.maxHp);
}


export function roundBanner(state: StreetBoxingState): string | null {
  if (state.over) return null;
  if (state.phase === 'round-break') return `END OF ROUND ${state.round}`;
  if (state.phase !== 'fighting' || roundTime(state) - state.timeLeft >= 1.2) return null;
  return state.round === state.maxRounds ? 'FINAL ROUND' : `ROUND ${state.round}`;
}

function combatCue(state: StreetBoxingState): string {
  const me = state.player;
  const opp = state.opponent;
  const kd = state.knockdown;
  if (state.over) return state.won ? 'Panalo! Fight over.' : 'Fight over.';
  if (state.phase === 'knockdown' && kd) {
    return kd.who === 'player'
      ? `COUNT ${kd.lastCount}! MASH J / K / Space to get up! (${Math.min(kd.mashes, kd.required)}/${kd.required})`
      : `${state.challenger.name} is down! Count ${kd.lastCount}...`;
  }
  if (state.phase === 'round-break') {
    const card = state.cards[state.cards.length - 1];
    return card ? `Round ${state.round} cards: ${cardText(card)} (you first) — next bell soon!` : `Round ${state.round} complete!`;
  }
  if (state.phase === 'next-challenger') {
    return state.decision ? `Won on the cards! ${decisionText(state.decision)} · Next fighter entering...` : 'Challenger KO! Next fighter entering...';
  }
  if (state.phase === 'perk-choice') {
    const offer = state.perkOffer.map((p, i) => `${i + 1}: ${PERKS[p].label} (${PERKS[p].hint})`).join(' · ');
    return `Pick a perk — ${offer} · auto in ${Math.ceil(state.phaseTimer)}s`;
  }
  if (me.dazeTimer > 0) return 'DAZED! Back off and guard!';
  if (opp.dazeTimer > 0) return 'Opponent DAZED! Step in — Guard + punch for an Uppercut!';
  if (opp.staggerTimer > 0) return 'Opponent STAGGERED! Land a Straight!';
  if (me.counterTimer > 0) return 'COUNTER READY! Strike now!';
  if (opp.attack?.phase === 'charge') return 'HAYMAKER loading! Jab to break it, guard, or get out of range!';
  if (me.attack?.phase === 'charge') return `Charging a HAYMAKER — release ${me.attack.hand === 'lead' ? 'J' : 'K'} to throw!`;
  const incoming = opp.attack?.phase === 'windup' ? opp.attack : null;
  if (incoming?.target === 'body') {
    return incoming.kind === 'uppercut'
      ? 'Incoming BODY UPPERCUT! Guard low (Space + Ctrl) or Parry!'
      : `Incoming BODY ${incoming.kind.toUpperCase()}! Guard low (Space + Ctrl), slip or Parry!`;
  }
  if (incoming) {
    switch (incoming.kind) {
      case 'straight':
        return 'Incoming STRAIGHT! Double-tap W/S to slip or Parry!';
      case 'hook': {
        const awayKey = incoming.side < 0 ? 'S' : 'W';
        return `Incoming ${incoming.hand === 'lead' ? 'LEAD' : 'REAR'} HOOK! Double-tap ${awayKey} to slip or Parry!`;
      }
      case 'uppercut':
        return 'Incoming UPPERCUT! Jab to interrupt or Parry — slipping won\'t save you!';
      default:
        return 'Incoming JAB! Parry or Guard!';
    }
  }
  if (me.onRopes) return 'On the ropes! Step in (D) or circle out (W/S).';
  if (me.guardHeldTime > 1.2) return 'Turtling invites Uppercuts — counter or move!';
  if (me.stamina < TIRED_STAMINA) return 'Tired! Weaker, slower punches — back off to recover.';
  if (me.hp < me.hpCeiling - 8 && me.sinceHit < HP_REGEN_DELAY) return 'Hurt! Avoid clean hits for a moment to recover HP.';
  if (opp.maxStamina < MAX_STAMINA * 0.8) return 'Body work is paying off — their stamina is shrinking!';
  return 'Hold Hook or Body with a punch. Guard + punch throws an uppercut.';
}

export function statusLines(state: StreetBoxingState, replaying = false): string[] {
  const modeLine =
    state.mode === 'gauntlet'
      ? `Bout ${state.challengerIndex + 1}/${GAUNTLET_CHALLENGERS.length} · Round ${state.round}/${state.maxRounds}: ${currentChallengerLabel(state.challenger)}`
      : `Round ${state.round}/${state.maxRounds} vs ${currentChallengerLabel(state.challenger)}`;
  const timeLine = `Time: ${Math.ceil(state.timeLeft)}s · Score: ${state.playerPoints}`;
  const combo = state.player.comboCount >= 2 && state.player.comboTimer > 0 ? ` · Combo x${state.player.comboCount}` : '';
  const hpLine = `You: HP ${hpText(state.player)} · Stam ${Math.round(state.player.stamina)}%${combo}`;
  const oppLine = `${state.challenger.name}: HP ${hpText(state.opponent)} · Knockdowns: ${state.opponent.knockdownsTaken}`;
  const cue = replaying ? 'REPLAY · J / K / Space / Enter to skip' : combatCue(state);
  return [modeLine, `${timeLine}  ${starLine(streetBoxingStars({ ...state, won: true }))}`, hpLine, oppLine, cue];
}

export function resultFor(state: StreetBoxingState): { headline: string; lines: string[] } {
  const score = streetBoxingScore(state);
  const punches = `Jabs ${state.jabsLanded} · Straights ${state.straightsLanded} · Hooks ${state.hooksLanded} · Uppercuts ${state.uppercutsLanded}`;
  const style = `Parries ${state.parries} · Slip Counters ${state.slipCounters} · Best Combo ${state.bestCombo}`;
  if (state.mode === 'gauntlet') {
    const lostOnCards = state.winReason === 'time-loss';
    const headline = state.won
      ? 'Barangay Champion! (Gauntlet Cleared!)'
      : `${lostOnCards ? 'Lost on the Cards' : 'Knocked Out'} on Bout ${state.challengerIndex + 1}`;
    const perks = state.perks.length > 0 ? state.perks.map((p) => PERKS[p].label).join(', ') : 'none';
    const lines = [`Challengers defeated: ${state.challengersDefeated} / ${GAUNTLET_CHALLENGERS.length} · Perks: ${perks}`, punches, `${style} · Score: ${score}`];
    if (lostOnCards && state.decision) lines.unshift(`Judges: ${decisionText(state.decision)} (you first)`);
    return { headline, lines };
  }

  let headline = 'Defeated!';
  if (state.won) {
    if (state.winReason === 'ko') headline = 'Panalo by KO!';
    else if (state.winReason === 'tko') headline = 'Panalo by TKO!';
    else headline = 'Panalo by Decision!';
  } else if (state.winReason === 'time-loss') {
    headline = 'Lost by Decision';
  } else if (state.winReason === 'draw') {
    headline = 'Draw!';
  }
  if (state.decision && state.decision.kind !== 'draw') {
    headline = `${headline.replace('!', '')} · ${state.decision.kind[0].toUpperCase()}${state.decision.kind.slice(1)}`;
  }
  const lines = [`Bout Points: You ${state.playerPoints} — ${state.challenger.name} ${state.opponentPoints} · Knockdowns ${state.knockdownsScored}`, punches, `${style} · Score: ${score}`];
  if (state.decision) lines.unshift(`Judges: ${decisionText(state.decision)} (you first)`);
  return { headline, lines };
}
