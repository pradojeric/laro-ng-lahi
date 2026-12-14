import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../../core/types';
import { add, clamp, copy, directionTo, distance, length, normalize, scale, sub } from '../../../core/vec2';
import { createStamina, stepStamina, type Stamina } from '../../../core/stamina';
import { ramp, type Stars } from '../../../core/scoring';
import { aimedVelocity, kickWindowOf, stepShuttleAir, type Bounds, type KickTier, type Shuttle } from '../shuttle';
import { MAX_LEVEL, TUNING, windStrengthFor } from '../sim';

export const PLAYER_ID = 'player';

/** Barangay basketball court (centered at origin, long along z), fenced on all sides. */
export const RUMBLE_COURT: Readonly<Bounds> = { halfWidth: 7.5, halfDepth: 13 };

export const RUMBLE_TUNING = {
  kicksPerTurn: 2,
  setGoodVy: 6.2,
  setSweetVy: 6.55,
  /** Good passes float higher (more time) but scatter more around the target. */
  passGoodVy: 7.6,
  passSweetVy: 6.2,
  goodScatter: [1.0, 2.5] as const,
  sweetScatter: [0.6, 1.5] as const,
  serveDelay: 0.9,
  /** The wind gets one level stronger every this many seconds. */
  windRampEvery: 30,
  /** Walk speed of knocked-out players heading to the bench. */
  benchWalkSpeed: 3.2,
} as const;

/** Rivals: name and fixed skill level (index into the shared AI tuning ramp). */
export const RIVALS: ReadonlyArray<{ id: string; name: string; skill: number }> = [
  { id: 'jun', name: 'Jun', skill: 1 },
  { id: 'bea', name: 'Bea', skill: 2 },
  { id: 'migs', name: 'Migs', skill: 3 },
  { id: 'tess', name: 'Tess', skill: 4 },
  { id: 'paolo', name: 'Paolo', skill: 5 },
];

export interface RumbleActor {
  id: string;
  name: string;
  isPlayer: boolean;
  /** AI skill 0..MAX_LEVEL (unused for the player). */
  skill: number;
  pos: Vec2;
  vel: Vec2;
  stamina: Stamina;
  sprinting: boolean;
  kickHeld: boolean;
  kickBuffer: number;
  kickCooldown: number;
  alive: boolean;
  /** Final place once knocked out (or 1 for the winner). */
  place: number | null;
  /** Where a knocked-out player sits. */
  benchPos: Vec2;
}

export interface RumbleSipa extends Shuttle {
  /** Whose turn it is: only they can kick; a drop on their turn knocks them out. */
  turn: string;
  /** Kicks done this turn (0 = needs set, 1 = ready to pass). */
  touches: number;
  /** Who passed to the current turn's player (serves next if that player drops). */
  passer: string | null;
  lastTouch: string | null;
  sweetShot: boolean;
  serveTimer: number;
}

export interface RumbleState {
  actors: RumbleActor[];
  sipa: RumbleSipa;
  wind: Vec2;
  windTimer: number;
  windLevel: number;
  elapsed: number;
  over: boolean;
  won: boolean;
  /** The player's final place (1..6) once the match is over. */
  playerPlace: number | null;
  rngState: number;
}

export type RumbleEvent =
  | { kind: 'serve'; by: string; pos: Vec2 }
  | { kind: 'kick'; by: string; tier: KickTier; action: 'set' | 'pass'; target: string | null; pos: Vec2 }
  | { kind: 'whiff'; by: string }
  | { kind: 'drop'; by: string; pos: Vec2 }
  | { kind: 'out'; id: string; place: number; remaining: number }
  | { kind: 'gust'; wind: Vec2 }
  | { kind: 'windUp'; level: number }
  | { kind: 'gameOver'; won: boolean; place: number };

function nextRand(s: RumbleState): number {
  s.rngState = (Math.imul(1664525, s.rngState) + 1013904223) >>> 0;
  return s.rngState / 4294967296;
}

export function actorById(s: Readonly<RumbleState>, id: string): RumbleActor | undefined {
  return s.actors.find((a) => a.id === id);
}

export function aliveActors(s: Readonly<RumbleState>): RumbleActor[] {
  return s.actors.filter((a) => a.alive);
}

/** Stars by placement: 3rd = 1, 2nd = 2, win = 3. */
export function rumbleStars(place: number | null): Stars {
  if (place === null) return 0;
  return (place <= 3 ? 4 - place : 0) as Stars;
}

