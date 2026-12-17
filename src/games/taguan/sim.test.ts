import { describe, expect, it } from 'vitest';
import { IDLE_INPUT } from '../../core/types';
import { NavGrid } from '../../entities/nav-grid';
import { SeekerBrain } from './ai';
import { BASE, hidingSpots, MAP_HALF, OBSTACLE_BOXES, OBSTACLES } from './map';
import {
  canSee, createTaguanState, HIDER_ID, inCover, MAX_LEVEL, SEEKER_ID, SEEKER_ROLE_LEVEL, seekerTuning, stepTaguan,
  taguanStars, tuningFor, TUNING,
} from './sim';

// Isolate the last hider at 1–1 for individual movement and outcome tests.
function decidingPoint(role: 'hider' | 'seeker' = 'hider') {
  const s = createTaguanState(role);
  s.hiders[1].outcome = 'saved';
  s.hiders[2].outcome = 'caught';
  return s;
}

const DT = 1 / 60;
const wall = { minX: -2, maxX: 2, minZ: 2, maxZ: 2.5 };

describe('canSee', () => {
  const seeker = { pos: { x: 0, z: 0 }, facing: 0 };

  it('sees a target straight ahead in range', () => {
    expect(canSee(seeker, { x: 0, z: 5 }, [])).toBe(true);
  });

  it('is blocked by an obstacle', () => {
    expect(canSee(seeker, { x: 0, z: 5 }, [wall])).toBe(false);
  });

  it('does not see behind itself or past its range', () => {
    expect(canSee(seeker, { x: 0, z: -3 }, [])).toBe(false);
    expect(canSee(seeker, { x: 0, z: TUNING.visionRange + 1 }, [])).toBe(false);
  });
});

describe('stepTaguan', () => {
  it('keeps the seeker still while counting', () => {
    const s = decidingPoint();
    const start = { ...s.seeker.pos };
    stepTaguan(s, { [SEEKER_ID]: { ...IDLE_INPUT, move: { x: 1, z: 0 } } }, DT);
    expect(s.seeker.pos).toEqual(start);
    expect(s.phase).toBe('counting');
  });

  it('starts seeking when the count ends', () => {
    const s = decidingPoint();
    s.countLeft = DT / 2;
    expect(stepTaguan(s, {}, DT)).toContain('seekStart');
    expect(s.phase).toBe('seeking');
  });

  it('saves a hider who left and touched base', () => {
    const s = decidingPoint();
    s.phase = 'seeking';
    s.hiders[0] = { ...s.hiders[0], pos: { ...BASE }, leftBase: true };
    s.seeker = { pos: { x: 10, z: 12 }, facing: 0 };
    expect(stepTaguan(s, { [HIDER_ID]: IDLE_INPUT }, DT)).toContain('roundWon');
    expect(s.outcome).toBe('saved');
  });

  it('starts a harder round after a round is won', () => {
    const s = decidingPoint();
    s.phase = 'seeking';
    s.seekLeft = DT / 2;
    s.hiders[0] = { ...s.hiders[0], pos: { x: 12, z: 12 }, leftBase: true };
    s.seeker = { pos: { x: -10, z: -12 }, facing: Math.PI };
    expect(stepTaguan(s, {}, DT)).toContain('roundWon');
    expect(s.outcome).toBe('survived');
    expect(s.rounds).toBe(1);
    expect(s.level).toBe(1);
    expect(s.phase).toBe('counting');
    expect(s.countLeft).toBeLessThan(TUNING.countTime);
    expect(tuningFor(1).visionRange).toBeGreaterThan(TUNING.visionRange);
    expect(taguanStars(s)).toBe(1);
  });

  it('does not save a hider who walked out and back during the count', () => {
    const s = decidingPoint();
    s.hiders[0].leftBase = false;
    s.hiders[0].pos = { x: 0, z: TUNING.leaveDistance + 1 };
    stepTaguan(s, {}, DT);
    s.hiders[0].pos = { ...BASE };
    s.countLeft = DT / 2;
    stepTaguan(s, {}, DT);
    expect(s.phase).toBe('seeking');
    stepTaguan(s, { [HIDER_ID]: IDLE_INPUT }, DT);
    expect(s.outcome).toBeNull();
    expect(s.hiders[0].leftBase).toBe(false);
  });

  it('arms the save for a hider who is far away when the count ends', () => {
    const s = decidingPoint();
    s.hiders[0].pos = { x: 0, z: 12 };
    s.countLeft = DT / 2;
    stepTaguan(s, {}, DT);
    expect(s.hiders[0].leftBase).toBe(true);
  });

  it('does not save a hider who never left base', () => {
    const s = decidingPoint();
    s.phase = 'seeking';
    s.hiders[0] = { ...s.hiders[0], pos: { ...BASE }, leftBase: false };
    s.seeker = { pos: { x: 10, z: 12 }, facing: 0 };
    stepTaguan(s, {}, DT);
    expect(s.outcome).toBeNull();
  });

  it('calls "pung" when the seeker reaches base first after a spot', () => {
    const s = decidingPoint();
    s.phase = 'racing';
    s.hiders[0] = { ...s.hiders[0], pos: { x: 12, z: 12 }, leftBase: true };
    s.runner = s.hiders[0];
    s.seeker = { pos: { ...BASE }, facing: 0 };
    stepTaguan(s, {}, DT);
    expect(s.outcome).toBe('pung');
    expect(s.phase).toBe('over');
  });
});

