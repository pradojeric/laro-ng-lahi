import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import {
  AI_ID, COURT, createSipaState, STREET, DUEL_STAR_THRESHOLDS, FREESTYLE_STAR_THRESHOLDS, kickWindowOf,
  PLAYER_ID, predictLanding, sipaScore, sipaStars, stepSipa, streakMultiplier, TUNING,
  type SipaEvent, type SipaState,
} from './sim';

const DT = 1 / 60;

function cmd(overrides: Partial<InputCommand> = {}): InputCommand {
  return { ...IDLE_INPUT, ...overrides };
}

function advanceServe(s: SipaState): SipaEvent[] {
  const all: SipaEvent[] = [];
  for (let i = 0; i < 60 && s.sipa.state === 'serve'; i++) {
    all.push(...stepSipa(s, {}, DT));
  }
  return all;
}

describe('sipa sim — ballistic motion & landing prediction', () => {
  it('follows gravity and lands near the analytically predicted spot', () => {
    const s = createSipaState('freestyle', 101);
    s.sipa.state = 'air';
    s.sipa.pos = { x: -1.5, z: 0.5 };
    s.sipa.y = 1.2;
    s.sipa.vel = { x: 2.0, z: -1.2 };
    s.sipa.vy = 5.5;
    s.wind = { x: 0.6, z: -0.4 };
    s.windTimer = 99;

    const predicted = predictLanding(s.sipa, s.wind, COURT);
    expect(predicted.time).toBeGreaterThan(0.8);

    let droppedAt: { x: number; z: number } | null = null;
    for (let i = 0; i < 200; i++) {
      const evs = stepSipa(s, {}, DT);
      const drop = evs.find((e) => e.kind === 'drop');
      if (drop && drop.kind === 'drop') {
        droppedAt = drop.pos;
        break;
      }
    }

    expect(droppedAt).not.toBeNull();
    expect(Math.abs(droppedAt!.x - predicted.pos.x)).toBeLessThan(0.18);
    expect(Math.abs(droppedAt!.z - predicted.pos.z)).toBeLessThan(0.18);
  });

  it('applies wind drift over flight time', () => {
    const calm = createSipaState('freestyle', 7);
    const windy = createSipaState('freestyle', 7);
    for (const st of [calm, windy]) {
      st.sipa.state = 'air';
      st.sipa.pos = { x: 0, z: 0 };
      st.sipa.y = 1.0;
      st.sipa.vel = { x: 0, z: 0 };
      st.sipa.vy = 6.0;
      st.windTimer = 99;
    }
    calm.wind = { x: 0, z: 0 };
    windy.wind = { x: 1.5, z: 0 };

    for (let i = 0; i < 30; i++) {
      stepSipa(calm, {}, DT);
      stepSipa(windy, {}, DT);
    }

    expect(calm.sipa.pos.x).toBeCloseTo(0, 5);
    expect(windy.sipa.pos.x).toBeGreaterThan(0.15);
  });
});