/** Best-score value: a win is 6, 6th place is 1. */
export function rumbleScore(place: number | null): number {
  return place === null ? 0 : 7 - place;
}

function newActor(id: string, name: string, isPlayer: boolean, skill: number, pos: Vec2, benchPos: Vec2): RumbleActor {
  return {
    id, name, isPlayer, skill,
    pos: copy(pos),
    vel: { x: 0, z: 0 },
    stamina: createStamina(),
    sprinting: false,
    kickHeld: false,
    kickBuffer: 0,
    kickCooldown: 0,
    alive: true,
    place: null,
    benchPos,
  };
}

export function createRumbleState(seed = 2024): RumbleState {
  const roster = [{ id: PLAYER_ID, name: 'Ikaw', skill: 0 }, ...RIVALS];
  const actors = roster.map((r, i) => {
    // Loose ring, player nearest the camera (+z).
    const a = (i / roster.length) * Math.PI * 2;
    const pos = { x: Math.sin(a) * 4.5, z: Math.cos(a) * 5.5 };
    const bench = { x: -(RUMBLE_COURT.halfWidth + 0.75), z: -5 + i * 2 };
    return newActor(r.id, r.name, r.id === PLAYER_ID, r.skill, pos, bench);
  });
  return {
    actors,
    sipa: {
      state: 'serve',
      pos: copy(actors[0].pos),
      y: 1.05,
      vel: { x: 0, z: 0 },
      vy: 0,
      turn: PLAYER_ID,
      touches: 0,
      passer: null,
      lastTouch: null,
      sweetShot: false,
      serveTimer: RUMBLE_TUNING.serveDelay,
    },
    wind: { x: 0, z: 0 },
    windTimer: 6,
    windLevel: 0,
    elapsed: 0,
    over: false,
    won: false,
    playerPlace: null,
    rngState: seed >>> 0 || 1,
  };
}

/**
 * Who a pass from `kicker` goes to: the player still in whose direction is closest to the stick,
 * or the nearest one with no stick input.
 */
export function pickTarget(s: Readonly<RumbleState>, kicker: Readonly<RumbleActor>, move: Readonly<Vec2>): RumbleActor | null {
  const others = s.actors.filter((a) => a.alive && a.id !== kicker.id);
  if (others.length === 0) return null;
  const aiming = length(move) > 0.1;
  const dir = aiming ? normalize(move) : null;
  let best: RumbleActor | null = null;
  let bestScore = -Infinity;
  for (const o of others) {
    const d = distance(kicker.pos, o.pos);
    let score: number;
    if (dir) {
      const to = directionTo(kicker.pos, o.pos);
      // Mostly angle; distance only breaks near-ties.
      score = (to.x * dir.x + to.z * dir.z) - d * 0.01;
    } else {
      score = -d;
    }
    if (score > bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

function clampToCourt(p: Vec2, margin = 0.35): Vec2 {
  const maxX = RUMBLE_COURT.halfWidth - margin;
  const maxZ = RUMBLE_COURT.halfDepth - margin;
  return { x: clamp(p.x, -maxX, maxX), z: clamp(p.z, -maxZ, maxZ) };
}

function moveActor(actor: RumbleActor, cmd: InputCommand, dt: number): void {
  if (!actor.alive) {
    // Knocked out: walk to the bench and sit.
    const d = distance(actor.pos, actor.benchPos);
    const stepLen = Math.min(d, RUMBLE_TUNING.benchWalkSpeed * dt);
    actor.vel = d > 0.05 ? scale(directionTo(actor.pos, actor.benchPos), RUMBLE_TUNING.benchWalkSpeed) : { x: 0, z: 0 };
    if (d > 0.001) actor.pos = add(actor.pos, scale(directionTo(actor.pos, actor.benchPos), stepLen));
    actor.sprinting = false;
    return;
  }
  const moving = length(cmd.move) > 0.1;
  actor.sprinting = stepStamina(actor.stamina, cmd.sprint, moving, dt);
  const base = actor.isPlayer ? TUNING.playerSpeed : ramp(actor.skill, MAX_LEVEL, TUNING.aiBaseSpeed, TUNING.aiMaxSpeed);
  const speed = base * (actor.sprinting ? TUNING.sprintMultiplier : 1);
  actor.vel = scale(moving ? normalize(cmd.move) : { x: 0, z: 0 }, speed);
  actor.pos = clampToCourt(add(actor.pos, scale(actor.vel, dt)));
}

function updateKickInput(actor: RumbleActor, cmd: InputCommand, dt: number): void {
  actor.kickCooldown = Math.max(0, actor.kickCooldown - dt);
  actor.kickBuffer = Math.max(0, actor.kickBuffer - dt);
  const pressed = cmd.action || cmd.throwHeld || cmd.dodge;
  if (pressed && !actor.kickHeld && actor.kickCooldown <= 0) actor.kickBuffer = TUNING.kickBuffer;
  actor.kickHeld = pressed;
}

/** Pushes every pair of players still in apart so nobody overlaps. */
function separateActors(s: RumbleState): void {
  const alive = aliveActors(s);
  const minDist = TUNING.bodyRadius * 2;
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i];
      const b = alive[j];
      const d = sub(b.pos, a.pos);
      const dist = length(d);
      if (dist >= minDist) continue;
      const n: Vec2 = dist > 1e-6 ? scale(d, 1 / dist) : { x: 1, z: 0 };
      const push = (minDist - dist) / 2;
      a.pos = clampToCourt(sub(a.pos, scale(n, push)));
      b.pos = clampToCourt(add(b.pos, scale(n, push)));
    }
  }
}

