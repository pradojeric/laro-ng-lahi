import { describe, expect, it } from 'vitest';
import { isFlashKnockdown } from './damage';
import {
  KnockdownReplay,
  REPLAY_FOOTAGE,
  REPLAY_HOLD,
  REPLAY_LIVE_DELAY,
  REPLAY_SKIP_LOCKOUT,
  REPLAY_SPEED,
  replayState,
  type ReplayStep,
} from './replay';
import {
  FLASH_KO_HP_FRAC,
  IDLE_BOXER_INPUT,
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

/** Records `seconds` of a fight where the player marches forward, tagging each tick's pos in a fake hit event. */
function recordFight(replay: KnockdownReplay, seconds: number): StreetBoxingState {
  const state = createStreetBoxingState('bout');
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    state.player.pos.z -= 0.01;
    const events: BoxingEvent[] = [{ kind: 'slip', fighter: 'player', dir: 1 }];
    replay.record(state, events, DT);
  }
  return state;
}

function runUntilDone(replay: KnockdownReplay, frameDt: number): ReplayStep[] {
  const steps: ReplayStep[] = [];
  for (let i = 0; i < 2000; i++) {
    const s = replay.step(frameDt);
    steps.push(s);
    if (s.stage === 'done') break;
  }
  return steps;
}

describe('street-boxing knockdown replay', () => {
  it('keeps only the last REPLAY_FOOTAGE seconds', () => {
    const replay = new KnockdownReplay();
    const state = recordFight(replay, 4);
    expect(replay.start()).toBe(true);
    const playback = runUntilDone(replay, DT).filter((s) => s.stage === 'playback');
    const first = playback[0];
    const last = playback[playback.length - 1];
    if (first?.stage !== 'playback' || last?.stage !== 'playback') throw new Error('no playback');
    // First frame is ~REPLAY_FOOTAGE before the end, last frame is the latest tick.
    expect(first.frame.player.pos.z - state.player.pos.z).toBeCloseTo(REPLAY_FOOTAGE / DT * 0.01, 1);
    expect(last.frame.player.pos.z).toBeCloseTo(state.player.pos.z, 5);
  });

  it('has nothing to replay before any footage', () => {
    const replay = new KnockdownReplay();
    expect(replay.start()).toBe(false);
    expect(replay.active).toBe(false);
    recordFight(replay, 1);
    replay.clear();
    expect(replay.start()).toBe(false);
  });

  it('shows the live knockdown first, then cuts once to slow-motion playback, then ends', () => {
    const replay = new KnockdownReplay();
    recordFight(replay, 2);
    replay.start();
    const steps = runUntilDone(replay, DT);
    const firstPlayback = steps.findIndex((s) => s.stage === 'playback');
    expect(firstPlayback * DT).toBeCloseTo(REPLAY_LIVE_DELAY, 1);
    expect(steps.slice(0, firstPlayback).every((s) => s.stage === 'live')).toBe(true);
    const cuts = steps.filter((s) => s.stage === 'playback' && s.cut);
    expect(cuts).toHaveLength(1);
    const playback = steps.filter((s) => s.stage === 'playback');
    for (const s of playback) if (s.stage === 'playback') expect(s.viewDt).toBeCloseTo(DT * REPLAY_SPEED, 6);
    // Total real time: live delay + footage slowed down + hold on the last frame.
    expect(steps.length * DT).toBeCloseTo(REPLAY_LIVE_DELAY + REPLAY_FOOTAGE / REPLAY_SPEED + REPLAY_HOLD, 0);
    expect(steps[steps.length - 1].stage).toBe('done');
    expect(replay.active).toBe(false);
  });

  it("replays each frame's events exactly once", () => {
    const replay = new KnockdownReplay();
    recordFight(replay, 2);
    replay.start();
    const events = runUntilDone(replay, 1 / 30).flatMap((s) => (s.stage === 'playback' ? s.events : []));
    expect(events).toHaveLength(Math.round(REPLAY_FOOTAGE / DT));
  });

  it('snapshots fighters deeply, so later sim changes do not rewrite the footage', () => {
    const replay = new KnockdownReplay();
    const state = createStreetBoxingState('bout');
    state.player.pos.z = 1.5;
    stepStreetBoxing(state, input({ rear: true }), IDLE_BOXER_INPUT, DT);
    replay.record(state, [], DT);
    const timer = state.player.attack?.timer;
    stepStreetBoxing(state, IDLE_BOXER_INPUT, IDLE_BOXER_INPUT, DT);
    replay.start();
    const steps = runUntilDone(replay, DT);
    const shown = steps.find((s) => s.stage === 'playback');
    if (shown?.stage !== 'playback') throw new Error('no playback');
    expect(shown.frame.player.attack?.timer).toBe(timer);
    expect(shown.frame.player.attack).not.toBe(state.player.attack);
  });

  it('can only be skipped after a short lockout', () => {
    const replay = new KnockdownReplay();
    recordFight(replay, 2);
    replay.start();
    expect(replay.canSkip).toBe(false);
    for (let t = 0; t < REPLAY_SKIP_LOCKOUT + DT; t += DT) replay.step(DT);
    expect(replay.canSkip).toBe(true);
    replay.skip();
    expect(replay.active).toBe(false);
    expect(replay.step(DT).stage).toBe('done');
  });

  it('shows a replay frame as plain fighting, without the count', () => {
    const replay = new KnockdownReplay();
    const state = recordFight(replay, 1);
    state.phase = 'knockdown';
    state.knockdown = { who: 'opponent', elapsed: 0, mashes: 0, required: 10, aiGetUpAt: 2, lastCount: 1 };
    replay.start();
    const shown = runUntilDone(replay, DT).find((s) => s.stage === 'playback');
    if (shown?.stage !== 'playback') throw new Error('no playback');
    const view = replayState(state, shown.frame);
    expect(view.phase).toBe('fighting');
    expect(view.knockdown).toBeNull();
    expect(view.player).toBe(shown.frame.player);
  });
});

