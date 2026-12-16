import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import { distance } from '../../core/vec2';
import {
  agawanScore, agawanStars, arenaFor, canTag, createAgawanState, getPlayer, isCarrier,
  PLAYER_ID, prisonFor, STAR_THRESHOLDS, stepAgawan, TUNING,
} from './sim';

const ARENA = arenaFor(3);

const DT = 1 / 60;
const moving = (x: number, z: number): InputCommand => ({ ...IDLE_INPUT, move: { x, z } });

/** Helper: clear start grace on all participants so tag/collision tests act immediately. */
function clearGrace(s: ReturnType<typeof createAgawanState>): void {
  for (const p of s.participants) p.grace = 0;
}

describe('stepAgawan — recency tag rule', () => {
  it('starts with 3 Blue vs 3 Red active participants', () => {
    const s = createAgawanState(3);
    expect(s.participants).toHaveLength(6);
    expect(s.participants.filter((p) => p.team === 'blue')).toHaveLength(3);
    expect(s.participants.filter((p) => p.team === 'red')).toHaveLength(3);
    expect(getPlayer(s).id).toBe(PLAYER_ID);
    expect(s.participants.every((p) => p.status === 'active')).toBe(true);
  });

  it('tags the opponent whose own-base touch is older', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const blue = s.participants.find((p) => p.id === 'blue-0')!;
    const red = s.participants.find((p) => p.id === 'red-0')!;
    blue.pos = { x: 0, z: 0 };
    red.pos = { x: 0.3, z: 0 };
    blue.baseTouchTime = 5.0;
    red.baseTouchTime = 3.0;

    expect(canTag(ARENA, blue, red)).toBe(true);
    expect(canTag(ARENA, red, blue)).toBe(false);

    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'tagged' && e.actorId === 'blue-0' && e.targetId === 'red-0')).toBe(true);
    expect(red.status).toBe('prisoner');
    expect(blue.status).toBe('active');
    expect(distance(red.pos, prisonFor(ARENA, 'red'))).toBeLessThan(ARENA.prisonRadius);
    expect(s.playerTags).toBe(1);
    expect(s.blueTags).toBe(1);
  });

  it('lets Red tag Blue when Red touched Red base more recently', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const blue = s.participants.find((p) => p.id === 'blue-0')!;
    const red = s.participants.find((p) => p.id === 'red-1')!;
    blue.pos = { x: 1, z: 1 };
    red.pos = { x: 1.2, z: 1 };
    blue.baseTouchTime = 2.0;
    red.baseTouchTime = 4.5;

    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'tagged' && e.actorId === 'red-1' && e.targetId === 'blue-0')).toBe(true);
    expect(blue.status).toBe('prisoner');
    expect(distance(blue.pos, prisonFor(ARENA, 'blue'))).toBeLessThan(ARENA.prisonRadius);
    expect(s.redTags).toBe(1);
  });

  it('breaks recency ties cleanly without tagging either player', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const blue = s.participants.find((p) => p.id === 'blue-0')!;
    const red = s.participants.find((p) => p.id === 'red-0')!;
    blue.pos = { x: 0, z: 0 };
    red.pos = { x: 0.2, z: 0 };
    blue.baseTouchTime = 4.0;
    red.baseTouchTime = 4.0 + TUNING.recencyTieEps * 0.5;

    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'tagged')).toBe(false);
    expect(blue.status).toBe('active');
    expect(red.status).toBe('active');
  });

  it('refreshes baseTouchTime when touching own base and emits recharged after being away', () => {
    const s = createAgawanState(3);
    s.elapsed = 3.0;
    const blue = getPlayer(s);
    blue.baseTouchTime = 0;
    blue.pos = { ...ARENA.blueBase };

    const events = stepAgawan(s, {}, DT);
    expect(blue.baseTouchTime).toBeCloseTo(3.0 + DT);
    expect(events.some((e) => e.kind === 'recharged' && e.actorId === PLAYER_ID)).toBe(true);
  });

  it('protects players who are inside their own base or in grace period', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const blue = s.participants.find((p) => p.id === 'blue-0')!;
    const red = s.participants.find((p) => p.id === 'red-0')!;
    // Blue is standing in Blue's own base; Red has newer baseTouchTime, still cannot tag Blue inside Blue base.
    blue.pos = { ...ARENA.blueBase };
    red.pos = { x: ARENA.blueBase.x + ARENA.baseRadius + 0.2, z: ARENA.blueBase.z };
    blue.baseTouchTime = 0;
    red.baseTouchTime = 10;
    expect(canTag(ARENA, red, blue)).toBe(false);

    // Outside base, grace protects against tagging.
    blue.pos = { x: 0, z: 0 };
    red.pos = { x: 0.2, z: 0 };
    blue.grace = 1.0;
    expect(canTag(ARENA, red, blue)).toBe(false);
    expect(stepAgawan(s, {}, DT).some((e) => e.kind === 'tagged')).toBe(false);
  });
});