function updateWind(s: RumbleState, dt: number, events: RumbleEvent[]): void {
  const level = Math.min(MAX_LEVEL, Math.floor(s.elapsed / RUMBLE_TUNING.windRampEvery));
  if (level > s.windLevel) {
    s.windLevel = level;
    s.windTimer = 0;
    events.push({ kind: 'windUp', level });
  }
  s.windTimer -= dt;
  if (s.windTimer > 0) return;
  s.windTimer = ramp(s.windLevel, MAX_LEVEL, 7.5, 4.2);
  const strength = windStrengthFor(s.windLevel);
  const angle = nextRand(s) * Math.PI * 2;
  const mag = strength * (0.45 + 0.55 * nextRand(s));
  s.wind = { x: Math.cos(angle) * mag, z: Math.sin(angle) * mag };
  if (mag >= 0.45) events.push({ kind: 'gust', wind: copy(s.wind) });
}

function updateServe(s: RumbleState, dt: number, events: RumbleEvent[]): void {
  const { sipa } = s;
  const server = actorById(s, sipa.turn);
  if (!server) return;
  sipa.serveTimer = Math.max(0, sipa.serveTimer - dt);
  sipa.pos = copy(server.pos);
  sipa.y = 1.05 + Math.sin(sipa.serveTimer * 8) * 0.08;
  sipa.vel = { x: 0, z: 0 };
  sipa.vy = 0;
  if (sipa.serveTimer > 0) return;
  sipa.state = 'air';
  sipa.y = 1.0;
  sipa.vy = TUNING.serveTossVy;
  sipa.touches = 0;
  sipa.lastTouch = null;
  sipa.sweetShot = false;
  events.push({ kind: 'serve', by: server.id, pos: copy(sipa.pos) });
}

function launch(s: RumbleState, actor: RumbleActor, cmd: InputCommand, tier: KickTier, events: RumbleEvent[]): void {
  const { sipa } = s;
  const sweet = tier === 'sweet';
  const offset = sub(sipa.pos, actor.pos);
  sipa.touches += 1;
  const isSet = sipa.touches < RUMBLE_TUNING.kicksPerTurn;
  let target: RumbleActor | null = null;

  if (isSet) {
    const vy = sweet ? RUMBLE_TUNING.setSweetVy : RUMBLE_TUNING.setGoodVy;
    const jitter = sweet ? 0.35 : 0.85;
    const spot = clampToCourt({
      x: sipa.pos.x + cmd.move.x * 1.45 + offset.x * 0.45 + (nextRand(s) - 0.5) * jitter,
      z: sipa.pos.z + cmd.move.z * 1.45 + offset.z * 0.45 + (nextRand(s) - 0.5) * jitter,
    }, 1.1);
    sipa.vel = aimedVelocity(sipa, s.wind, spot, vy, sweet ? 0.75 : 0.45);
    sipa.vy = vy;
  } else {
    target = pickTarget(s, actor, cmd.move);
    const vy = sweet ? RUMBLE_TUNING.passSweetVy : RUMBLE_TUNING.passGoodVy;
    const [lo, hi] = sweet ? RUMBLE_TUNING.sweetScatter : RUMBLE_TUNING.goodScatter;
    const angle = nextRand(s) * Math.PI * 2;
    const mag = lo + (hi - lo) * nextRand(s);
    const aimAt = target ? target.pos : actor.pos;
    const spot = clampToCourt({ x: aimAt.x + Math.cos(angle) * mag, z: aimAt.z + Math.sin(angle) * mag }, 0.8);
    sipa.vel = aimedVelocity(sipa, s.wind, spot, vy, sweet ? 0.65 : 0.25);
    sipa.vy = vy;
    if (target) {
      sipa.turn = target.id;
      sipa.passer = actor.id;
      sipa.touches = 0;
    }
  }
  sipa.lastTouch = actor.id;
  sipa.sweetShot = sweet;
  events.push({
    kind: 'kick', by: actor.id, tier, action: isSet ? 'set' : 'pass', target: target ? target.id : null, pos: copy(sipa.pos),
  });
}

