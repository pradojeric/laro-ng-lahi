import { describe, expect, it } from 'vitest';
import { JUDGES, closeRound, decide, scoreRound } from './judges';
import {
  BOUT_ROUND_TIME,
  GAUNTLET_ROUNDS,
  GAUNTLET_ROUND_TIME,
  IDLE_BOXER_INPUT,
  ROUND_BREAK_TIME,
  createStreetBoxingState,
  stepStreetBoxing,
  type BoxingEvent,
  type RoundCard,
  type StreetBoxingState,
} from './sim';

const DT = 1 / 60;

function advance(state: StreetBoxingState, seconds: number): BoxingEvent[] {
  const events: BoxingEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...stepStreetBoxing(state, IDLE_BOXER_INPUT, IDLE_BOXER_INPUT, DT));
  return events;
}

function card(...scores: [number, number][]): RoundCard {
  return { round: 1, scores };
}

describe('street-boxing judges: scoring a round', () => {
  it('scores a clear round 10-9 on every card', () => {
    const state = createStreetBoxingState('bout');
    state.playerPoints = 300;
    state.opponentPoints = 120;
    for (const judge of JUDGES) expect(scoreRound(state, judge)).toEqual([10, 9]);
  });

  it('scores a close round 10-10', () => {
    const state = createStreetBoxingState('bout');
    state.playerPoints = 200;
    state.opponentPoints = 195;
    for (const judge of JUDGES) expect(scoreRound(state, judge)).toEqual([10, 10]);
  });

  it('scores 10-8 when the loser of the round was knocked down', () => {
    const state = createStreetBoxingState('bout');
    state.playerPoints = 300;
    state.opponentPoints = 100;
    state.opponent.roundKnockdowns = 1;
    expect(scoreRound(state, JUDGES[0])).toEqual([10, 8]);
  });

  it('only counts points scored this round', () => {
    const state = createStreetBoxingState('bout');
    state.playerPoints = 400;
    state.roundStats.player.pointsAtStart = 400;
    state.opponentPoints = 150;
    expect(scoreRound(state, JUDGES[0])).toEqual([9, 10]);
  });

  it('lets judges disagree: power and ring control sway different cards', () => {
    const state = createStreetBoxingState('bout');
    state.playerPoints = 300; // busy, scoring jabs
    state.opponentPoints = 240;
    state.roundStats.opponent.powerHits = 4; // fewer, heavier shots
    const cards = JUDGES.map((j) => scoreRound(state, j));
    expect(cards[0]).toEqual([10, 9]);
    expect(cards[1]).toEqual([9, 10]);
  });
});