describe('SeekerBrain', () => {
  it('walks somewhere once seeking starts', () => {
    const nav = new NavGrid(-MAP_HALF, -MAP_HALF, MAP_HALF, MAP_HALF, 0.5, OBSTACLE_BOXES, 0.45);
    const brain = new SeekerBrain(nav, hidingSpots(), () => 0.5);
    const s = decidingPoint();
    s.phase = 'seeking';
    s.hiders[0].pos = { x: 13, z: 13 };
    const start = { ...s.seeker.pos };
    for (let i = 0; i < 60; i++) stepTaguan(s, { [SEEKER_ID]: brain.think(s, DT) }, DT);
    expect(Math.hypot(s.seeker.pos.x - start.x, s.seeker.pos.z - start.z)).toBeGreaterThan(1);
  });
});

describe('sprint, crouch and noise', () => {
  const hedge = OBSTACLES.find((o) => o.kind === 'hedge')!.box;
  /** Just right of the hedge, in its cover. */
  const besideHedge = { x: hedge.maxX + TUNING.agentRadius + 0.3, z: (hedge.minZ + hedge.maxZ) / 2 };

  function seeking() {
    const s = decidingPoint();
    s.phase = 'seeking';
    s.hiders[0] = { ...s.hiders[0], pos: { ...besideHedge }, leftBase: true };
    return s;
  }

  it('counts the spot beside a hedge as cover, and open ground as not', () => {
    expect(inCover(besideHedge)).toBe(true);
    expect(inCover({ x: 5, z: 0 })).toBe(false);
  });

  it('hides a crouching hider in cover from a seeker who would otherwise see them', () => {
    const facingHider = (s: ReturnType<typeof seeking>) => {
      s.seeker = { pos: { x: besideHedge.x + 5, z: besideHedge.z }, facing: -Math.PI / 2 };
    };
    const standing = seeking();
    facingHider(standing);
    expect(stepTaguan(standing, { [HIDER_ID]: IDLE_INPUT }, DT)).toContain('spotted');

    const crouched = seeking();
    facingHider(crouched);
    expect(stepTaguan(crouched, { [HIDER_ID]: { ...IDLE_INPUT, action: true } }, DT)).not.toContain('spotted');
    expect(crouched.hiders[0].hidden).toBe(true);

    // Up close, crouching doesn't help.
    crouched.seeker.pos = { x: besideHedge.x + TUNING.crouchVisibleRange - 0.5, z: besideHedge.z };
    expect(stepTaguan(crouched, { [HIDER_ID]: { ...IDLE_INPUT, action: true } }, DT)).toContain('spotted');
  });

  it('does not count crouching while moving', () => {
    const s = seeking();
    s.seeker = { pos: { x: -10, z: -12 }, facing: Math.PI };
    stepTaguan(s, { [HIDER_ID]: { ...IDLE_INPUT, action: true, move: { x: 0, z: 1 } } }, DT);
    expect(s.hiders[0].crouching).toBe(false);
    expect(s.hiders[0].hidden).toBe(false);
  });

  it('makes noise while sprinting, which fades after', () => {
    const s = seeking();
    s.seeker = { pos: { x: -10, z: -12 }, facing: Math.PI };
    stepTaguan(s, { [HIDER_ID]: { ...IDLE_INPUT, sprint: true, move: { x: 1, z: 0 } } }, DT);
    expect(s.hiders[0].sprinting).toBe(true);
    expect(s.hiders[0].noise.radius).toBe(TUNING.sprintNoiseRadius);
    for (let i = 0; i < 60; i++) stepTaguan(s, { [HIDER_ID]: IDLE_INPUT }, DT);
    expect(s.hiders[0].noise.radius).toBe(0);
  });

  it('sends the seeker toward a sprint it can hear', () => {
    const nav = new NavGrid(-MAP_HALF, -MAP_HALF, MAP_HALF, MAP_HALF, 0.5, OBSTACLE_BOXES, 0.45);
    const brain = new SeekerBrain(nav, hidingSpots(), () => 0.5);
    const s = decidingPoint();
    s.phase = 'seeking';
    s.seeker = { pos: { x: 6, z: 0 }, facing: 0 };
    s.hiders[0] = { ...s.hiders[0], pos: { x: 6, z: -5 }, leftBase: true };
    s.hiders[0].noise = { pos: { x: 6, z: -5 }, radius: TUNING.sprintNoiseRadius };
    const cmd = brain.think(s, DT);
    expect(cmd.move.z).toBeLessThan(0);
  });
});

