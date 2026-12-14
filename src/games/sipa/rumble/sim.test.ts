import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../../core/types';
import { predictLanding } from '../shuttle';
import { MAX_LEVEL, TUNING } from '../sim';
import {
  actorById, aliveActors, createRumbleState, pickTarget, PLAYER_ID, RUMBLE_COURT, RUMBLE_TUNING, rumbleScore,
  rumbleStars, stepRumble, type RumbleState,
} from './sim';

const DT = 1 / 60;

function cmd(overrides: Partial<InputCommand> = {}): InputCommand {
  return { ...IDLE_INPUT, ...overrides };
}

/** Puts a kickable sipa at an actor's feet on their turn. */
function kickableAt(s: RumbleState, id: string, touches = 0): void {
  const a = actorById(s, id)!;
  s.sipa.state = 'air';
  s.sipa.pos = { ...a.pos };
  s.sipa.y = 0.55;
  s.sipa.vel = { x: 0, z: 0 };
  s.sipa.vy = -1.8;
  s.sipa.turn = id;
  s.sipa.touches = touches;
  s.wind = { x: 0, z: 0 };
  s.windTimer = 99;
}

/** Drops the sipa this tick on the current turn. */
function dropNow(s: RumbleState): ReturnType<typeof stepRumble> {
  s.sipa.state = 'air';
  s.sipa.y = 0.02;
  s.sipa.vy = -4;
  return stepRumble(s, {}, DT);
}

describe('sipa rumble — setup and targeting', () => {
  it('starts with 6 players, you serving, all inside the court', () => {
    const s = createRumbleState();
    expect(s.actors).toHaveLength(6);
    expect(s.sipa.turn).toBe(PLAYER_ID);
    for (const a of s.actors) {
      expect(Math.abs(a.pos.x)).toBeLessThan(RUMBLE_COURT.halfWidth);
      expect(Math.abs(a.pos.z)).toBeLessThan(RUMBLE_COURT.halfDepth);
    }
  });

  it('picks the player closest to the stick direction, or the nearest with no input', () => {
    const s = createRumbleState();
    const me = actorById(s, PLAYER_ID)!;
    me.pos = { x: 0, z: 0 };
    const [a, b, c, d, e] = s.actors.slice(1);
    a.pos = { x: 5, z: 0 };
    b.pos = { x: -2, z: 0 };
    c.pos = { x: 0, z: 6 };
    d.pos = { x: 0, z: -6 };
    e.pos = { x: 4, z: 4 };
    expect(pickTarget(s, me, { x: 1, z: 0 })!.id).toBe(a.id);
    expect(pickTarget(s, me, { x: 0, z: 1 })!.id).toBe(c.id);
    expect(pickTarget(s, me, { x: 0.7, z: 0.7 })!.id).toBe(e.id);
    expect(pickTarget(s, me, { x: 0, z: 0 })!.id).toBe(b.id);
    b.alive = false;
    expect(pickTarget(s, me, { x: -1, z: 0 })!.id).not.toBe(b.id);
  });
});

describe('sipa rumble — turns', () => {
  it('sets on kick 1, then passes to the aimed player and hands them the turn', () => {
    const s = createRumbleState(7);
    const me = actorById(s, PLAYER_ID)!;
    const target = s.actors[3];
    kickableAt(s, PLAYER_ID);

    const e1 = stepRumble(s, { [PLAYER_ID]: cmd({ action: true }) }, DT);
    expect(e1.find((e) => e.kind === 'kick')).toMatchObject({ action: 'set', by: PLAYER_ID });
    expect(s.sipa.turn).toBe(PLAYER_ID);
    expect(s.sipa.touches).toBe(1);

    stepRumble(s, { [PLAYER_ID]: cmd() }, DT);
    me.kickCooldown = 0;
    kickableAt(s, PLAYER_ID, 1);
    const aim = { x: target.pos.x - me.pos.x, z: target.pos.z - me.pos.z };
    const len = Math.hypot(aim.x, aim.z);
    const e2 = stepRumble(s, { [PLAYER_ID]: cmd({ action: true, move: { x: aim.x / len, z: aim.z / len } }) }, DT);
    expect(e2.find((e) => e.kind === 'kick')).toMatchObject({ action: 'pass', target: target.id });
    expect(s.sipa.turn).toBe(target.id);
    expect(s.sipa.passer).toBe(PLAYER_ID);
    expect(s.sipa.touches).toBe(0);
  });

  it('lands a pass near the target, not on them, within the scatter range', () => {
    for (let seed = 1; seed < 10; seed++) {
      const s = createRumbleState(seed);
      const target = s.actors[2];
      kickableAt(s, PLAYER_ID, 1);
      const me = actorById(s, PLAYER_ID)!;
      const aim = { x: target.pos.x - me.pos.x, z: target.pos.z - me.pos.z };
      const len = Math.hypot(aim.x, aim.z);
      stepRumble(s, { [PLAYER_ID]: cmd({ action: true, move: { x: aim.x / len, z: aim.z / len } }) }, DT);
      const land = predictLanding(s.sipa, s.wind, RUMBLE_COURT);
      const off = Math.hypot(land.pos.x - target.pos.x, land.pos.z - target.pos.z);
      expect(off).toBeGreaterThan(RUMBLE_TUNING.sweetScatter[0] - 0.2);
      expect(off).toBeLessThan(RUMBLE_TUNING.goodScatter[1] + 0.3);
    }
  });

  it('ignores kicks from anyone whose turn it is not', () => {
    const s = createRumbleState();
    const other = s.actors[1];
    kickableAt(s, other.id);
    s.sipa.turn = PLAYER_ID;
    const evs = stepRumble(s, { [other.id]: cmd({ action: true }) }, DT);
    expect(evs.some((e) => e.kind === 'kick')).toBe(false);
  });
});

