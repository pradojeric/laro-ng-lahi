import { describe, expect, it } from 'vitest';
import { broadcastShot } from './camera';
import { createStreetBoxingState } from './match';

function camDistance(shot: ReturnType<typeof broadcastShot>): number {
  return Math.hypot(shot.position.x - shot.target.x, shot.position.z - shot.target.z);
}

describe('broadcastShot', () => {
  it('films from the east side of the ring, centred between the fighters', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos = 2;
    state.opponent.pos = 0;
    const shot = broadcastShot(state, 16 / 9);
    expect(shot.position.x).toBeGreaterThan(3.2); // outside the ropes
    expect(shot.target.z).toBeCloseTo(1);
  });

  it('keeps the camera nearer ring centre than the action, so corner posts stay behind the fighters', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos = 4.2;
    state.opponent.pos = 2.8;
    const shot = broadcastShot(state, 16 / 9);
    expect(shot.position.z).toBeLessThan(shot.target.z);
  });

  it('pulls back as the fighters separate and on narrow screens', () => {
    const state = createStreetBoxingState('bout');
    state.player.pos = 0.7;
    state.opponent.pos = -0.7;
    const close = camDistance(broadcastShot(state, 16 / 9));
    state.player.pos = 4;
    state.opponent.pos = -4;
    const apart = camDistance(broadcastShot(state, 16 / 9));
    const portrait = camDistance(broadcastShot(state, 9 / 16));
    expect(apart).toBeGreaterThan(close);
    expect(portrait).toBeGreaterThan(apart);
  });

  it('zooms in on the downed fighter during a count without moving inside the ropes', () => {
    const state = createStreetBoxingState('bout');
    state.opponent.pos = -2;
    state.phase = 'knockdown';
    state.knockdown = { who: 'opponent', elapsed: 0, mashes: 0, required: 10, aiGetUpAt: 2, lastCount: 1 };
    const standing = broadcastShot({ ...state, phase: 'fighting', knockdown: null }, 16 / 9);
    const shot = broadcastShot(state, 16 / 9);
    expect(shot.target.z).toBeLessThan((state.player.pos + state.opponent.pos) / 2); // leans toward the downed fighter
    expect(shot.fov).toBeLessThan(standing.fov);
    expect(shot.position.x).toBeGreaterThan(3.2 + 0.8); // well clear of the near ropes
  });
});
