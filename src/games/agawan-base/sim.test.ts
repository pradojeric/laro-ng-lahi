import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../core/types';
import { distance } from '../../core/vec2';
import {
  agawanScore, agawanStars, arenaFor, canTag, createAgawanState, getPlayer,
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

  it('awards a capture point and resets positions when an active player touches the enemy base', () => {
    const s = createAgawanState(3);
    clearGrace(s);
    const player = getPlayer(s);
    const prisoner = s.participants.find((p) => p.id === 'blue-2')!;
    prisoner.status = 'prisoner';
    prisoner.pos = { ...ARENA.redPrison };

    player.pos = { ...ARENA.redBase };
    const events = stepAgawan(s, {}, DT);
    expect(events.some((e) => e.kind === 'captured' && e.team === 'blue' && !e.wipeout)).toBe(true);
    expect(s.blueScore).toBe(1);
    expect(s.level).toBe(1);
    // All participants reset to active near their own bases.
    expect(s.participants.every((p) => p.status === 'active')).toBe(true);
    expect(player.pos.z).toBeLessThan(0);
    expect(prisoner.pos.z).toBeLessThan(0);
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