describe('stepTaguan as seeker', () => {
  it('wins the round on "pung" or a catch, and starts a harder one', () => {
    const s = decidingPoint('seeker');
    s.phase = 'racing';
    s.hiders[0] = { ...s.hiders[0], pos: { x: 12, z: 12 }, leftBase: true };
    s.runner = s.hiders[0];
    s.seeker = { pos: { ...BASE }, facing: 0 };
    expect(stepTaguan(s, {}, DT)).toContain('roundWon');
    expect(s.outcome).toBe('pung');
    expect(s.rounds).toBe(1);
    expect(s.level).toBe(1);
    expect(s.phase).toBe('counting');

    s.phase = 'seeking';
    s.hiders[1].outcome = 'saved';
    s.hiders[2].outcome = 'caught';
    s.hiders[0] = { ...s.hiders[0], pos: { x: 8, z: 8 }, leftBase: true };
    s.seeker = { pos: { x: 8, z: 8.3 }, facing: 0 };
    expect(stepTaguan(s, {}, DT)).toContain('roundWon');
    expect(s.outcome).toBe('caught');
    expect(s.rounds).toBe(2);
  });

  it('ends the run when the hider saves or stays hidden', () => {
    const saved = decidingPoint('seeker');
    saved.phase = 'seeking';
    saved.hiders[0] = { ...saved.hiders[0], pos: { ...BASE }, leftBase: true };
    saved.seeker = { pos: { x: 10, z: 12 }, facing: 0 };
    expect(stepTaguan(saved, {}, DT)).toContain('over');
    expect(saved.outcome).toBe('saved');

    const hidden = decidingPoint('seeker');
    hidden.phase = 'seeking';
    hidden.seekLeft = DT / 2;
    hidden.hiders[0] = { ...hidden.hiders[0], pos: { x: 12, z: 12 }, leftBase: true };
    hidden.seeker = { pos: { x: -10, z: -12 }, facing: Math.PI };
    expect(stepTaguan(hidden, {}, DT)).toContain('over');
    expect(hidden.outcome).toBe('survived');
    expect(hidden.rounds).toBe(0);
  });

  it("keeps the player's seeker and count the same as the level rises", () => {
    const a = decidingPoint('seeker');
    const b = decidingPoint('seeker');
    b.level = MAX_LEVEL;
    expect(seekerTuning(b)).toEqual(seekerTuning(a));
    expect(seekerTuning(a).countTime).toBe(TUNING.countTime);
    expect(seekerTuning(a).seekerSpeed).toBe(tuningFor(SEEKER_ROLE_LEVEL).seekerSpeed);
  });
});
