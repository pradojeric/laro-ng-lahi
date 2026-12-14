import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { add, clamp, directionTo, distance, scale } from '../../core/vec2';
import { distanceToSegment } from '../../entities/collision';
import { ramp } from '../../core/scoring';
import { CAN_HOME, FIELD, MAX_LEVEL, tayaSpeedOf, tuningFor, TUNING, type Thrower, type TumbangState } from './sim';

const GUARD_SPOT: Vec2 = { x: 0, z: 1.8 };
/** While the taya chases someone else, a slipper at least this far from it is worth the run. */
const BUSY_DISTANCE = 3;
/** Seconds a fake chase lasts before the taya turns back. */
const FAKE_TIME = 0.55;
/** Throwers roll when the taya gets this close while they're past the line. */
const ROLL_DISTANCE = 1.8;

export interface ThrowerSkill {
  /** Aim error, meters either side of the can. */
  aimNoise: number;
  /** Seconds between throws: at least waitMin, plus up to waitRandom. */
  waitMin: number;
  waitRandom: number;
  /** Extra seconds of risk accepted per second spent waiting for a safe chance at a grounded slipper. */
  bravery: number;
}

/** As the player's teammates, computer throwers keep their original pace and never take risks. */
const TEAMMATE_SKILL: ThrowerSkill = { aimNoise: 1.4, waitMin: 1.2, waitRandom: 2, bravery: 0 };

/**
 * Against a player taya. Three throwers at the teammates' pace knock the can every couple of
 * seconds, leaving the taya no time to tag, so they throw less often and sharpen as the level rises.
 */
export function throwerSkillFor(level: number): ThrowerSkill {
  return {
    aimNoise: ramp(level, MAX_LEVEL, 1.4, 1),
    waitMin: ramp(level, MAX_LEVEL, 2.4, 1.6),
    waitRandom: ramp(level, MAX_LEVEL, 3, 2),
    bravery: ramp(level, MAX_LEVEL, 0.2, 0.45),
  };
}

/**
 * Skill for this round. Bravery only applies against a player taya, who can camp by the slippers
 * forever; the computer taya keeps moving, and teammates of a player thrower shouldn't throw themselves away.
 */
const skillOf = (s: TumbangState): ThrowerSkill =>
  s.playerRole === 'taya' ? throwerSkillFor(s.level) : TEAMMATE_SKILL;

const moveToward = (from: Vec2, to: Vec2, extra: Partial<InputCommand> = {}): InputCommand =>
  distance(from, to) < 0.15 ? { ...IDLE_INPUT, ...extra } : { ...IDLE_INPUT, ...extra, move: directionTo(from, to) };

/**
 * A computer thrower: waits, aims at the can with some error, then dashes for its slipper
 * when it's safe or the taya is busy chasing someone else, sprinting and rolling away from the taya.
 */
export class ThrowerBrain {
  private wait: number;
  private holdLeft = 0;
  private aimPoint: Vec2 | null = null;
  private rollHeld = false;
  /** Whether the can was down last time this thrower was ready to throw. */
  private canWasDown = false;
  /** Seconds this thrower has waited for a safe chance to fetch its slipper. */
  private waited = 0;

  constructor(
    readonly id: string,
    private readonly rng: () => number = Math.random,
  ) {
    this.wait = 1 + rng() * 2;
  }

  think(s: TumbangState, dt: number): InputCommand {
    const me = s.throwers.find((t) => t.id === this.id);
    if (!me || me.out) return IDLE_INPUT;
    if (me.slipper.state !== 'ground') this.waited = 0;
    if (me.slipper.state === 'held') return this.thinkHeld(s, me, dt);
    if (me.slipper.state === 'ground') return this.thinkRetrieve(s, me, dt);
    return IDLE_INPUT;
  }

  /** Sprints while past the line, and rolls once when the taya closes in. */
  private escape(s: TumbangState, me: Thrower): Partial<InputCommand> {
    const exposed = me.pos.z < FIELD.throwLineZ && s.can.upright && !s.taya.carrying;
    const roll = exposed && !this.rollHeld && me.roll.cooldown === 0 && distance(me.pos, s.taya.pos) < ROLL_DISTANCE;
    this.rollHeld = roll;
    return { sprint: me.pos.z < FIELD.throwLineZ, dodge: roll };
  }