describe('street-boxing flash knockdowns', () => {
  it('needs a hurt fighter and a counter, a haymaker or a broken charge', () => {
    const hurt = 100 * FLASH_KO_HP_FRAC - 1;
    expect(isFlashKnockdown(hurt, 100, 'parry', false, 0)).toBe(true);
    expect(isFlashKnockdown(hurt, 100, 'slip', false, 0)).toBe(true);
    expect(isFlashKnockdown(hurt, 100, 'none', true, 0)).toBe(true);
    expect(isFlashKnockdown(hurt, 100, 'none', false, 0.5)).toBe(true);
    expect(isFlashKnockdown(hurt, 100, 'none', false, 0)).toBe(false);
    expect(isFlashKnockdown(100 * FLASH_KO_HP_FRAC, 100, 'parry', false, 1)).toBe(false);
  });

  function haymakerOn(oppHp: number): BoxingEvent[] {
    const state = createStreetBoxingState('bout');
    state.player.pos.z = 0.8;
    state.opponent.pos.z = -0.8;
    // A big HP pool so the haymaker itself can't empty it: only the flash rule can drop the fighter.
    state.opponent.maxHp = 1000;
    state.opponent.hpCeiling = 1000;
    state.opponent.hp = oppHp;
    const events: BoxingEvent[] = [];
    for (let i = 0; i < 72; i++) events.push(...stepStreetBoxing(state, input({ rear: i === 0, rearHeld: true }), IDLE_BOXER_INPUT, DT));
    return events;
  }

  it('drops a hurt fighter with a haymaker that would not empty their HP', () => {
    const events = haymakerOn(1000 * FLASH_KO_HP_FRAC - 10);
    expect(events.some((e) => e.kind === 'hit' && e.charge > 0)).toBe(true);
    expect(events.find((e) => e.kind === 'knockdown')).toMatchObject({ defender: 'opponent', flash: true });
  });

  it('leaves a healthy fighter standing after the same haymaker', () => {
    const events = haymakerOn(1000 * FLASH_KO_HP_FRAC + 10);
    expect(events.some((e) => e.kind === 'hit' && e.charge > 0)).toBe(true);
    expect(events.some((e) => e.kind === 'knockdown')).toBe(false);
  });
});