describe('stepAgawan — prisoners, rescues, and base capture', () => {
  it('prevents prisoners from moving and restores them with grace when rescued by a teammate', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const player = getPlayer(s);
    const teammate = s.participants.find((p) => p.id === 'blue-1')!;
    teammate.status = 'prisoner';
    teammate.pos = { ...ARENA.redPrison };

    // Prisoner ignores movement inputs.
    stepAgawan(s, { 'blue-1': moving(1, 0) }, 0.1);
    expect(teammate.pos).toEqual(ARENA.redPrison);

    // Player touches teammate in Red Prison -> rescue!
    player.pos = { x: ARENA.redPrison.x + 0.5, z: ARENA.redPrison.z };
    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'rescued' && e.actorId === PLAYER_ID && e.targetId === 'blue-1')).toBe(true);
    expect(teammate.status).toBe('active');
    expect(teammate.grace).toBeCloseTo(TUNING.rescueGrace);
    expect(s.playerRescues).toBe(1);
  });

  it('picks up the enemy flag at their base without scoring', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const player = getPlayer(s);
    player.pos = { ...ARENA.redBase };
    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'flagTaken' && e.actorId === PLAYER_ID && e.team === 'blue')).toBe(true);
    expect(events.some((e) => e.kind === 'captured')).toBe(false);
    expect(s.blueScore).toBe(0);
    expect(s.flags.red.holder).toBe(PLAYER_ID);
    expect(s.flags.red.atBase).toBe(false);
    expect(isCarrier(s, player)).toBe(true);
    expect(player.grace).toBeCloseTo(TUNING.pickupGrace);
  });

  it('awards a capture point and resets when the carrier brings the flag home', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const player = getPlayer(s);
    const prisoner = s.participants.find((p) => p.id === 'blue-2')!;
    prisoner.status = 'prisoner';
    prisoner.pos = { ...ARENA.redPrison };
    player.pos = { ...ARENA.redBase };
    stepAgawan(s, {}, DT);

    player.pos = { ...ARENA.blueBase };
    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'captured' && e.team === 'blue' && !e.wipeout)).toBe(true);
    expect(s.blueScore).toBe(1);
    expect(s.level).toBe(1);
    // All participants reset to active near their own bases, and both flags are home.
    expect(s.participants.every((p) => p.status === 'active')).toBe(true);
    expect(player.pos.z).toBeLessThan(0);
    expect(prisoner.pos.z).toBeLessThan(0);
    expect(s.flags.red).toMatchObject({ holder: null, atBase: true });
    expect(s.flags.blue).toMatchObject({ holder: null, atBase: true });
  });

  it('does not score in own base without the flag', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    getPlayer(s).pos = { ...ARENA.blueBase };
    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'captured')).toBe(false);
    expect(s.blueScore).toBe(0);
  });

  it('carried flag follows its carrier', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const player = getPlayer(s);
    player.pos = { ...ARENA.redBase };
    stepAgawan(s, {}, DT);
    for (let i = 0; i < 20; i++) stepAgawan(s, { [PLAYER_ID]: moving(0, -1) }, DT);
    expect(distance(s.flags.red.pos, player.pos)).toBeLessThan(1e-9);
  });

  it('drops the flag where the carrier is tagged; a teammate can pick it up', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const player = getPlayer(s);
    const red = s.participants.find((p) => p.id === 'red-0')!;
    player.pos = { ...ARENA.redBase };
    stepAgawan(s, {}, DT);

    player.grace = 0;
    player.pos = { x: 1, z: 2 };
    player.baseTouchTime = 0;
    red.pos = { x: 1.3, z: 2 };
    red.baseTouchTime = 5;
    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'flagDropped' && e.actorId === PLAYER_ID)).toBe(true);
    expect(player.status).toBe('prisoner');
    expect(s.flags.red).toMatchObject({ holder: null, atBase: false });
    expect(distance(s.flags.red.pos, { x: 1, z: 2 })).toBeLessThan(0.2);

    // Move Red away so it doesn't return the flag, then a Blue teammate grabs it.
    red.pos = { x: -6, z: 8 };
    const mate = s.participants.find((p) => p.id === 'blue-1')!;
    mate.pos = { ...s.flags.red.pos };
    const pick = stepAgawan(s, {}, DT);
    expect(pick.some((e) => e.kind === 'flagTaken' && e.actorId === 'blue-1')).toBe(true);
    expect(s.flags.red.holder).toBe('blue-1');
  });

  it('a defender touching their own dropped flag sends it home', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    s.flags.red = { holder: null, pos: { x: 2, z: 0 }, atBase: false };
    const red = s.participants.find((p) => p.id === 'red-1')!;
    red.pos = { x: 2.2, z: 0 };
    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'flagReturned' && e.actorId === 'red-1' && e.team === 'red')).toBe(true);
    expect(s.flags.red.atBase).toBe(true);
    expect(distance(s.flags.red.pos, ARENA.redBase)).toBeLessThan(1e-9);
  });

  it('lets both teams carry a flag at the same time', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    getPlayer(s).pos = { ...ARENA.redBase };
    s.participants.find((p) => p.id === 'red-0')!.pos = { ...ARENA.blueBase };
    stepAgawan(s, {}, DT);
    expect(s.flags.red.holder).toBe(PLAYER_ID);
    expect(s.flags.blue.holder).toBe('red-0');
  });

  it('pickup grace blocks an immediate tag', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const player = getPlayer(s);
    const red = s.participants.find((p) => p.id === 'red-0')!;
    player.pos = { x: ARENA.redBase.x, z: ARENA.redBase.z - 1.5 };
    player.baseTouchTime = 0;
    red.pos = { x: ARENA.redBase.x + 0.3, z: ARENA.redBase.z - 1.5 };
    red.baseTouchTime = 5;
    s.elapsed = 6;
    stepAgawan(s, {}, DT);
    expect(s.flags.red.holder).toBe(PLAYER_ID);
    expect(player.status).toBe('active');
  });

  it('carrier moves 10% slower', () => {
    const free = createAgawanState(3);
    const carrying = createAgawanState(3);
    for (const st of [free, carrying]) {
      clearGrace(st);
      getPlayer(st).pos = { x: 0, z: 0 };
    }
    carrying.flags.red = { holder: PLAYER_ID, pos: { x: 0, z: 0 }, atBase: false };
    for (let i = 0; i < 30; i++) {
      stepAgawan(free, { [PLAYER_ID]: moving(1, 0) }, DT);
      stepAgawan(carrying, { [PLAYER_ID]: moving(1, 0) }, DT);
    }
    expect(getPlayer(carrying).pos.x / getPlayer(free).pos.x).toBeCloseTo(TUNING.carrierSpeedMultiplier, 5);
  });

  it('triggers a wipeout round win when all 3 enemies are prisoners', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const reds = s.participants.filter((p) => p.team === 'red');
    reds[0].status = 'prisoner';
    reds[1].status = 'prisoner';
    const player = getPlayer(s);
    player.pos = { x: 0, z: 0 };
    player.baseTouchTime = 10;
    reds[2].pos = { x: 0.2, z: 0 };
    reds[2].baseTouchTime = 1;

    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'tagged' && e.targetId === 'red-2')).toBe(true);
    expect(events.some((e) => e.kind === 'captured' && e.team === 'blue' && e.wipeout)).toBe(true);
    expect(s.blueScore).toBe(1);
    expect(s.participants.every((p) => p.status === 'active')).toBe(true);
  });
});