  private thinkHeld(s: TumbangState, me: Thrower, dt: number): InputCommand {
    const line = FIELD.throwLineZ;
    if (me.pos.z < line + 0.8) {
      this.aimPoint = null;
      return moveToward(me.pos, { x: me.pos.x, z: line + 1.6 }, this.escape(s, me));
    }
    if (this.aimPoint) {
      this.holdLeft -= dt;
      const aim = this.aimPoint;
      if (this.holdLeft > 0) return { ...IDLE_INPUT, throwHeld: true, aim };
      this.aimPoint = null;
      const skill = skillOf(s);
      this.wait = skill.waitMin + this.rng() * skill.waitRandom;
      return { ...IDLE_INPUT, throwHeld: false, aim };
    }
    const canDown = !s.can.upright || s.taya.carrying;
    if (!canDown && this.canWasDown && s.playerRole === 'taya') {
      // Against a player taya, nobody throws the instant the can is back up: that gives the taya a window.
      this.wait = Math.max(this.wait, skillOf(s).waitMin * (0.5 + this.rng()));
    }
    this.canWasDown = canDown;
    if (canDown) return IDLE_INPUT;
    this.wait -= dt;
    if (this.wait > 0) return IDLE_INPUT;

    const spread = skillOf(s).aimNoise;
    const noise = () => (this.rng() - 0.5) * spread;
    this.aimPoint = { x: s.can.pos.x + noise(), z: s.can.pos.z + noise() };
    const wanted = distance(me.pos, s.can.pos) + 1.5;
    const fraction = (wanted - TUNING.minThrow) / (TUNING.maxThrow - TUNING.minThrow);
    this.holdLeft = clamp(fraction, 0.05, 1) * TUNING.fullCharge;
    return { ...IDLE_INPUT, throwHeld: true, aim: this.aimPoint };
  }

  private thinkRetrieve(s: TumbangState, me: Thrower, dt: number): InputCommand {
    // Waiting forever deadlocks against a taya that camps by the slippers: accept more risk over time.
    const daring = this.waited * skillOf(s).bravery;
    if (isSafeToRetrieve(s, me, daring)) return moveToward(me.pos, me.slipper.pos, this.escape(s, me));
    this.waited += dt;
    if (me.pos.z < FIELD.throwLineZ + 0.5) return moveToward(me.pos, { x: me.pos.x, z: FIELD.throwLineZ + 1.5 });
    return IDLE_INPUT;
  }
}

/** The taya is busy if someone else past the line is closer to it than this thrower's slipper. */
function tayaBusyElsewhere(s: TumbangState, me: Thrower): boolean {
  const toSlipper = distance(s.taya.pos, me.slipper.pos);
  return toSlipper > BUSY_DISTANCE && s.throwers.some(
    (t) => t !== me && !t.out && t.pos.z < FIELD.throwLineZ && distance(t.pos, s.taya.pos) < toSlipper,
  );
}

/** Where a sliding can will come to rest (friction slows it in proportion to its speed). */
function canRestPoint(s: TumbangState): Vec2 {
  const p = add(s.can.pos, scale(s.can.vel, 1 / TUNING.canFriction));
  return {
    x: clamp(p.x, -FIELD.halfWidth, FIELD.halfWidth),
    z: clamp(p.z, FIELD.minZ, FIELD.throwLineZ - 0.5),
  };
}

/** Average run speed for a retrieve: sprint doesn't last the whole trip. */
const RUN_SPEED = TUNING.throwerSpeed * 1.15;
/** Slack in the race estimate: a roll buys a little time. */
const RACE_MARGIN = 0.3;

/**
 * Whether this thrower can fetch its slipper and get back behind the line before the taya
 * can tag it. Slippers land near the can, so the taya restoring the can is usually standing
 * on the way back: the whole trip has to fit before the taya is free and reaches that path.
 * The taya can only tag with the can standing, so a fallen can buys time: the taya must
 * fetch it and carry it home first.
 */