function tryKick(s: RumbleState, actor: RumbleActor, cmd: InputCommand, events: RumbleEvent[]): boolean {
  if (actor.kickBuffer <= 0 || actor.kickCooldown > 0) return false;
  if (s.sipa.state !== 'air' || actor.id !== s.sipa.turn || !actor.alive) return false;
  const window = kickWindowOf(s.sipa);
  if (distance(actor.pos, s.sipa.pos) <= TUNING.kickRadius && (window === 'sweet' || window === 'good')) {
    actor.kickBuffer = 0;
    actor.kickCooldown = TUNING.kickCooldown;
    launch(s, actor, cmd, window, events);
    return true;
  }
  if (actor.kickBuffer <= 0.017) {
    actor.kickBuffer = 0;
    actor.kickCooldown = TUNING.kickCooldown;
    events.push({ kind: 'whiff', by: actor.id });
  }
  return false;
}

function finish(s: RumbleState, won: boolean, place: number, events: RumbleEvent[]): void {
  s.over = true;
  s.won = won;
  s.playerPlace = place;
  s.sipa.state = 'dropped';
  events.push({ kind: 'gameOver', won, place });
}

function handleDrop(s: RumbleState, events: RumbleEvent[]): void {
  const { sipa } = s;
  const loser = actorById(s, sipa.turn);
  if (!loser) return;
  events.push({ kind: 'drop', by: loser.id, pos: copy(sipa.pos) });
  const place = aliveActors(s).length;
  loser.alive = false;
  loser.place = place;
  const remaining = aliveActors(s);
  events.push({ kind: 'out', id: loser.id, place, remaining: remaining.length });

  if (loser.isPlayer) {
    finish(s, false, place, events);
    return;
  }
  if (remaining.length === 1) {
    remaining[0].place = 1;
    finish(s, true, 1, events);
    return;
  }
  // The passer serves next; if the loser dropped their own serve, the next player still in does.
  const passer = sipa.passer ? actorById(s, sipa.passer) : undefined;
  const loserIdx = s.actors.indexOf(loser);
  const next = passer && passer.alive
    ? passer
    : s.actors.slice(loserIdx + 1).concat(s.actors.slice(0, loserIdx)).find((a) => a.alive)!;
  sipa.state = 'serve';
  sipa.turn = next.id;
  sipa.touches = 0;
  sipa.passer = null;
  sipa.serveTimer = RUMBLE_TUNING.serveDelay + 0.4;
}

/** Advances the Royal Rumble by dt seconds. Mutates state; returns events emitted this tick. */
export function stepRumble(
  s: RumbleState,
  inputs: Readonly<Record<string, InputCommand>>,
  dt: number,
): RumbleEvent[] {
  const events: RumbleEvent[] = [];
  if (s.over) return events;
  s.elapsed += dt;
  updateWind(s, dt, events);

  for (const a of s.actors) {
    const cmd = inputs[a.id] ?? IDLE_INPUT;
    moveActor(a, cmd, dt);
    if (a.alive) updateKickInput(a, cmd, dt);
  }
  separateActors(s);

  if (s.sipa.state === 'serve') {
    updateServe(s, dt, events);
    return events;
  }
  if (s.sipa.state !== 'air') return events;

  const kicker = actorById(s, s.sipa.turn);
  const cmd = (kicker && inputs[kicker.id]) ?? IDLE_INPUT;
  const kicked = kicker ? tryKick(s, kicker, cmd, events) : false;
  if (stepShuttleAir(s.sipa, s.wind, RUMBLE_COURT, dt)) {
    handleDrop(s, events);
  } else if (!kicked && kicker) {
    // A kick whose buffer was live as the sipa crossed into the window this tick still connects.
    tryKick(s, kicker, cmd, events);
  }
  return events;
}
