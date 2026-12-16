import { describe, expect, it } from 'vitest';
import type { InputCommand } from '../../core/types';
import { distance } from '../../core/vec2';
import { AgawanBrain, decideMove } from './ai';
import { arenaFor, createAgawanState, getPlayer, stepAgawan, type TeamSize } from './sim';

const ARENA = arenaFor(3);

const DT = 1 / 60;

describe('Agawan Base AI (decideMove & AgawanBrain)', () => {
  it('evades a nearby active enemy who can tag it', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const bot = s.participants.find((p) => p.id === 'blue-1')!;
    const enemy = s.participants.find((p) => p.id === 'red-0')!;
    bot.pos = { x: 0, z: 0 };
    bot.baseTouchTime = 1;
    enemy.pos = { x: 0, z: 2.0 };
    enemy.baseTouchTime = 5;

    const decision = decideMove(s, bot);
    expect(decision.intent).toBe('evade');
    // Should steer away from enemy (toward -z / Blue base).
    expect(decision.target.z).toBeLessThan(bot.pos.z);
  });

  it('recharges at own base when an enemy threatens base and AI cannot tag them yet', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const defender = s.participants.find((p) => p.id === 'blue-2')!;
    const raider = s.participants.find((p) => p.id === 'red-0')!;
    defender.pos = { x: 3.0, z: -7.0 };
    defender.baseTouchTime = 1;
    raider.pos = { x: -1.5, z: -3.5 };
    raider.baseTouchTime = 5;

    const decision = decideMove(s, defender);
    expect(decision.intent).toBe('recharge');
    expect(distance(decision.target, ARENA.blueBase)).toBeLessThan(0.1);
  });

  it('intercepts a threatening enemy when AI has fresher tag power', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const defender = s.participants.find((p) => p.id === 'blue-2')!;
    const raider = s.participants.find((p) => p.id === 'red-0')!;
    defender.pos = { x: 1.5, z: -7.5 };
    defender.baseTouchTime = 8;
    raider.pos = { x: 0, z: -5.0 };
    raider.baseTouchTime = 2;

    const decision = decideMove(s, defender);
    expect(decision.intent).toBe('defend');
    expect(distance(decision.target, raider.pos)).toBeLessThan(1.5);
  });

  it('prioritizes rescuing the human player when captured', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const player = getPlayer(s);
    player.status = 'prisoner';
    player.pos = { ...ARENA.redPrison };

    const teammate = s.participants.find((p) => p.id === 'blue-1')!;
    teammate.pos = { x: 0, z: 0 };
    teammate.baseTouchTime = 6;
    // Keep enemies far away so no immediate evade/base-threat overrides rescue.
    for (const r of s.participants.filter((p) => p.team === 'red')) {
      r.pos = { x: 6, z: 9 };
      r.baseTouchTime = 1;
    }

    const decision = decideMove(s, teammate);
    expect(decision.intent).toBe('rescue');
    expect(distance(decision.target, player.pos)).toBeLessThan(0.1);
  });

  it('hunts a nearby targetable opponent', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const bot = s.participants.find((p) => p.id === 'blue-1')!;
    const prey = s.participants.find((p) => p.id === 'red-0')!;
    bot.pos = { x: 0, z: 1 };
    bot.baseTouchTime = 7;
    prey.pos = { x: 2.0, z: 2.0 };
    prey.baseTouchTime = 2;
    for (const other of s.participants.filter((p) => p.team === 'red' && p.id !== 'red-0')) {
      other.pos = { x: 6, z: 9 };
      other.baseTouchTime = 1;
    }

    const decision = decideMove(s, bot);
    expect(decision.intent).toBe('hunt');
    expect(distance(decision.target, prey.pos)).toBeLessThan(1.5);
  });

  it('carrier heads home to its own base', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const bot = s.participants.find((p) => p.id === 'blue-1')!;
    bot.pos = { x: 0, z: 5 };
    s.flags.red = { holder: bot.id, pos: { ...bot.pos }, atBase: false };
    for (const r of s.participants.filter((p) => p.team === 'red')) {
      r.pos = { x: 6, z: 9 };
      r.baseTouchTime = 0;
    }

    const decision = decideMove(s, bot);
    expect(decision.intent).toBe('carry');
    expect(distance(decision.target, ARENA.blueBase)).toBeLessThan(0.1);
  });

  it('defender chases the enemy carrying our flag', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const defender = s.participants.find((p) => p.id === 'blue-2')!;
    const carrier = s.participants.find((p) => p.id === 'red-0')!;
    defender.pos = { x: 0, z: -7 };
    defender.baseTouchTime = 8;
    carrier.pos = { x: 2, z: -2 };
    carrier.baseTouchTime = 1;
    s.flags.blue = { holder: carrier.id, pos: { ...carrier.pos }, atBase: false };

    const decision = decideMove(s, defender);
    expect(decision.intent).toBe('defend');
    expect(distance(decision.target, carrier.pos)).toBeLessThan(1.5);
  });

  it('raider goes for the dropped enemy flag', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const bot = s.participants.find((p) => p.id === 'blue-1')!;
    bot.pos = { x: 0, z: 0 };
    s.flags.red = { holder: null, pos: { x: 1, z: 3 }, atBase: false };
    for (const r of s.participants.filter((p) => p.team === 'red')) {
      r.pos = { x: -6, z: 10 };
      r.baseTouchTime = 0;
    }

    const decision = decideMove(s, bot);
    expect(decision.intent).toBe('grab');
    expect(distance(decision.target, s.flags.red.pos)).toBeLessThan(0.1);
  });

  it('sends its own dropped flag home when nearby', () => {
    const s = createAgawanState(3);
    for (const p of s.participants) p.grace = 0;
    const bot = s.participants.find((p) => p.id === 'blue-2')!;
    bot.pos = { x: 0, z: -6 };
    s.flags.blue = { holder: null, pos: { x: 1, z: -3 }, atBase: false };
    for (const r of s.participants.filter((p) => p.team === 'red')) {
      r.pos = { x: 6, z: 9 };
      r.baseTouchTime = 0;
    }

    const decision = decideMove(s, bot);
    expect(decision.intent).toBe('return');
    expect(distance(decision.target, s.flags.blue.pos)).toBeLessThan(0.1);
  });

  it.each([3, 5] as TeamSize[])('runs a full AI simulation with %i per side cleanly with active play and bounded positions', (size) => {
    const s = createAgawanState(size);
    const arena = arenaFor(size);
    const brains = s.participants.map((p, i) => new AgawanBrain(p.id, (i % 3) * 0.04));

    let tagCount = 0;
    let captureCount = 0;
    // Simulate 30 seconds of AI vs AI play.
    for (let tick = 0; tick < 30 * 60; tick++) {
      const inputs: Record<string, InputCommand> = {};
      for (const b of brains) inputs[b.participantId] = b.think(s, DT);
      for (const e of stepAgawan(s, inputs, DT)) {
        if (e.kind === 'tagged') tagCount += 1;
        if (e.kind === 'captured') captureCount += 1;
      }
      for (const p of s.participants) {
        expect(Number.isFinite(p.pos.x)).toBe(true);
        expect(Number.isFinite(p.pos.z)).toBe(true);
        expect(Math.abs(p.pos.x)).toBeLessThanOrEqual(arena.halfWidth + 1e-6);
        expect(Math.abs(p.pos.z)).toBeLessThanOrEqual(arena.halfLength + 1e-6);
      }
    }
    // AI should actively engage (producing tags and/or captures).
    expect(tagCount + captureCount).toBeGreaterThan(0);
  });
});