describe('sipa sim — kick windows, inputs & scoring', () => {
  it('classifies kick windows accurately by height and vertical velocity', () => {
    const s = createSipaState('freestyle');
    s.sipa.state = 'air';
    s.sipa.vy = 4.0;
    s.sipa.y = 0.6;
    expect(kickWindowOf(s.sipa)).toBe('high');

    s.sipa.vy = -1.5;
    s.sipa.y = 2.0;
    expect(kickWindowOf(s.sipa)).toBe('high');

    s.sipa.y = 1.2;
    expect(kickWindowOf(s.sipa)).toBe('good');

    s.sipa.y = 0.55;
    expect(kickWindowOf(s.sipa)).toBe('sweet');

    s.sipa.y = 0.1;
    expect(kickWindowOf(s.sipa)).toBe('good');

    s.sipa.state = 'dropped';
    expect(kickWindowOf(s.sipa)).toBe('grounded');
  });

  it('accepts kick from action (E), dodge (Space), or throwHeld (Left Click)', () => {
    for (const input of [cmd({ action: true }), cmd({ dodge: true }), cmd({ throwHeld: true })]) {
      const s = createSipaState('freestyle', 42);
      s.sipa.state = 'air';
      s.sipa.pos = { x: 0, z: 0 };
      s.sipa.y = 0.55;
      s.sipa.vy = -2.0;

      const evs = stepSipa(s, { [PLAYER_ID]: input }, DT);
      const kick = evs.find((e) => e.kind === 'kick');
      expect(kick).toBeDefined();
      if (kick && kick.kind === 'kick') {
        expect(kick.tier).toBe('sweet');
        expect(kick.by).toBe(PLAYER_ID);
      }
      expect(s.sipa.vy).toBeGreaterThan(5);
    }
  });

  it('builds streak multiplier, awards bonus points on sweet kicks, and tracks bestStreak', () => {
    const s = createSipaState('freestyle', 99);
    s.windTimer = 99;

    // Perform 6 sweet kicks in a row
    for (let k = 0; k < 6; k++) {
      s.player.kickCooldown = 0;
      s.player.kickHeld = false;
      s.sipa.state = 'air';
      s.sipa.pos = { ...s.player.pos };
      s.sipa.y = 0.55;
      s.sipa.vy = -2.0;
      stepSipa(s, { [PLAYER_ID]: cmd({ action: true }) }, DT);
      stepSipa(s, { [PLAYER_ID]: cmd({ action: false }) }, DT);
    }

    expect(s.streak).toBe(6);
    expect(s.bestStreak).toBe(6);
    expect(s.sweetKicks).toBe(6);
    expect(s.totalKicks).toBe(6);
    // Kicks 1..4: 2*1 = 2 each (8); kicks 5..6: 2*2 = 4 each (8) -> total 16
    expect(streakMultiplier(5)).toBe(2);
    expect(s.score).toBe(16);
    expect(s.level).toBe(1);
  });

  it('steers the next arc using player movement directional nudge', () => {
    const right = createSipaState('freestyle', 55);
    const left = createSipaState('freestyle', 55);
    for (const st of [right, left]) {
      st.sipa.state = 'air';
      st.sipa.pos = { x: 0, z: 0 };
      st.sipa.y = 0.55;
      st.sipa.vy = -2.0;
      st.windTimer = 99;
    }

    stepSipa(right, { [PLAYER_ID]: cmd({ action: true, move: { x: 1, z: 0 } }) }, DT);
    stepSipa(left, { [PLAYER_ID]: cmd({ action: true, move: { x: -1, z: 0 } }) }, DT);

    expect(right.sipa.vel.x).toBeGreaterThan(left.sipa.vel.x + 2.0);
  });

  it('decrements lives on drops, resets streak, re-serves, and ends game at 0 lives', () => {
    const s = createSipaState('freestyle', 11);
    s.streak = 4;
    s.bestStreak = 4;
    expect(s.lives).toBe(TUNING.soloLives);

    for (let life = 0; life < TUNING.soloLives; life++) {
      advanceServe(s);
      expect(s.sipa.state).toBe('air');
      // Let it drop
      let dropped = false;
      for (let i = 0; i < 150; i++) {
        const evs = stepSipa(s, {}, DT);
        if (evs.some((e) => e.kind === 'drop')) {
          dropped = true;
          break;
        }
      }
      expect(dropped).toBe(true);
      expect(s.streak).toBe(0);
    }

    expect(s.lives).toBe(0);
    expect(s.over).toBe(true);
    expect(s.bestStreak).toBe(4);
  });
});

