import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { add, clamp, copy, directionTo, distance, length, normalize, scale, sub } from '../../core/vec2';
import { createBurst, createStamina, stepBurst, stepStamina, type Burst, type Stamina } from '../../core/stamina';
import { distanceToSegment } from '../../entities/collision';
import { ramp, starsFor, type StarThresholds } from '../../core/scoring';

/** Throwers stand behind throwLineZ (larger z); the can sits at CAN_HOME inside its circle. */
export const FIELD = { halfWidth: 9, minZ: -9, maxZ: 11, throwLineZ: 6, circleRadius: 1 } as const;
export const CAN_HOME: Readonly<Vec2> = { x: 0, z: 0 };

export const TUNING = {
  throwerSpeed: 4.6,
  tayaSpeed: 4.1,
  tagRadius: 0.7,
  pickupRadius: 0.7,
  grabRadius: 0.6,
  /** A player taya steers with 8-way keys, so it gets a wider grab and drops the can anywhere in its circle. */
  playerGrabRadius: 1,
  canHitRadius: 0.55,
  slipperSpeed: 16,
  minThrow: 3,
  maxThrow: 15,
  fullCharge: 1,
  /** A knocked can slides about kick / friction meters (~7 m): far enough to give a retrieval window. */
  canFriction: 2,
  canKickSpeed: 14,
  roundTime: 90,
  sprintMultiplier: 1.3,
  /** Dodge roll: a quick dash during which the taya can't tag you. */
  rollTime: 0.3,
  rollSpeed: 11,
  rollCooldown: 1.4,
  /** Releasing the throw with charge in this band (fraction of fullCharge) is a sweet-spot throw. */
  sweetMin: 0.6,
  sweetMax: 0.78,
  /** Sweet-spot throws fly faster and clip the can from further off. */
  sweetSpeedMultiplier: 1.5,
  sweetCanHitRadius: 0.85,
  /** Playing taya: seconds a tagged thrower sits out before rejoining behind the line. */
  respawnTime: 2.5,
} as const;

/** Whether releasing with this much charge makes a sweet-spot throw. */
export const inSweetSpot = (charge: number): boolean => {
  const f = charge / TUNING.fullCharge;
  return f >= TUNING.sweetMin && f <= TUNING.sweetMax;
};

/** Score for 1, 2 and 3 stars. Score = knocks x 2 + safe grabs. */
export const STAR_THRESHOLDS: StarThresholds = [4, 8, 12];
/** Playing taya: tags for 1, 2 and 3 stars. */
export const TAYA_STAR_THRESHOLDS: StarThresholds = [4, 7, 10];
/** Each of the player's knocks raises the level, up to this. */
export const MAX_LEVEL = 5;

export interface LevelTuning {
  /** Faster means less time to grab slippers. */
  tayaSpeed: number;
  /** Average seconds between the taya's fake chases while guarding. */
  fakeEvery: number;
  /** How far from the can, toward the nearest slipper on the ground, the taya stands guard. */
  guardReach: number;
}

export function tuningFor(level: number): LevelTuning {
  return {
    tayaSpeed: ramp(level, MAX_LEVEL, TUNING.tayaSpeed, 5.4),
    fakeEvery: ramp(level, MAX_LEVEL, 5, 2.5),
    guardReach: ramp(level, MAX_LEVEL, 1.6, 2.8),
  };
}

/** Level the taya plays at. As taya, the player's speed stays at level 0 and the level drives the throwers. */
export const tayaLevel = (s: TumbangState): number => (s.playerRole === 'taya' ? 0 : s.level);
export const tayaSpeedOf = (s: TumbangState): number => tuningFor(tayaLevel(s)).tayaSpeed;

/** The player's score: knocks x 2 + safe grabs as thrower, tags as taya. */
export const tumbangScore = (s: TumbangState): number => (s.playerRole === 'taya' ? s.tags : s.knocks * 2 + s.saves);
export const tumbangStars = (s: TumbangState) =>
  starsFor(tumbangScore(s), s.playerRole === 'taya' ? TAYA_STAR_THRESHOLDS : STAR_THRESHOLDS);

