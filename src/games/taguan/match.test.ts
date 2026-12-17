import { describe, expect, it } from 'vitest';
import { IDLE_INPUT } from '../../core/types';
import { add, distance, fromAngle } from '../../core/vec2';
import { arrow, feedback, summary } from './feedback';
import { BASE } from './map';
import { createMatch, simulating } from './match';
import { audibleNoise, createTaguanState, score, stepTaguan, TUNING } from './sim';

const dt = 1 / 60;
const sprint = { ...IDLE_INPUT, move: { x: 1, z: 0 }, sprint: true };
function seeded(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

function seeking() {
  const s = createTaguanState('seeker');
  s.phase = 'seeking';
  s.seeker = { pos: { x: 0, z: -4 }, facing: 0 };
  s.hiders.forEach((h, i) => {
    h.leftBase = true;
    h.pos = { x: 12, z: 11 + i };
  });
  return s;
}

describe('three hiders', () => {
  it('races the nearest visible hider, freezes the others and resumes after Pung', () => {
    const s = seeking();
    const [a, b, c] = s.hiders;
    a.pos = { x: 0, z: 2 };
    b.pos = { x: 1, z: -1 };
    c.pos = { x: -1, z: -1 };
    expect(stepTaguan(s, {}, dt)).toContain('spotted');
    expect(s.runner).toBe(b);
    const frozen = structuredClone([a, c]);
    const time = s.seekLeft;
    stepTaguan(s, { [a.id]: sprint, [b.id]: sprint, [c.id]: sprint }, dt);
    expect([a, c]).toEqual(frozen);
    expect(b.stamina.value).toBeLessThan(1);
    expect(s.seekLeft).toBe(time);
    expect(feedback(s).lines.join(' ')).not.toContain('Get two out');
    s.seeker.pos = BASE;
    stepTaguan(s, {}, dt);
    expect(b.outcome).toBe('pung');
    expect(s.phase).toBe('seeking');
    expect(score(s)).toEqual({ safe: 0, out: 1 });
    expect(s.runner).toBeNull();
    stepTaguan(s, { [a.id]: sprint }, dt);
    expect(a.pos.x).toBeGreaterThan(0);
  });

  it('prioritizes a tag over a save and a save over Pung at equal arrival time', () => {
    for (const [x, result] of [[0.1, 'caught'], [0.9, 'outran']] as const) {
      const s = seeking();
      s.phase = 'racing';
      s.runner = s.hiders[0];
      s.seeker.pos = { x: -x, z: 0 };
      s.runner.pos = { x, z: 0 };
      stepTaguan(s, {}, dt);
      expect(s.hiders[0].outcome).toBe(result);
      expect(s.phase).toBe('seeking');
    }
  });

  it('stops at two tags, resets all hiders and advances only one level', () => {
    const s = seeking();
    s.hiders.forEach(h => { h.pos = s.seeker.pos; });
    expect(stepTaguan(s, {}, dt)).toContain('roundWon');
    expect(s.lastRound).toMatchObject({ out: 2, safe: 0 });
    expect(s.rounds).toBe(1);
    expect(s.level).toBe(1);
    expect(s.phase).toBe('counting');
    expect(s.hiders.every(h => !h.outcome && !h.leftBase && h.stamina.value === 1)).toBe(true);
  });

  it('counts survival alongside a save and keeps the personal outcome on a team win', () => {
    const s = seeking();
    s.playerRole = 'hider';
    s.hiders[0].pos = s.seeker.pos;
    s.hiders[1].pos = BASE;
    s.seekLeft = dt;
    expect(stepTaguan(s, {}, dt)).toContain('roundWon');
    expect(s.lastRound).toEqual({ safe: 2, out: 1, personal: 'caught' });
    expect(summary(s)[0]).toContain('Tagged');
  });

  it('allows one last race at zero and awards survival without a second sighting', () => {
    const s = seeking();
    s.seekLeft = dt;
    s.hiders[0].pos = { x: 0, z: 2 };
    s.hiders[1].pos = { x: 0, z: 3 };
    expect(stepTaguan(s, {}, dt)).toEqual(['spotted']);
    s.seeker.pos = BASE;
    expect(stepTaguan(s, {}, dt)).toContain('over');
    expect(s.hiders.map(h => h.outcome)).toEqual(['pung', 'survived', 'survived']);
  });

  it('tells the human to wait during a teammate’s race and restores their controls', () => {
    const s = seeking();
    s.playerRole = 'hider';
    s.hiders[1].pos = { x: 0, z: 2 };
    stepTaguan(s, {}, dt);
    expect(feedback(s).banner).toContain('frozen');
    s.seeker.pos = BASE;
    stepTaguan(s, { hider: sprint }, dt);
    expect(s.hiders[0].pos.x).toBe(12);
    expect(feedback(s).banner).toBeNull();
    stepTaguan(s, { hider: sprint }, dt);
    expect(s.hiders[0].pos.x).toBeGreaterThan(12);
  });

  it('suppresses counting noise and only reports audible active sprints', () => {
    const s = createTaguanState();
    s.countLeft = dt;
    const h = s.hiders[1];
    stepTaguan(s, { [h.id]: sprint }, dt);
    expect(audibleNoise(s)).toBeNull();
    s.seeker.facing = Math.PI;
    stepTaguan(s, { [h.id]: sprint }, dt);
    expect(audibleNoise(s)).toEqual(h.pos);
    h.outcome = 'saved';
    expect(audibleNoise(s)).toBeNull();
  });

  it('samples two coarse directions without tracking or spotting the targets', () => {
    const s = seeking();
    s.seekLeft = 15 + dt / 2;
    s.hiders[0].pos = { x: 12, z: -4.3 };
    s.hiders[1].pos = { x: -12, z: -4 };
    expect(stepTaguan(s, {}, dt)).toEqual(['clue']);
    expect(s.clue?.angle).toBe(Math.PI / 2);
    expect(feedback(s).banner).toContain('↘');
    s.hiders[0].pos = { x: 0, z: -12 };
    stepTaguan(s, {}, dt);
    expect(s.clue?.angle).toBe(Math.PI / 2);
    for (let i = 0; i < 160; i++) stepTaguan(s, {}, dt);
    expect(s.clue).toBeNull();
    s.seekLeft = 5 + dt / 2;
    expect(stepTaguan(s, {}, dt)).toEqual(['clue']);
    expect(s.clue?.angle).toBe(-Math.PI / 2);
    expect(s.runner).toBeNull();
    expect(arrow(-3 * Math.PI / 4)).toBe('↑');
  });
});

describe('repeatable matches', () => {
  it('spreads all three hiders and denies a free win for spinning at base', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const s = createTaguanState('seeker');
      const match = createMatch(s, seeded(seed));
      for (let i = 0; i < 3600 && !s.lastRound; i++) {
        const events = match.advance(dt, { ...IDLE_INPUT, aim: add(s.seeker.pos, fromAngle(i * 0.2)) });
        if (events.includes('seekStart')) {
          expect(s.hiders.every(h => h.leftBase)).toBe(true);
          for (const [j, h] of s.hiders.entries()) {
            expect(s.hiders.slice(j + 1).every(other => distance(h.pos, other.pos) > 2)).toBe(true);
          }
        }
      }
      expect(s.lastRound).toMatchObject({ safe: 2, out: 0 });
      expect(s.outcome).toBe('survived');
    }
  });

  it('fast-forwards exactly the same decisions and stops at the round boundary', () => {
    for (let seed = 1; seed <= 12; seed++) {
      function play(fast: boolean) {
        const s = createTaguanState();
        const match = createMatch(s, seeded(seed));
        // Force a personal result after all three players have completed the count.
        while (s.phase === 'counting') match.tick(dt, IDLE_INPUT);
        if (seed % 2) s.hiders[0].pos = { ...s.seeker.pos };
        else {
          s.hiders[0].leftBase = true;
          s.hiders[0].pos = { x: 0, z: 0.8 };
        }
        let frames = 0;
        for (let i = 0; i < 4800 && !s.lastRound; i++) {
          if (simulating(s)) frames++;
          (fast ? match.advance : match.tick)(dt, IDLE_INPUT);
        }
        expect(frames).toBeGreaterThan(0);
        if (fast) expect(frames).toBeLessThan(80);
        expect(s.lastRound).not.toBeNull();
        if (s.rounds) expect(s.countLeft).toBeLessThan(TUNING.countTime);
        return s;
      }
      expect(play(true)).toEqual(play(false));
    }
  });
});