export function isSafeToRetrieve(s: TumbangState, me: Thrower, daring = 0): boolean {
  if (tayaBusyElsewhere(s, me)) return true;
  const { taya, can } = s;
  const speed = tayaSpeedOf(s);
  let busy = 0;
  let from = taya.pos;
  if (taya.carrying) {
    busy = distance(taya.pos, CAN_HOME) / speed;
    from = CAN_HOME;
  } else if (!can.upright) {
    const rest = canRestPoint(s);
    busy = (distance(taya.pos, rest) + distance(rest, CAN_HOME)) / speed;
    from = CAN_HOME;
  }
  const slipper = me.slipper.pos;
  const back = { x: slipper.x, z: FIELD.throwLineZ };
  const myTrip = (distance(me.pos, slipper) + distance(slipper, back)) / RUN_SPEED;
  const tayaReach = busy + distanceToSegment(from, slipper, back) / speed;
  return myTrip < tayaReach + RACE_MARGIN + daring;
}

/** Where the taya should stand while guarding: between the can and the nearest slipper on the ground. */
export function guardPoint(s: TumbangState, reach: number): Vec2 {
  let nearest: Vec2 | null = null;
  for (const t of s.throwers) {
    if (t.out || t.slipper.state !== 'ground') continue;
    if (!nearest || distance(t.slipper.pos, s.can.pos) < distance(nearest, s.can.pos)) nearest = t.slipper.pos;
  }
  if (!nearest) return GUARD_SPOT;
  const d = distance(s.can.pos, nearest);
  if (d < 1e-6) return { ...s.can.pos };
  return add(s.can.pos, scale(directionTo(s.can.pos, nearest), Math.min(reach, d * 0.6)));
}

/**
 * How much trouble a thrower past the line is in: seconds the thrower needs to get back
 * behind the line, minus seconds the taya needs to reach them. Higher is more exposed.
 */
export function exposure(s: TumbangState, t: Thrower, tayaSpeed: number): number {
  const back = (FIELD.throwLineZ - t.pos.z) / TUNING.throwerSpeed;
  const reach = distance(t.pos, s.taya.pos) / tayaSpeed;
  return back - reach;
}

/**
 * The taya ("it"): restores the can when it falls. Otherwise chases the most exposed
 * thrower past the line, or guards the nearest slipper on the ground and now and then
 * fakes a chase toward the line to bait throwers out.
 */
export class TayaBrain {
  private fakeIn: number;
  private fakeLeft = 0;
  private fakeTarget: Vec2 = GUARD_SPOT;

  constructor(private readonly rng: () => number = Math.random) {
    this.fakeIn = 2 + rng() * 3;
  }

  think(s: TumbangState, dt: number): InputCommand {
    const { taya, can } = s;
    if (!can.upright && !taya.carrying) return moveToward(taya.pos, can.pos);
    if (taya.carrying) return moveToward(taya.pos, CAN_HOME);

    const tune = tuningFor(s.level);
    let prey: Thrower | null = null;
    for (const t of s.throwers) {
      if (t.out || t.pos.z >= FIELD.throwLineZ) continue;
      if (!prey || exposure(s, t, tune.tayaSpeed) > exposure(s, prey, tune.tayaSpeed)) prey = t;
    }
    if (prey) {
      this.fakeLeft = 0;
      return moveToward(taya.pos, prey.pos);
    }

    if (this.fakeLeft > 0) {
      this.fakeLeft -= dt;
      return moveToward(taya.pos, this.fakeTarget);
    }
    this.fakeIn -= dt;
    if (this.fakeIn <= 0) {
      this.startFake(s);
      this.fakeIn = tune.fakeEvery * (0.6 + this.rng() * 0.8);
      return moveToward(taya.pos, this.fakeTarget);
    }
    return moveToward(taya.pos, guardPoint(s, tune.guardReach));
  }

  /** A quick lunge at the line in front of a random thrower. */
  private startFake(s: TumbangState): void {
    const active = s.throwers.filter((t) => !t.out);
    const pick = active[Math.floor(this.rng() * active.length)];
    const x = pick ? pick.pos.x : 0;
    this.fakeTarget = { x: clamp(x, -FIELD.halfWidth, FIELD.halfWidth), z: FIELD.throwLineZ - 0.3 };
    this.fakeLeft = FAKE_TIME;
  }

  /** True while a fake chase is under way. */
  get faking(): boolean {
    return this.fakeLeft > 0;
  }
}