export const PLAYER_ID = 'player';
export const TAYA_ID = 'taya';

export interface Slipper {
  state: 'held' | 'flying' | 'ground';
  pos: Vec2;
  from: Vec2;
  target: Vec2;
  /** Thrown from the sweet spot: faster and more forgiving. */
  sweet?: boolean;
}

export interface Thrower {
  id: string;
  pos: Vec2;
  slipper: Slipper;
  /** Seconds the throw button has been held while able to throw. */
  charge: number;
  chargeHeld: boolean;
  out: boolean;
  /** Playing taya: seconds until a tagged thrower rejoins. */
  respawnIn: number;
  /** Picked up a slipper in front of the line and hasn't made it back yet. */
  retrieving: boolean;
  stamina: Stamina;
  sprinting: boolean;
  roll: Burst;
  rollDir: Vec2;
}

export type TumbangRole = 'thrower' | 'taya';

export interface TumbangState {
  playerRole: TumbangRole;
  throwers: Thrower[];
  taya: { pos: Vec2; carrying: boolean };
  can: { pos: Vec2; upright: boolean; vel: Vec2 };
  timeLeft: number;
  over: boolean;
  playerTagged: boolean;
  /** Player's stats as thrower. */
  knocks: number;
  saves: number;
  /** Player's tags as taya. */
  tags: number;
  /** Difficulty; rises with each of the player's knocks (as taya: each tag). */
  level: number;
}

export type TumbangEvent =
  | { kind: 'thrown' | 'sweetThrow' | 'knocked' | 'pickedUp' | 'safe' | 'tagged' | 'rolled'; id: string }
  | { kind: 'rejoined'; id: string }
  | { kind: 'canReset' | 'timeUp' };

export const throwRange = (charge: number): number =>
  TUNING.minThrow + (TUNING.maxThrow - TUNING.minThrow) * clamp(charge / TUNING.fullCharge, 0, 1);

const clampField = (p: Vec2): Vec2 => ({
  x: clamp(p.x, -FIELD.halfWidth, FIELD.halfWidth),
  z: clamp(p.z, FIELD.minZ, FIELD.maxZ),
});

function newThrower(id: string, x: number): Thrower {
  const pos = { x, z: FIELD.throwLineZ + 2 };
  return {
    id,
    pos,
    slipper: { state: 'held', pos: copy(pos), from: copy(pos), target: copy(pos) },
    charge: 0,
    chargeHeld: false,
    out: false,
    respawnIn: 0,
    retrieving: false,
    stamina: createStamina(),
    sprinting: false,
    roll: createBurst(),
    rollDir: { x: 0, z: 1 },
  };
}

/** As taya the player throws nothing: every thrower is a computer one. */
export function createTumbangState(aiIds: string[], playerRole: TumbangRole = 'thrower'): TumbangState {
  const xs = playerRole === 'taya' ? [0, -4, 4, -7, 7] : [-3.5, 3.5, -6, 6];
  const ai = aiIds.map((id, i) => newThrower(id, xs[i % xs.length]));
  return {
    playerRole,
    throwers: playerRole === 'taya' ? ai : [newThrower(PLAYER_ID, 0), ...ai],
    taya: { pos: { x: 0, z: 1.8 }, carrying: false },
    can: { pos: copy(CAN_HOME), upright: true, vel: { x: 0, z: 0 } },
    timeLeft: TUNING.roundTime,
    over: false,
    playerTagged: false,
    knocks: 0,
    saves: 0,
    tags: 0,
    level: 0,
  };
}