describe('sipa rumble — knockouts, placement and stars', () => {
  it('knocks out the player whose turn it was and the passer serves next', () => {
    const s = createRumbleState();
    const victim = s.actors[2];
    s.sipa.turn = victim.id;
    s.sipa.passer = s.actors[4].id;
    s.sipa.pos = { x: 0, z: 0 };
    const evs = dropNow(s);
    expect(evs.find((e) => e.kind === 'out')).toMatchObject({ id: victim.id, place: 6, remaining: 5 });
    expect(victim.alive).toBe(false);
    expect(s.sipa.state).toBe('serve');
    expect(s.sipa.turn).toBe(s.actors[4].id);
  });

  it('ends the match with your place when you drop it', () => {
    const s = createRumbleState();
    s.actors[1].alive = false;
    s.sipa.turn = PLAYER_ID;
    const evs = dropNow(s);
    expect(evs.find((e) => e.kind === 'gameOver')).toMatchObject({ won: false, place: 5 });
    expect(s.over).toBe(true);
    expect(s.playerPlace).toBe(5);
    expect(rumbleStars(s.playerPlace)).toBe(0);
  });

  it('you win as the last one standing', () => {
    const s = createRumbleState();
    for (const a of s.actors.slice(2)) a.alive = false;
    s.sipa.turn = s.actors[1].id;
    s.sipa.passer = PLAYER_ID;
    const evs = dropNow(s);
    expect(evs.find((e) => e.kind === 'gameOver')).toMatchObject({ won: true, place: 1 });
    expect(s.won).toBe(true);
    expect(aliveActors(s).map((a) => a.id)).toEqual([PLAYER_ID]);
  });

  it('gives stars and best-score by placement', () => {
    expect([1, 2, 3, 4, 5, 6].map(rumbleStars)).toEqual([3, 2, 1, 0, 0, 0]);
    expect(rumbleScore(1)).toBe(6);
    expect(rumbleScore(6)).toBe(1);
  });

  it('sends knocked-out players to the bench, outside the court', () => {
    const s = createRumbleState();
    const out = s.actors[3];
    out.alive = false;
    s.sipa.serveTimer = 1e9;
    for (let i = 0; i < 60 * 8; i++) stepRumble(s, {}, DT);
    expect(Math.hypot(out.pos.x - out.benchPos.x, out.pos.z - out.benchPos.z)).toBeLessThan(0.1);
    expect(Math.abs(out.benchPos.x)).toBeGreaterThan(RUMBLE_COURT.halfWidth);
  });
});

describe('sipa rumble — wind ramp and bodies', () => {
  it('raises the wind level every 30 s', () => {
    const s = createRumbleState();
    s.sipa.serveTimer = 1e9;
    let ups = 0;
    for (let i = 0; i < 60 * (RUMBLE_TUNING.windRampEvery * 2 + 1); i++) {
      ups += stepRumble(s, {}, DT).filter((e) => e.kind === 'windUp').length;
    }
    expect(ups).toBe(2);
    expect(s.windLevel).toBe(2);
    expect(s.windLevel).toBeLessThanOrEqual(MAX_LEVEL);
  });

  it('keeps players from overlapping', () => {
    const s = createRumbleState();
    s.sipa.serveTimer = 1e9;
    for (const a of s.actors) a.pos = { x: 0, z: 0 };
    for (let i = 0; i < 30; i++) stepRumble(s, {}, DT);
    const alive = aliveActors(s);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const d = Math.hypot(alive[i].pos.x - alive[j].pos.x, alive[i].pos.z - alive[j].pos.z);
        expect(d).toBeGreaterThan(TUNING.bodyRadius * 2 - 0.15);
      }
    }
  });
});