describe('stepAgawan — movement, roles, and star scoring', () => {
  it('sprints faster using stamina and dodges once per press with cooldown', () => {
    const walk = createAgawanState(3);
    const sprint = createAgawanState(3);
    const startZ = getPlayer(walk).pos.z;

    stepAgawan(walk, { [PLAYER_ID]: moving(0, 1) }, 0.1);
    stepAgawan(sprint, { [PLAYER_ID]: { ...moving(0, 1), sprint: true } }, 0.1);
    expect(getPlayer(sprint).pos.z - startZ).toBeCloseTo((getPlayer(walk).pos.z - startZ) * TUNING.sprintMultiplier);
    expect(getPlayer(sprint).stamina.value).toBeLessThan(1);

    const dodgeState = createAgawanState(3);
    const press = { ...moving(1, 0), dodge: true };
    expect(stepAgawan(dodgeState, { [PLAYER_ID]: press }, DT).some((e) => e.kind === 'dodged')).toBe(true);
    // Holding dodge does not re-trigger.
    expect(stepAgawan(dodgeState, { [PLAYER_ID]: press }, DT).some((e) => e.kind === 'dodged')).toBe(false);
    // Releasing and pressing during cooldown does not trigger.
    stepAgawan(dodgeState, { [PLAYER_ID]: IDLE_INPUT }, DT);
    expect(stepAgawan(dodgeState, { [PLAYER_ID]: press }, DT).some((e) => e.kind === 'dodged')).toBe(false);
    // After cooldown, dodge works again.
    stepAgawan(dodgeState, { [PLAYER_ID]: IDLE_INPUT }, TUNING.dodgeCooldown);
    expect(stepAgawan(dodgeState, { [PLAYER_ID]: press }, DT).some((e) => e.kind === 'dodged')).toBe(true);
  });

  it('scores captures x3 + rescues + tags and awards 3v3 stars', () => {
    const s = createAgawanState(3);
    expect(agawanStars(s)).toBe(0);
    s.blueScore = 1;
    s.playerRescues = 1;
    expect(agawanScore(s)).toBe(4);
    expect(agawanStars(s)).toBe(1);
    s.blueScore = 3;
    s.playerTags = 3;
    expect(agawanScore(s)).toBe(STAR_THRESHOLDS[3][2] + 1);
    expect(agawanStars(s)).toBe(3);
  });

  it('raises the pace on Blue captures, not on player tags', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const blue = getPlayer(s);
    const red = s.participants.find((p) => p.id === 'red-0')!;
    blue.pos = { x: 0, z: -2 };
    red.pos = { x: 0.2, z: -2 };
    blue.baseTouchTime = 8;
    red.baseTouchTime = 1;
    stepAgawan(s, {}, DT);
    expect(s.playerTags).toBe(1);
    expect(s.level).toBe(0);
  });

  it('ends the match cleanly when time runs out', () => {
    const s = createAgawanState(3);
    s.timeLeft = 0.05;
    const events = stepAgawan(s, {}, 0.1);
    expect(s.over).toBe(true);
    expect(s.timeLeft).toBe(0);
    expect(events.some((e) => e.kind === 'timeUp')).toBe(true);
  });
});