/** Advances the round by dt. Mutates state; returns what happened this tick. */
export function stepTumbang(
  s: TumbangState,
  inputs: Readonly<Record<string, InputCommand>>,
  dt: number,
): TumbangEvent[] {
  const events: TumbangEvent[] = [];
  if (s.over) return events;
  s.timeLeft = Math.max(0, s.timeLeft - dt);
  for (const t of s.throwers) if (t.out && t.respawnIn > 0) rejoin(t, dt, events);

  const active = s.throwers.filter((t) => !t.out);
  for (const t of active) {
    const cmd = inputs[t.id] ?? IDLE_INPUT;
    moveThrower(t, cmd, dt, events);
    updateThrow(t, cmd, dt, events);
  }
  for (const t of active) updateSlipper(s, t, dt, events);
  updateCan(s, dt);
  for (const t of active) updatePickup(s, t, events);
  updateTaya(s, inputs[TAYA_ID] ?? IDLE_INPUT, dt, events);
  checkTags(s, events);

  if (!s.over && s.timeLeft === 0) {
    s.over = true;
    events.push({ kind: 'timeUp' });
  }
  return events;
}

/** A tagged thrower (taya mode only) waits out respawnTime, then returns behind the line with its slipper. */
function rejoin(t: Thrower, dt: number, events: TumbangEvent[]): void {
  t.respawnIn = Math.max(0, t.respawnIn - dt);
  if (t.respawnIn > 0) return;
  const fresh = newThrower(t.id, clamp(t.pos.x, -FIELD.halfWidth + 1, FIELD.halfWidth - 1));
  Object.assign(t, fresh);
  events.push({ kind: 'rejoined', id: t.id });
}

function moveThrower(t: Thrower, cmd: InputCommand, dt: number, events: TumbangEvent[]): void {
  const moving = length(cmd.move) > 0.1;
  if (stepBurst(t.roll, cmd.dodge, TUNING.rollTime, TUNING.rollCooldown, dt)) {
    // Roll where you're heading; standing still, roll back toward the line.
    t.rollDir = moving ? normalize(cmd.move) : { x: 0, z: 1 };
    events.push({ kind: 'rolled', id: t.id });
  }
  t.sprinting = stepStamina(t.stamina, cmd.sprint, moving && t.roll.active === 0, dt);
  const velocity = t.roll.active > 0
    ? scale(t.rollDir, TUNING.rollSpeed)
    : scale(cmd.move, TUNING.throwerSpeed * (t.sprinting ? TUNING.sprintMultiplier : 1));
  t.pos = clampField(add(t.pos, scale(velocity, dt)));
}

function updateThrow(t: Thrower, cmd: InputCommand, dt: number, events: TumbangEvent[]): void {
  const canThrow = t.slipper.state === 'held' && t.pos.z >= FIELD.throwLineZ;
  if (!canThrow) {
    t.charge = 0;
  } else if (cmd.throwHeld) {
    t.charge = Math.min(TUNING.fullCharge, t.charge + dt);
  } else if (t.chargeHeld && t.charge > 0) {
    let dir = cmd.aim ? directionTo(t.pos, cmd.aim) : { x: 0, z: -1 };
    if (dir.x === 0 && dir.z === 0) dir = { x: 0, z: -1 };
    const target = clampField(add(t.pos, scale(dir, throwRange(t.charge))));
    const sweet = inSweetSpot(t.charge);
    t.slipper = { state: 'flying', pos: copy(t.pos), from: copy(t.pos), target, sweet };
    t.charge = 0;
    events.push({ kind: 'thrown', id: t.id });
    if (sweet) events.push({ kind: 'sweetThrow', id: t.id });
  }
  t.chargeHeld = cmd.throwHeld;
}