describe('sipa sim — 1v1 street duel rally, scoring & stars', () => {
  function airAt(s: SipaState, pos: { x: number; z: number }, turn: 'player' | 'ai'): void {
    s.sipa.state = 'air';
    s.sipa.pos = { ...pos };
    s.sipa.y = 0.55;
    s.sipa.vel = { x: 0, z: 0 };
    s.sipa.vy = -1.8;
    s.sipa.possessionSide = turn;
    s.sipa.sideTouches = 0;
    s.wind = { x: 0, z: 0 };
    s.windTimer = 99;
  }

  it('enforces the 2-kick rule: 1st kick sets near the kicker, 2nd kick passes and hands over the turn', () => {
    const s = createSipaState('duel', 77);
    airAt(s, s.player.pos, 'player');

    const evs1 = stepSipa(s, { [PLAYER_ID]: cmd({ action: true }) }, DT);
    const kick1 = evs1.find((e) => e.kind === 'kick' && e.by === PLAYER_ID);
    expect(kick1 && kick1.kind === 'kick' && kick1.duelAction).toBe('set');
    expect(kick1 && kick1.kind === 'kick' && kick1.touchNumber).toBe(1);
    expect(s.sipa.possessionSide).toBe('player');
    expect(s.sipa.sideTouches).toBe(1);
    const setLanding = predictLanding(s.sipa, s.wind, STREET);
    expect(Math.hypot(setLanding.pos.x - s.player.pos.x, setLanding.pos.z - s.player.pos.z)).toBeLessThan(1.5);

    stepSipa(s, { [PLAYER_ID]: cmd({ action: false }) }, DT);
    s.player.kickCooldown = 0;
    s.sipa.pos = { ...s.player.pos };
    s.sipa.y = 0.55;
    s.sipa.vy = -1.8;

    const evs2 = stepSipa(s, { [PLAYER_ID]: cmd({ action: true }) }, DT);
    const kick2 = evs2.find((e) => e.kind === 'kick' && e.by === PLAYER_ID);
    expect(kick2 && kick2.kind === 'kick' && kick2.duelAction).toBe('return');
    expect(kick2 && kick2.kind === 'kick' && kick2.touchNumber).toBe(2);
    expect(s.sipa.possessionSide).toBe('ai');
    expect(s.sipa.sideTouches).toBe(0);
  });

  it('passes with no stick input go toward the rival', () => {
    const s = createSipaState('duel', 78);
    s.player.pos = { x: 0, z: 4 };
    s.ai!.pos = { x: 0, z: -2 };
    airAt(s, s.player.pos, 'player');
    s.sipa.sideTouches = 1;

    stepSipa(s, { [PLAYER_ID]: cmd({ action: true }) }, DT);
    expect(s.sipa.vel.z).toBeLessThan(-2);
    const landing = predictLanding(s.sipa, s.wind, STREET);
    expect(landing.pos.z).toBeLessThan(0);
  });

  it('passes go where the stick points, even away from the rival, and land inside the street', () => {
    const s = createSipaState('duel', 79);
    s.player.pos = { x: 0, z: 0 };
    s.ai!.pos = { x: 0, z: -4 };
    airAt(s, s.player.pos, 'player');
    s.sipa.sideTouches = 1;

    stepSipa(s, { [PLAYER_ID]: cmd({ action: true, move: { x: 0, z: 1 } }) }, DT);
    expect(s.sipa.vel.z).toBeGreaterThan(2);
    const landing = predictLanding(s.sipa, s.wind, STREET);
    expect(landing.pos.z).toBeGreaterThan(3.5);
    expect(Math.abs(landing.pos.x)).toBeLessThan(STREET.halfWidth);
  });

  it('applies the 2-kick rule for the AI too', () => {
    const s = createSipaState('duel', 80);
    airAt(s, s.ai!.pos, 'ai');

    const evs1 = stepSipa(s, { [AI_ID]: cmd({ action: true }) }, DT);
    const kick1 = evs1.find((e) => e.kind === 'kick' && e.by === AI_ID);
    expect(kick1 && kick1.kind === 'kick' && kick1.duelAction).toBe('set');

    stepSipa(s, { [AI_ID]: cmd({ action: false }) }, DT);
    s.ai!.kickCooldown = 0;
    s.sipa.pos = { ...s.ai!.pos };
    s.sipa.y = 0.55;
    s.sipa.vy = -1.8;

    const evs2 = stepSipa(s, { [AI_ID]: cmd({ action: true }) }, DT);
    const kick2 = evs2.find((e) => e.kind === 'kick' && e.by === AI_ID);
    expect(kick2 && kick2.kind === 'kick' && kick2.duelAction).toBe('return');
    expect(s.sipa.possessionSide).toBe('player');
  });

  it('ignores kicks out of turn', () => {
    const s = createSipaState('duel', 81);
    airAt(s, s.player.pos, 'ai');
    const evs = stepSipa(s, { [PLAYER_ID]: cmd({ action: true }) }, DT);
    expect(evs.some((e) => e.kind === 'kick')).toBe(false);
    expect(s.sipa.possessionSide).toBe('ai');
  });

  it('a drop on your turn loses you the point wherever it lands, and wins at target points', () => {
    const s = createSipaState('duel', 21);
    for (let pt = 0; pt < TUNING.duelTarget; pt++) {
      // Lands right next to the player, but it is the AI's turn: player scores.
      airAt(s, { x: s.player.pos.x, z: s.player.pos.z }, 'ai');
      s.sipa.y = 0.05;
      s.sipa.vy = -4.0;
      const evs = stepSipa(s, {}, DT);
      expect(evs.some((e) => e.kind === 'point' && e.winner === 'player')).toBe(true);
    }

    expect(s.playerPoints).toBe(TUNING.duelTarget);
    expect(s.aiPoints).toBe(0);
    expect(s.over).toBe(true);
    expect(s.won).toBe(true);
    expect(sipaStars(s)).toBe(3);
  });

  it('awards a point to the AI when it drops on the player\'s turn, and the player serves next', () => {
    const s = createSipaState('duel', 22);
    airAt(s, { x: 0, z: -8 }, 'player');
    s.sipa.y = 0.05;
    s.sipa.vy = -4.0;

    const evs = stepSipa(s, {}, DT);
    expect(evs.some((e) => e.kind === 'point' && e.winner === 'ai')).toBe(true);
    expect(s.aiPoints).toBe(1);
    expect(s.sipa.state).toBe('serve');
    expect(s.sipa.serveTo).toBe('player');
  });

  it('computes 0-3 stars accurately for both Freestyle and Duel thresholds', () => {
    const solo = createSipaState('freestyle');
    solo.score = 0;
    expect(sipaStars(solo)).toBe(0);
    solo.score = FREESTYLE_STAR_THRESHOLDS[0];
    expect(sipaStars(solo)).toBe(1);
    solo.score = FREESTYLE_STAR_THRESHOLDS[1];
    expect(sipaStars(solo)).toBe(2);
    solo.score = FREESTYLE_STAR_THRESHOLDS[2];
    expect(sipaStars(solo)).toBe(3);

    const duel = createSipaState('duel');
    duel.playerPoints = 4;
    duel.aiPoints = 5;
    expect(sipaScore(duel)).toBe(4);
    expect(sipaStars(duel)).toBe(0);

    // 5-4 win -> 5 + 1 = 6 (>= 5 -> 1 star)
    duel.playerPoints = 5;
    duel.aiPoints = 4;
    expect(sipaScore(duel)).toBe(6);
    expect(sipaStars(duel)).toBe(1);

    // 5-3 win -> 5 + 2 = 7 (>= 7 -> 2 stars)
    duel.aiPoints = 3;
    expect(sipaScore(duel)).toBe(DUEL_STAR_THRESHOLDS[1]);
    expect(sipaStars(duel)).toBe(2);

    // 5-1 win -> 5 + 4 = 9 (>= 9 -> 3 stars)
    duel.aiPoints = 1;
    expect(sipaScore(duel)).toBe(DUEL_STAR_THRESHOLDS[2]);
    expect(sipaStars(duel)).toBe(3);
  });

  it('lets both players roam the whole street but keeps them inside it', () => {
    const s = createSipaState('duel');
    for (let i = 0; i < 360; i++) {
      stepSipa(s, {
        [PLAYER_ID]: cmd({ move: { x: 0, z: -1 } }),
        [AI_ID]: cmd({ move: { x: 1, z: 1 } }),
      }, DT);
    }
    expect(s.player.pos.z).toBeLessThan(-STREET.halfDepth + 1);
    expect(s.player.pos.z).toBeGreaterThanOrEqual(-STREET.halfDepth);
    expect(s.ai!.pos.z).toBeGreaterThan(STREET.halfDepth - 1);
    expect(s.ai!.pos.x).toBeLessThanOrEqual(STREET.halfWidth);
  });

  it('pushes the two players apart so they cannot overlap', () => {
    const s = createSipaState('duel');
    s.player.pos = { x: 0, z: 1 };
    s.ai!.pos = { x: 0, z: -1 };
    for (let i = 0; i < 60; i++) {
      stepSipa(s, {
        [PLAYER_ID]: cmd({ move: { x: 0, z: -1 } }),
        [AI_ID]: cmd({ move: { x: 0, z: 1 } }),
      }, DT);
    }
    const gap = Math.hypot(s.player.pos.x - s.ai!.pos.x, s.player.pos.z - s.ai!.pos.z);
    expect(gap).toBeGreaterThanOrEqual(TUNING.bodyRadius * 2 - 1e-6);
  });
});