describe('stepAgawan — 5v5', () => {
  const ARENA_5 = arenaFor(5);

  it('starts with 5 Blue vs 5 Red on a bigger street, everyone inside it', () => {
    const s = createAgawanState(5);
    expect(s.participants).toHaveLength(10);
    expect(s.participants.filter((p) => p.team === 'blue')).toHaveLength(5);
    expect(s.participants.filter((p) => p.team === 'red')).toHaveLength(5);
    expect(s.participants.filter((p) => p.isPlayer).map((p) => p.id)).toEqual([PLAYER_ID]);
    expect(ARENA_5.halfWidth).toBeGreaterThan(ARENA.halfWidth);
    expect(ARENA_5.halfLength).toBeGreaterThan(ARENA.halfLength);
    for (const p of s.participants) {
      expect(Math.abs(p.pos.x)).toBeLessThan(ARENA_5.halfWidth);
      expect(Math.abs(p.pos.z)).toBeLessThan(ARENA_5.halfLength);
      // Spawns sit on their own half, outside both bases.
      expect(Math.sign(p.pos.z)).toBe(p.team === 'blue' ? -1 : 1);
    }
    const spots = new Set(s.participants.map((p) => `${p.pos.x},${p.pos.z}`));
    expect(spots.size).toBe(10);
  });

  it('holds five prisoners on separate spots inside the prison', () => {
    const s = createAgawanState(5);
    clearGrace(s);
    const reds = s.participants.filter((p) => p.team === 'red');
    const player = getPlayer(s);
    player.baseTouchTime = 50;
    for (const r of reds) r.baseTouchTime = 1;
    for (const r of reds) {
      player.pos = { x: 0, z: 0 };
      r.pos = { x: 0.2, z: 0 };
      stepAgawan(s, {}, DT);
      if (r !== reds[reds.length - 1]) {
        expect(r.status).toBe('prisoner');
        expect(distance(r.pos, prisonFor(ARENA_5, 'red'))).toBeLessThan(ARENA_5.prisonRadius);
      }
    }
    // The fifth tag wipes Red out: Blue scores and everyone resets.
    expect(s.blueScore).toBe(1);
    expect(s.participants.every((p) => p.status === 'active')).toBe(true);
  });

  it('needs all 5 enemies captured for a wipeout', () => {
    const s = createAgawanState(5);
    clearGrace(s);
    const reds = s.participants.filter((p) => p.team === 'red');
    for (const r of reds.slice(0, 3)) r.status = 'prisoner';
    stepAgawan(s, {}, DT);
    expect(s.blueScore).toBe(0);
  });

  it('uses higher star thresholds than 3v3', () => {
    const s = createAgawanState(5);
    s.blueScore = 1;
    s.playerRescues = 1;
    expect(agawanStars(s)).toBe(0);
    s.blueScore = 2;
    expect(agawanStars(s)).toBe(1);
    s.blueScore = 6;
    expect(agawanScore(s)).toBe(STAR_THRESHOLDS[5][2] + 1);
    expect(agawanStars(s)).toBe(3);
  });
});