function updateSlipper(s: TumbangState, t: Thrower, dt: number, events: TumbangEvent[]): void {
  const sl = t.slipper;
  if (sl.state === 'held') {
    sl.pos = copy(t.pos);
    return;
  }
  if (sl.state !== 'flying') return;

  const prev = copy(sl.pos);
  const remaining = distance(sl.pos, sl.target);
  const stepLen = TUNING.slipperSpeed * (sl.sweet ? TUNING.sweetSpeedMultiplier : 1) * dt;
  const dir = normalize(sub(sl.target, sl.pos));
  if (stepLen >= remaining) {
    sl.pos = copy(sl.target);
    sl.state = 'ground';
  } else {
    sl.pos = add(sl.pos, scale(dir, stepLen));
  }

  if (s.can.upright && distanceToSegment(s.can.pos, prev, sl.pos) < (sl.sweet ? TUNING.sweetCanHitRadius : TUNING.canHitRadius)) {
    s.can.upright = false;
    s.can.vel = scale(dir, TUNING.canKickSpeed);
    if (t.id === PLAYER_ID) {
      s.knocks += 1;
      s.level = Math.min(MAX_LEVEL, s.level + 1);
    }
    events.push({ kind: 'knocked', id: t.id });
  }
}

function updateCan(s: TumbangState, dt: number): void {
  const can = s.can;
  if (can.upright || s.taya.carrying) return;
  can.pos = add(can.pos, scale(can.vel, dt));
  can.pos = {
    x: clamp(can.pos.x, -FIELD.halfWidth, FIELD.halfWidth),
    z: clamp(can.pos.z, FIELD.minZ, FIELD.throwLineZ - 0.5),
  };
  can.vel = scale(can.vel, Math.max(0, 1 - TUNING.canFriction * dt));
}

function updatePickup(s: TumbangState, t: Thrower, events: TumbangEvent[]): void {
  if (t.slipper.state === 'ground' && distance(t.pos, t.slipper.pos) < TUNING.pickupRadius) {
    t.slipper.state = 'held';
    t.retrieving = t.pos.z < FIELD.throwLineZ;
    events.push({ kind: 'pickedUp', id: t.id });
  }
  if (t.retrieving && t.pos.z >= FIELD.throwLineZ) {
    t.retrieving = false;
    if (t.id === PLAYER_ID) s.saves += 1;
    events.push({ kind: 'safe', id: t.id });
  }
}

function updateTaya(s: TumbangState, cmd: InputCommand, dt: number, events: TumbangEvent[]): void {
  const taya = s.taya;
  const moved = add(taya.pos, scale(cmd.move, tayaSpeedOf(s) * dt));
  // The taya may not cross the throw line.
  taya.pos = {
    x: clamp(moved.x, -FIELD.halfWidth, FIELD.halfWidth),
    z: clamp(moved.z, FIELD.minZ, FIELD.throwLineZ - 0.3),
  };

  const asPlayer = s.playerRole === 'taya';
  const grab = asPlayer ? TUNING.playerGrabRadius : TUNING.grabRadius;
  const dropAt = asPlayer ? FIELD.circleRadius : 0.4;
  if (!s.can.upright && !taya.carrying && distance(taya.pos, s.can.pos) < grab) {
    taya.carrying = true;
    s.can.vel = { x: 0, z: 0 };
  }
  if (taya.carrying) {
    s.can.pos = copy(taya.pos);
    if (distance(taya.pos, CAN_HOME) < dropAt) {
      taya.carrying = false;
      s.can = { pos: copy(CAN_HOME), upright: true, vel: { x: 0, z: 0 } };
      events.push({ kind: 'canReset' });
    }
  }
}

/** The taya can only tag while the can stands in its circle, and only throwers past the line. */
function checkTags(s: TumbangState, events: TumbangEvent[]): void {
  if (!s.can.upright || s.taya.carrying) return;
  for (const t of s.throwers) {
    if (t.out || t.pos.z >= FIELD.throwLineZ || t.roll.active > 0) continue;
    if (distance(t.pos, s.taya.pos) >= TUNING.tagRadius) continue;
    events.push({ kind: 'tagged', id: t.id });
    if (t.id === PLAYER_ID) {
      s.playerTagged = true;
      s.over = true;
      return;
    }
    t.out = true;
    if (s.playerRole === 'taya') {
      s.tags += 1;
      s.level = Math.min(MAX_LEVEL, s.level + 1);
      t.respawnIn = TUNING.respawnTime;
    }
  }
}
