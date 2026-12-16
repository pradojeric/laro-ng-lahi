import { describe, expect, it } from 'vitest';
import { IDLE_INPUT } from '../../core/types.js';
import { CENTER_FIELD_DIR, HOME } from './diamond.js';
import { launchKick } from './ball.js';
import {
  DERBY_GOLDEN_INTERVAL,
  DERBY_MAX_OUTS,
  DERBY_STAR_THRESHOLDS,
  createDerbyState,
  derbyMultiplier,
  derbyStars,
  derbyZoneFor,
  stepDerby,
  type DerbyEvent,
} from './derby.js';

describe('Kick Derby simulation', () => {
  it('classifies the 3 distance tiers beyond the 22m fence', () => {
    expect(derbyZoneFor(21.9)).toBeNull();
    expect(derbyZoneFor(22)).toMatchObject({ tier: 'fence', basePoints: 10 });
    expect(derbyZoneFor(25.9)).toMatchObject({ tier: 'fence', basePoints: 10 });
    expect(derbyZoneFor(26)).toMatchObject({ tier: 'kanto', basePoints: 20 });
    expect(derbyZoneFor(29.9)).toMatchObject({ tier: 'kanto', basePoints: 20 });
    expect(derbyZoneFor(30)).toMatchObject({ tier: 'bubong', basePoints: 35 });
    expect(derbyZoneFor(34)).toMatchObject({ tier: 'bubong', basePoints: 35 });
  });

  it('scales streak multipliers from x1 up to x4', () => {
    expect(derbyMultiplier(0)).toBe(1);
    expect(derbyMultiplier(1)).toBe(1);
    expect(derbyMultiplier(2)).toBe(1);
    expect(derbyMultiplier(3)).toBe(2);
    expect(derbyMultiplier(4)).toBe(2);
    expect(derbyMultiplier(5)).toBe(3);
    expect(derbyMultiplier(7)).toBe(4);
    expect(derbyMultiplier(12)).toBe(4);
  });

  it('triggers Bolang Ginto (2x) every 5th pitch and awards double home-run points', () => {
    const s = createDerbyState(55);
    s.pitchCount = DERBY_GOLDEN_INTERVAL - 1;
    s.phase = 'ready';
    s.phaseTimer = 0.01;

    const pitchEvents = stepDerby(s, IDLE_INPUT, 1 / 60);
    expect(s.pitchCount).toBe(5);
    expect(s.isGoldenPitch).toBe(true);
    expect(s.ball.isGolden).toBe(true);
    expect(pitchEvents.some((e) => e.kind === 'pitch' && e.isGolden)).toBe(true);

    // Simulate a Bubong Shot (30m+) on this golden pitch with streak 2 -> becomes streak 3 (x2) * 2x golden
    s.streak = 2;
    s.phase = 'flight';
    launchKick(s.ball, HOME, CENTER_FIELD_DIR, 25, 13.5);
    const flightEvents: DerbyEvent[] = [];
    for (let i = 0; i < 200 && s.phase === 'flight'; i++) {
      flightEvents.push(...stepDerby(s, IDLE_INPUT, 1 / 60));
    }

    const hr = flightEvents.find((e) => e.kind === 'homeRun');
    expect(hr).toBeDefined();
    if (hr && hr.kind === 'homeRun') {
      expect(hr.isGolden).toBe(true);
      expect(hr.multiplier).toBe(2);
      expect(hr.points).toBe(hr.basePoints * 2 * 2);
      expect(s.score).toBe(hr.points);
    }
  });

  it('counts short fair balls as 1 out and resets streak, while fouls cost no out', () => {
    const s = createDerbyState(66);
    s.streak = 4;
    s.phase = 'flight';
    // Foul ball
    launchKick(s.ball, HOME, { x: 0.75, z: -0.66 }, 15, 6);
    const foulEvents: DerbyEvent[] = [];
    for (let i = 0; i < 120 && s.phase === 'flight'; i++) {
      foulEvents.push(...stepDerby(s, IDLE_INPUT, 1 / 60));
    }
    expect(foulEvents.some((e) => e.kind === 'foul')).toBe(true);
    expect(s.outsLeft).toBe(DERBY_MAX_OUTS);
    expect(s.streak).toBe(4);

    // Short fair ball (< 22m)
    s.phase = 'flight';
    launchKick(s.ball, HOME, CENTER_FIELD_DIR, 10, 6);
    const shortEvents: DerbyEvent[] = [];
    for (let i = 0; i < 120 && s.phase === 'flight'; i++) {
      shortEvents.push(...stepDerby(s, IDLE_INPUT, 1 / 60));
    }
    expect(shortEvents.some((e) => e.kind === 'out' && e.reason === 'short')).toBe(true);
    expect(s.outsLeft).toBe(DERBY_MAX_OUTS - 1);
    expect(s.streak).toBe(0);
  });

  it('ends the derby after 10 outs and evaluates star thresholds accurately', () => {
    const s = createDerbyState(77);
    s.outsLeft = 1;
    s.score = 260;
    s.phase = 'flight';
    launchKick(s.ball, HOME, CENTER_FIELD_DIR, 9, 5);

    const events: DerbyEvent[] = [];
    for (let i = 0; i < 120 && !s.over; i++) {
      events.push(...stepDerby(s, IDLE_INPUT, 1 / 60));
    }

    expect(s.over).toBe(true);
    expect(s.outsLeft).toBe(0);
    expect(s.won).toBe(true);
    expect(derbyStars(s)).toBe(2);
    expect(DERBY_STAR_THRESHOLDS).toEqual([120, 260, 420]);
    expect(events.some((e) => e.kind === 'gameOver' && e.won)).toBe(true);
  });

  it('progresses foul strikes 0 -> 1 -> 2 -> 2 across kicks without costing outs or streak', () => {
    const s = createDerbyState(88);
    s.streak = 3;
    const expectedStrikes = [1, 2, 2];

    for (const expected of expectedStrikes) {
      s.phase = 'pitch';
      s.ball.mode = 'pitched';
      s.ball.pos = { x: -0.1, z: -0.1 };
      s.kickBtnHeld = false;
      const kickEv = stepDerby(s, { ...IDLE_INPUT, dodge: true }, 1 / 60);
      expect(kickEv.some((e) => e.kind === 'kick')).toBe(true);
      // Force foul landing
      launchKick(s.ball, HOME, { x: 0.75, z: -0.66 }, 15, 6);
      const flightEv: DerbyEvent[] = [];
      for (let i = 0; i < 120; i++) {
        const ev = stepDerby(s, IDLE_INPUT, 1 / 60);
        flightEv.push(...ev);
        if (ev.some((e) => e.kind === 'foul')) break;
      }
      expect(flightEv.some((e) => e.kind === 'foul')).toBe(true);
      expect(s.strikes).toBe(expected);
      expect(s.outsLeft).toBe(DERBY_MAX_OUTS);
      expect(s.streak).toBe(3);
    }
  });
});