describe('street-boxing judges: decisions', () => {
  it('reads unanimous, split, majority and draw', () => {
    expect(decide([card([10, 9], [10, 9], [10, 9])])).toMatchObject({ kind: 'unanimous', winner: 'player' });
    expect(decide([card([10, 9], [9, 10], [10, 9])])).toMatchObject({ kind: 'split', winner: 'player' });
    expect(decide([card([9, 10], [10, 10], [9, 10])])).toMatchObject({ kind: 'majority', winner: 'opponent' });
    expect(decide([card([10, 9], [9, 10], [10, 10])])).toMatchObject({ kind: 'draw', winner: null });
    expect(decide([card([10, 10], [10, 10], [10, 9])])).toMatchObject({ kind: 'draw', winner: null });
  });

  it('totals every round on each card', () => {
    const d = decide([card([10, 9], [10, 9], [9, 10]), card([10, 8], [10, 8], [10, 9])]);
    expect(d.totals).toEqual([
      [20, 17],
      [20, 17],
      [19, 19],
    ]);
    expect(d).toMatchObject({ kind: 'majority', winner: 'player' });
  });

  it('records a card at each bell and decides the bout on them', () => {
    const state = createStreetBoxingState('bout');
    state.playerPoints = 250;
    const r1 = advance(state, BOUT_ROUND_TIME + 0.05);
    expect(r1.find((e) => e.kind === 'round-end')).toMatchObject({ card: { round: 1, scores: [[10, 9], [10, 9], [10, 9]] } });
    advance(state, ROUND_BREAK_TIME + 0.05);
    state.opponentPoints = 600; // opponent dominates rounds 2 and 3
    advance(state, BOUT_ROUND_TIME + ROUND_BREAK_TIME + 0.1);
    state.opponentPoints = 1000;
    const last = advance(state, BOUT_ROUND_TIME + 0.05);
    expect(state.cards).toHaveLength(3);
    expect(last.some((e) => e.kind === 'decision')).toBe(true);
    expect(state.over).toBe(true);
    expect(state.won).toBe(false);
    expect(state.winReason).toBe('time-loss');
    expect(state.decision).toMatchObject({ kind: 'unanimous', winner: 'opponent' });
  });

  it('calls an even bout a draw', () => {
    const state = createStreetBoxingState('bout');
    advance(state, 3 * BOUT_ROUND_TIME + 2 * ROUND_BREAK_TIME + 0.2);
    expect(state.over).toBe(true);
    expect(state.won).toBe(false);
    expect(state.winReason).toBe('draw');
    expect(state.decision?.kind).toBe('draw');
  });
});

describe('street-boxing gauntlet rounds', () => {
  it('gives each challenger a 2-round fight with a round break', () => {
    const state = createStreetBoxingState('gauntlet');
    expect(state.maxRounds).toBe(GAUNTLET_ROUNDS);
    advance(state, GAUNTLET_ROUND_TIME + 0.05);
    expect(state.phase).toBe('round-break');
    advance(state, ROUND_BREAK_TIME + 0.05);
    expect(state.round).toBe(2);
    expect(state.timeLeft).toBeGreaterThan(GAUNTLET_ROUND_TIME - 1);
  });

  it('advances on a cards win (or a draw) and starts the next fight with fresh cards', () => {
    const state = createStreetBoxingState('gauntlet');
    state.boutPlayerPoints = 200;
    const events = advance(state, 2 * GAUNTLET_ROUND_TIME + ROUND_BREAK_TIME + 0.2);
    expect(events.find((e) => e.kind === 'challenger-defeated')).toMatchObject({ byDecision: true });
    expect(state.phase).toBe('next-challenger');
    expect(state.decision?.winner).toBe('player');

    const draw = createStreetBoxingState('gauntlet');
    advance(draw, 2 * GAUNTLET_ROUND_TIME + ROUND_BREAK_TIME + 0.2);
    expect(draw.phase).toBe('next-challenger');
  });

  it('ends the run when the player loses on the cards', () => {
    const state = createStreetBoxingState('gauntlet');
    state.boutOpponentPoints = 200;
    advance(state, 2 * GAUNTLET_ROUND_TIME + ROUND_BREAK_TIME + 0.2);
    expect(state.over).toBe(true);
    expect(state.won).toBe(false);
    expect(state.winReason).toBe('time-loss');
  });

  it('restarts the round count and cards for the next challenger', () => {
    const state = createStreetBoxingState('gauntlet');
    state.boutPlayerPoints = 200;
    advance(state, 2 * GAUNTLET_ROUND_TIME + ROUND_BREAK_TIME + 0.2);
    advance(state, 20); // next-challenger intro, then the perk choice times out
    expect(state.challengerIndex).toBe(1);
    expect(state.round).toBe(1);
    expect(state.cards).toHaveLength(0);
    expect(state.decision).toBeNull();
  });

  it('scores the closing round with closeRound', () => {
    const state = createStreetBoxingState('gauntlet');
    state.boutOpponentPoints = 90;
    expect(closeRound(state).scores).toEqual([
      [9, 10],
      [9, 10],
      [9, 10],
    ]);
  });
});
