import type {
  Decision,
  DecisionKind,
  FighterId,
  FighterState,
  PunchKind,
  RoundCard,
  RoundStats,
  StreetBoxingState,
  Target,
} from './types';

/**
 * Judges' scorecards. Each round, three judges score it 10-9 to the fighter they had ahead,
 * 10-10 when it was too close to call, and take a point more off for each knockdown suffered.
 * Each judge leans on something different: fight points (which already count clean hits,
 * counters and combos), power punches, or ring control.
 */

interface JudgeLean {
  points: number;
  /** Weight per clean power hit. */
  power: number;
  /** Weight per second of ring control. */
  control: number;
}

export const JUDGES: readonly JudgeLean[] = [
  { points: 1, power: 10, control: 3 },
  { points: 0.9, power: 22, control: 2 },
  { points: 0.9, power: 10, control: 9 },
];

/** A round closer than this fraction (of the higher tally) is scored even. */
export const EVEN_ROUND_MARGIN = 0.05;
/** Tallies below this are treated as this, so a quiet round with one jab isn't a clear win. */
const MIN_TALLY = 40;
const LOWEST_ROUND_SCORE = 7;

export function freshRoundStats(pointsAtStart: number): RoundStats {
  return { cleanHits: 0, powerHits: 0, bodyHits: 0, control: 0, pointsAtStart };
}

/** Points scored in the current fight: the whole bout, or the current gauntlet challenger. */
export function fightPoints(state: StreetBoxingState, who: FighterId): number {
  if (state.mode === 'gauntlet') return who === 'player' ? state.boutPlayerPoints : state.boutOpponentPoints;
  return who === 'player' ? state.playerPoints : state.opponentPoints;
}

/** Starts a fresh round on the judges' sheets. */
export function startJudgedRound(state: StreetBoxingState): void {
  state.roundStats = {
    player: freshRoundStats(fightPoints(state, 'player')),
    opponent: freshRoundStats(fightPoints(state, 'opponent')),
  };
}

/** Starts a new fight: empty cards, no decision. */
export function startJudgedFight(state: StreetBoxingState): void {
  state.cards = [];
  state.decision = null;
  startJudgedRound(state);
}

export function noteCleanHit(state: StreetBoxingState, attacker: FighterId, punch: PunchKind, target: Target, power: boolean): void {
  const s = state.roundStats[attacker];
  s.cleanHits += 1;
  if (power || punch !== 'jab') s.powerHits += 1;
  if (target === 'body') s.bodyHits += 1;
}

/** Ring control: pressing forward, or pinning the other fighter on the ropes. */
export function noteRingControl(state: StreetBoxingState, dt: number): void {
  const pair: [FighterState, FighterState][] = [
    [state.player, state.opponent],
    [state.opponent, state.player],
  ];
  for (const [f, other] of pair) {
    if (f.moveDir > 0.1 || other.onRopes) state.roundStats[f.id].control += dt;
  }
}

function tally(state: StreetBoxingState, who: FighterId, judge: JudgeLean): number {
  const s = state.roundStats[who];
  const points = fightPoints(state, who) - s.pointsAtStart;
  return points * judge.points + s.powerHits * judge.power + s.control * judge.control;
}

/** One judge's score for the round: [player, opponent]. */
export function scoreRound(state: StreetBoxingState, judge: JudgeLean): [number, number] {
  const p = tally(state, 'player', judge);
  const o = tally(state, 'opponent', judge);
  const even = Math.abs(p - o) <= EVEN_ROUND_MARGIN * Math.max(p, o, MIN_TALLY);
  let ps = 10 - (even || p > o ? 0 : 1) - state.player.roundKnockdowns;
  let os = 10 - (even || o > p ? 0 : 1) - state.opponent.roundKnockdowns;
  // The better of the two is always a 10.
  const lift = 10 - Math.max(ps, os);
  ps = Math.max(LOWEST_ROUND_SCORE, ps + lift);
  os = Math.max(LOWEST_ROUND_SCORE, os + lift);
  return [ps, os];
}

/** Scores the round that just ended on all three cards and records it. */
export function closeRound(state: StreetBoxingState): RoundCard {
  const card: RoundCard = { round: state.round, scores: JUDGES.map((j) => scoreRound(state, j)) };
  state.cards.push(card);
  return card;
}

/** Reads the cards: unanimous, split, majority or draw. */
export function decide(cards: RoundCard[]): Decision {
  const totals: [number, number][] = JUDGES.map((_, j) => {
    let p = 0;
    let o = 0;
    for (const c of cards) {
      p += c.scores[j][0];
      o += c.scores[j][1];
    }
    return [p, o];
  });
  const forPlayer = totals.filter(([p, o]) => p > o).length;
  const forOpponent = totals.filter(([p, o]) => o > p).length;
  const draws = totals.length - forPlayer - forOpponent;

  let kind: DecisionKind = 'draw';
  let winner: FighterId | null = null;
  const lead = Math.max(forPlayer, forOpponent);
  if (lead >= 2) {
    winner = forPlayer > forOpponent ? 'player' : 'opponent';
    const other = winner === 'player' ? forOpponent : forPlayer;
    kind = lead === totals.length ? 'unanimous' : other > 0 ? 'split' : draws > 0 ? 'majority' : 'unanimous';
  }
  return { kind, winner, totals };
}

/** "10-9" style text of one card, e.g. "10-9 · 10-9 · 10-10". */
export function cardText(card: RoundCard): string {
  return card.scores.map(([p, o]) => `${p}-${o}`).join(' · ');
}

/** e.g. "Unanimous decision · 20-18, 20-18, 19-19". */
export function decisionText(decision: Decision): string {
  const totals = decision.totals.map(([p, o]) => `${p}-${o}`).join(', ');
  const kind = decision.kind === 'draw' ? 'Draw' : `${decision.kind[0].toUpperCase()}${decision.kind.slice(1)} decision`;
  return `${kind} · ${totals}`;
}
