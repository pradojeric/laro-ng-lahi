import { describe, expect, it } from 'vitest';
import {
  createDodgeBallState,
  dodgeBallScore,
  dodgeBallStars,
  doesEvasionBeatThrow,
  NORTH_THROWER_ID,
  PLAYER_DODGER_ID,
  SOUTH_THROWER_ID,
  stepDodgeBall,
  type DodgeBallInput,
} from './sim';

function idle(extra: Partial<DodgeBallInput> = {}): DodgeBallInput {
  return {
    move: { x: 0, z: 0 },
    action: false,
    throwHeld: false,
    aim: null,
    sprint: false,
    dodge: false,
    trigger: null,
    ...extra,
  };
}

describe('dodge-ball simulation', () => {
  it('enforces the Duck / Jump / Dash counter triangle', () => {
    expect(doesEvasionBeatThrow('duck', 'high')).toBe(true);
    expect(doesEvasionBeatThrow('duck', 'low')).toBe(false);
    expect(doesEvasionBeatThrow('duck', 'fast')).toBe(false);

    expect(doesEvasionBeatThrow('jump', 'low')).toBe(true);
    expect(doesEvasionBeatThrow('jump', 'high')).toBe(false);
    expect(doesEvasionBeatThrow('jump', 'fast')).toBe(false);

    expect(doesEvasionBeatThrow('dash', 'fast')).toBe(true);
    expect(doesEvasionBeatThrow('dash', 'high')).toBe(true);
    expect(doesEvasionBeatThrow('dash', 'low')).toBe(true);

    expect(doesEvasionBeatThrow('none', 'high')).toBe(false);
  });

  it('lets a Dodger duck under a High Throw and earn a clean dodge', () => {
    const state = createDodgeBallState('dodger');
    const player = state.dodgers.find((d) => d.id === PLAYER_DODGER_ID)!;
    player.pos = { x: 0, z: 0 };

    // Put a High Throw flying straight at the player.
    state.ball.phase = 'flying';
    state.ball.kind = 'high';
    state.ball.fromId = NORTH_THROWER_ID;
    state.ball.holderId = null;
    state.ball.pos = { x: 0, z: -1.4 };
    state.ball.vel = { x: 0, z: 12 };
    state.ball.dodgedBy = [];

    // Trigger Duck (slot1) on the first tick, then let the ball pass through.
    let dodged = false;
    for (let i = 0; i < 12; i += 1) {
      const events = stepDodgeBall(
        state,
        { [PLAYER_DODGER_ID]: idle({ trigger: i === 0 ? 'slot1' : null }) },
        1 / 60,
      );
      if (events.some((e) => e.kind === 'dodged' && e.dodgerId === PLAYER_DODGER_ID)) dodged = true;
    }

    expect(dodged).toBe(true);
    expect(player.lives).toBe(3);
    expect(state.cleanDodges).toBe(1);
  });

  it('hits a standing Dodger and eliminates them after 3 lives', () => {
    const state = createDodgeBallState('dodger');
    const player = state.dodgers.find((d) => d.id === PLAYER_DODGER_ID)!;
    player.pos = { x: 0, z: 0 };

    for (let hit = 1; hit <= 3; hit += 1) {
      player.invuln = 0;
      state.ball.phase = 'flying';
      state.ball.kind = 'low';
      state.ball.fromId = NORTH_THROWER_ID;
      state.ball.holderId = null;
      state.ball.pos = { x: 0, z: -0.5 };
      state.ball.vel = { x: 0, z: 12 };
      state.ball.dodgedBy = [];

      stepDodgeBall(state, {}, 0.05);
      expect(player.lives).toBe(3 - hit);
    }

    expect(player.out).toBe(true);
    expect(state.over).toBe(true);
    expect(state.won).toBe(false);
    expect(dodgeBallStars(state)).toBe(0);
  });

  it('lets a Dodger jump over a Low Throw without losing a life', () => {
    const state = createDodgeBallState('dodger');
    const player = state.dodgers.find((d) => d.id === PLAYER_DODGER_ID)!;
    player.pos = { x: 0, z: 0 };

    state.ball.phase = 'flying';
    state.ball.kind = 'low';
    state.ball.fromId = NORTH_THROWER_ID;
    state.ball.holderId = null;
    state.ball.pos = { x: 0, z: -1.4 };
    state.ball.vel = { x: 0, z: 13 };
    state.ball.dodgedBy = [];

    let maxY = 0;
    for (let i = 0; i < 15; i += 1) {
      stepDodgeBall(state, { [PLAYER_DODGER_ID]: idle({ trigger: i === 0 ? 'slot2' : null }) }, 1 / 60);
      maxY = Math.max(maxY, player.y);
    }

    expect(maxY).toBeGreaterThan(0.5);
    expect(player.lives).toBe(3);
    expect(state.cleanDodges).toBe(1);
  });

  it('wins Dodger mode with 3 stars when surviving the 60s timer with all 3 lives', () => {
    const state = createDodgeBallState('dodger');
    state.timeLeft = 0.05;
    state.elapsed = 59.95;
    stepDodgeBall(state, {}, 0.1);

    expect(state.over).toBe(true);
    expect(state.won).toBe(true);
    expect(dodgeBallStars(state)).toBe(3);
    expect(dodgeBallScore(state)).toBeGreaterThan(100);
  });

  it('lets the Thrower fire High, Low, and Fastball throws and win by eliminating all dodgers', () => {
    const state = createDodgeBallState('thrower');
    const south = state.throwers.find((t) => t.id === SOUTH_THROWER_ID)!;
    expect(state.ball.holderId).toBe(south.id);

    // Trigger Fastball (slot3) aimed straight north.
    const windupEvents = stepDodgeBall(
      state,
      { [SOUTH_THROWER_ID]: idle({ trigger: 'slot3', aim: { x: 0, z: 0 } }) },
      1 / 60,
    );
    expect(windupEvents.some((e) => e.kind === 'windup' && e.throwKind === 'fast')).toBe(true);
    expect(state.ball.phase).toBe('winding');

    // Advance past windup so the Fastball releases.
    let thrown = false;
    for (let i = 0; i < 35; i += 1) {
      const evs = stepDodgeBall(state, { [SOUTH_THROWER_ID]: idle({ aim: { x: 0, z: 0 } }) }, 1 / 60);
      if (evs.some((e) => e.kind === 'throw' && e.throwKind === 'fast')) thrown = true;
    }
    expect(thrown).toBe(true);
    expect(south.cooldowns.fast).toBeGreaterThan(0);

    // Mark all dodgers out to verify Thrower victory.
    for (const d of state.dodgers) {
      d.lives = 0;
      d.out = true;
    }
    state.eliminations = 3;
    state.hitsLanded = 9;
    stepDodgeBall(state, {}, 1 / 60);

    expect(state.over).toBe(true);
    expect(state.won).toBe(true);
    expect(dodgeBallStars(state)).toBe(3);
  });
});
