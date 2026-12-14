import type { InputCommand, Vec2 } from '../../core/types';
import { clamp, copy, directionTo, distance, length, normalize } from '../../core/vec2';
import { createBurst, createStamina, stepBurst, stepStamina, type Burst, type Stamina } from '../../core/stamina';
import { ramp, starsFor, type StarThresholds } from '../../core/scoring';

export type Team = 'blue' | 'red';
export type ParticipantStatus = 'active' | 'prisoner';
/** Players per team: the 3v3 and 5v5 modes. */
export type TeamSize = 3 | 5;

/** Barangay street arena running along z. Blue is at -z, Red is at +z. */
export interface Arena {
  readonly halfWidth: number;
  readonly halfLength: number;
  readonly blueBase: Readonly<Vec2>;
  readonly redBase: Readonly<Vec2>;
  readonly baseRadius: number;
  /** Blue's prison (holds captured Red players), next to Blue's base. */
  readonly bluePrison: Readonly<Vec2>;
  /** Red's prison (holds captured Blue players), next to Red's base. */
  readonly redPrison: Readonly<Vec2>;
  readonly prisonRadius: number;
}

const ARENA_3V3: Arena = {
  halfWidth: 7.5,
  halfLength: 11,
  blueBase: { x: 0, z: -9.5 },
  redBase: { x: 0, z: 9.5 },
  baseRadius: 1.6,
  bluePrison: { x: 4.8, z: -8.5 },
  redPrison: { x: -4.8, z: 8.5 },
  prisonRadius: 1.45,
};

/** About 20% wider and longer than 3v3, with bases and prisons moved out to match. */
const ARENA_5V5: Arena = {
  halfWidth: 9,
  halfLength: 13.2,
  blueBase: { x: 0, z: -11.4 },
  redBase: { x: 0, z: 11.4 },
  baseRadius: 1.6,
  bluePrison: { x: 5.8, z: -10.2 },
  redPrison: { x: -5.8, z: 10.2 },
  prisonRadius: 1.6,
};

export const arenaFor = (teamSize: TeamSize): Arena => (teamSize === 5 ? ARENA_5V5 : ARENA_3V3);

export const TUNING = {
  playerSpeed: 5.2,
  aiBaseSpeed: 3.9,
  aiMaxSpeed: 5.0,
  sprintMultiplier: 1.38,
  dodgeTime: 0.2,
  dodgeSpeed: 12.5,
  dodgeCooldown: 1.15,
  tagRadius: 0.85,
  rescueRadius: 1.15,
  /** Minimum difference in baseTouchTime (seconds) required for a decisive tag; closer is a tie. */
  recencyTieEps: 0.05,
  /** Grace period (invulnerable to tags) after round start or rescue. */
  startGrace: 0.9,
  rescueGrace: 2.0,
  /** Seconds away from own base before touching it again emits a 'recharged' feedback event. */
  rechargeNotifyAge: 1.4,
  roundTime: 90,
} as const;

export const PLAYER_ID = 'blue-0';
export const MAX_LEVEL = 6;

/** Points needed for 1, 2 and 3 stars. 5v5 has more tags and rescues to go around. */
export const STAR_THRESHOLDS: Record<TeamSize, StarThresholds> = {
  3: [4, 8, 12],
  5: [6, 12, 18],
};

export interface LevelTuning {
  aiSpeed: number;
  /** Seconds between AI tactical re-evaluations. */
  reaction: number;
  /** Seconds ahead AI leads target movement when intercepting. */
  lead: number;
  /** How aggressively AI sprints during chases/evasions (0..1). */
  aggression: number;
}

export function tuningFor(level: number): LevelTuning {
  return {
    aiSpeed: ramp(level, MAX_LEVEL, TUNING.aiBaseSpeed, TUNING.aiMaxSpeed),
    reaction: ramp(level, MAX_LEVEL, 0.22, 0.08),
    lead: ramp(level, MAX_LEVEL, 0.05, 0.28),
    aggression: ramp(level, MAX_LEVEL, 0.35, 0.9),
  };
}

export interface Participant {
  id: string;
  team: Team;
  slot: number;
  isPlayer: boolean;
  pos: Vec2;
  vel: Vec2;
  status: ParticipantStatus;
  /** Simulation elapsed time when this participant last touched their own base. */
  baseTouchTime: number;
  /** Seconds of tag immunity (e.g., right after round reset or rescue). */
  grace: number;
  stamina: Stamina;
  sprinting: boolean;
  dodge: Burst;
  dodgeDir: Vec2;
}

export type AgawanEvent =
  | { kind: 'tagged'; actorId: string; targetId: string; team: Team; at: Vec2 }
  | { kind: 'rescued'; actorId: string; targetId: string; team: Team; at: Vec2 }
  | { kind: 'captured'; actorId: string; team: Team; at: Vec2; wipeout: boolean }
  | { kind: 'recharged'; actorId: string; team: Team; at: Vec2 }
  | { kind: 'dodged'; actorId: string; at: Vec2 }
  | { kind: 'timeUp' };

export interface AgawanState {
  teamSize: TeamSize;
  arena: Arena;
  participants: Participant[];
  elapsed: number;
  timeLeft: number;
  blueScore: number;
  redScore: number;
  playerTags: number;
  playerRescues: number;
  blueTags: number;
  redTags: number;
  level: number;
  over: boolean;
}

export const ownBase = (arena: Arena, team: Team): Readonly<Vec2> => (team === 'blue' ? arena.blueBase : arena.redBase);
export const enemyBase = (arena: Arena, team: Team): Readonly<Vec2> => (team === 'blue' ? arena.redBase : arena.blueBase);
/** Prison where captured members of `team` are held (next to the enemy base). */
export const prisonFor = (arena: Arena, team: Team): Readonly<Vec2> => (team === 'blue' ? arena.redPrison : arena.bluePrison);

export function isInOwnBase(arena: Arena, p: Participant): boolean {
  return distance(p.pos, ownBase(arena, p.team)) <= arena.baseRadius;
}

export function isInEnemyBase(arena: Arena, p: Participant): boolean {
  return distance(p.pos, enemyBase(arena, p.team)) <= arena.baseRadius;
}

/**
 * Classic Agawan Base recency rule: an active player can tag an active opponent
 * outside the opponent's own base (and not in grace) if they touched their own base
 * strictly more recently than the opponent (beyond recencyTieEps).
 */
export function canTag(arena: Arena, attacker: Participant, target: Participant): boolean {
  if (attacker.team === target.team) return false;
  if (attacker.status !== 'active' || target.status !== 'active') return false;
  if (target.grace > 0) return false;
  if (isInOwnBase(arena, target)) return false;
  return attacker.baseTouchTime > target.baseTouchTime + TUNING.recencyTieEps;
}

export function getPlayer(s: AgawanState): Participant {
  return s.participants[0];
}

/** Team base captures (x3) + player rescues + player tags. */
export function agawanScore(s: AgawanState): number {
  return s.blueScore * 3 + s.playerRescues + s.playerTags;
}

export function agawanStars(s: AgawanState) {
  return starsFor(agawanScore(s), STAR_THRESHOLDS[s.teamSize]);
}

/** Spawn spots per slot: x, and how far in front of the own base (toward midfield). */
const SPAWN_OFFSETS: readonly { x: number; ahead: number }[] = [
  { x: 0, ahead: 1.4 },
  { x: -2.4, ahead: 0.9 },
  { x: 2.4, ahead: 0.9 },
  { x: -4.4, ahead: 2.0 },
  { x: 4.4, ahead: 2.0 },
];

const PRISON_SLOTS: readonly Vec2[] = [
  { x: 0, z: 0 },
  { x: -0.65, z: 0.45 },
  { x: 0.65, z: -0.45 },
  { x: 0.65, z: 0.45 },
  { x: -0.65, z: -0.45 },
];

function prisonSlotPos(arena: Arena, team: Team, slot: number): Vec2 {
  const center = prisonFor(arena, team);
  const off = PRISON_SLOTS[slot % PRISON_SLOTS.length];
  return { x: center.x + off.x, z: center.z + off.z };
}

function spawnPos(arena: Arena, team: Team, slot: number): Vec2 {
  const base = ownBase(arena, team);
  const off = SPAWN_OFFSETS[slot % SPAWN_OFFSETS.length];
  return { x: base.x + off.x, z: base.z + (team === 'blue' ? off.ahead : -off.ahead) };
}

function makeParticipant(arena: Arena, team: Team, slot: number, isPlayer: boolean): Participant {
  return {
    id: `${team}-${slot}`,
    team,
    slot,
    isPlayer,
    pos: spawnPos(arena, team, slot),
    vel: { x: 0, z: 0 },
    status: 'active',
    baseTouchTime: 0,
    grace: TUNING.startGrace,
    stamina: createStamina(),
    sprinting: false,
    dodge: createBurst(),
    dodgeDir: { x: 0, z: team === 'blue' ? 1 : -1 },
  };
}

export function createAgawanState(teamSize: TeamSize = 3): AgawanState {
  const arena = arenaFor(teamSize);
  const participants: Participant[] = [];
  for (const team of ['blue', 'red'] as const) {
    for (let slot = 0; slot < teamSize; slot++) {
      participants.push(makeParticipant(arena, team, slot, team === 'blue' && slot === 0));
    }
  }
  return {
    teamSize,
    arena,
    participants,
    elapsed: 0,
    timeLeft: TUNING.roundTime,
    blueScore: 0,
    redScore: 0,
    playerTags: 0,
    playerRescues: 0,
    blueTags: 0,
    redTags: 0,
    level: 0,
    over: false,
  };
}

export function resetPositions(s: AgawanState): void {
  for (const p of s.participants) {
    p.pos = spawnPos(s.arena, p.team, p.slot);
    p.vel = { x: 0, z: 0 };
    p.status = 'active';
    p.baseTouchTime = s.elapsed;
    p.grace = TUNING.startGrace;
    p.sprinting = false;
    p.stamina = createStamina();
    p.dodge = createBurst();
  }
}

function dodgeDirection(s: AgawanState, p: Participant, move: Vec2): Vec2 {
  if (length(move) > 0.1) return normalize(move);
  // Dodge away from the nearest threatening opponent, or forward toward enemy base.
  let nearest: Participant | null = null;
  let bestDist = Infinity;
  for (const other of s.participants) {
    if (canTag(s.arena, other, p)) {
      const d = distance(other.pos, p.pos);
      if (d < bestDist) {
        bestDist = d;
        nearest = other;
      }
    }
  }
  if (nearest) return directionTo(nearest.pos, p.pos);
  return { x: 0, z: p.team === 'blue' ? 1 : -1 };
}

function moveParticipant(
  s: AgawanState,
  p: Participant,
  cmd: InputCommand | undefined,
  aiSpeed: number,
  dt: number,
  events: AgawanEvent[],
): void {
  if (p.status !== 'active' || !cmd) {
    p.vel = { x: 0, z: 0 };
    p.sprinting = false;
    stepStamina(p.stamina, false, false, dt);
    return;
  }

  if (stepBurst(p.dodge, cmd.dodge, TUNING.dodgeTime, TUNING.dodgeCooldown, dt)) {
    p.dodgeDir = dodgeDirection(s, p, cmd.move);
    events.push({ kind: 'dodged', actorId: p.id, at: copy(p.pos) });
  }

  const moveLen = length(cmd.move);
  const dir = moveLen > 1 ? normalize(cmd.move) : cmd.move;
  const moving = moveLen > 0.08;
  p.sprinting = stepStamina(p.stamina, cmd.sprint, moving && p.dodge.active === 0, dt);

  const baseSpeed = p.isPlayer ? TUNING.playerSpeed : aiSpeed;
  let vx: number;
  let vz: number;
  if (p.dodge.active > 0) {
    vx = p.dodgeDir.x * TUNING.dodgeSpeed;
    vz = p.dodgeDir.z * TUNING.dodgeSpeed;
  } else {
    const speed = baseSpeed * (p.sprinting ? TUNING.sprintMultiplier : 1);
    vx = dir.x * speed;
    vz = dir.z * speed;
  }

  const { halfWidth, halfLength } = s.arena;
  const nx = clamp(p.pos.x + vx * dt, -halfWidth, halfWidth);
  const nz = clamp(p.pos.z + vz * dt, -halfLength, halfLength);
  p.vel = dt > 0 ? { x: (nx - p.pos.x) / dt, z: (nz - p.pos.z) / dt } : { x: 0, z: 0 };
  p.pos.x = nx;
  p.pos.z = nz;
}

function awardCapture(s: AgawanState, team: Team, actorId: string, at: Vec2, wipeout: boolean, events: AgawanEvent[]): void {
  if (team === 'blue') {
    s.blueScore += 1;
    s.level = Math.min(MAX_LEVEL, s.level + 1);
  } else {
    s.redScore += 1;
  }
  events.push({ kind: 'captured', actorId, team, at: copy(at), wipeout });
  resetPositions(s);
}

/** Advances the match by dt. Mutates state; returns all events that occurred this tick. */
export function stepAgawan(
  s: AgawanState,
  inputs: Readonly<Record<string, InputCommand>>,
  dt: number,
): AgawanEvent[] {
  const events: AgawanEvent[] = [];
  if (s.over) return events;

  s.elapsed += dt;
  s.timeLeft = Math.max(0, s.timeLeft - dt);

  const tune = tuningFor(s.level);
  for (const p of s.participants) {
    p.grace = Math.max(0, p.grace - dt);
    moveParticipant(s, p, inputs[p.id], tune.aiSpeed, dt, events);
  }

  // 1. Update own-base touches (refreshes recency timestamp).
  for (const p of s.participants) {
    if (p.status !== 'active') continue;
    if (isInOwnBase(s.arena, p)) {
      const age = s.elapsed - p.baseTouchTime;
      if (age >= TUNING.rechargeNotifyAge) {
        events.push({ kind: 'recharged', actorId: p.id, team: p.team, at: copy(p.pos) });
      }
      p.baseTouchTime = s.elapsed;
    }
  }

  // 2. Check enemy base capture (scores a point and resets the round).
  for (const p of s.participants) {
    if (p.status === 'active' && isInEnemyBase(s.arena, p)) {
      awardCapture(s, p.team, p.id, p.pos, false, events);
      if (s.timeLeft === 0) {
        s.over = true;
        events.push({ kind: 'timeUp' });
      }
      return events;
    }
  }

  // 3. Check prisoner rescues (active teammate touches captured teammate).
  for (const rescuer of s.participants) {
    if (rescuer.status !== 'active') continue;
    for (const prisoner of s.participants) {
      if (prisoner.team !== rescuer.team || prisoner.status !== 'prisoner') continue;
      if (distance(rescuer.pos, prisoner.pos) <= TUNING.rescueRadius) {
        prisoner.status = 'active';
        prisoner.grace = TUNING.rescueGrace;
        // Keep baseTouchTime stale so rescued players return to base to recharge rather than instant-tagging.
        prisoner.baseTouchTime = Math.min(prisoner.baseTouchTime, s.elapsed - 10);
        if (rescuer.isPlayer) s.playerRescues += 1;
        events.push({
          kind: 'rescued',
          actorId: rescuer.id,
          targetId: prisoner.id,
          team: rescuer.team,
          at: copy(prisoner.pos),
        });
      }
    }
  }

  // 4. Check recency-based tag collisions between active opponents.
  const blues = s.participants.filter((p) => p.team === 'blue' && p.status === 'active');
  const reds = s.participants.filter((p) => p.team === 'red' && p.status === 'active');
  for (const b of blues) {
    if (b.status !== 'active') continue;
    for (const r of reds) {
      if (r.status !== 'active') continue;
      if (distance(b.pos, r.pos) >= TUNING.tagRadius) continue;

      const blueTagsRed = canTag(s.arena, b, r);
      const redTagsBlue = canTag(s.arena, r, b);
      if (blueTagsRed && !redTagsBlue) {
        const at = copy(r.pos);
        r.status = 'prisoner';
        r.pos = prisonSlotPos(s.arena, r.team, r.slot);
        r.vel = { x: 0, z: 0 };
        r.sprinting = false;
        s.blueTags += 1;
        if (b.isPlayer) s.playerTags += 1;
        events.push({ kind: 'tagged', actorId: b.id, targetId: r.id, team: 'blue', at });
      } else if (redTagsBlue && !blueTagsRed) {
        const at = copy(b.pos);
        b.status = 'prisoner';
        b.pos = prisonSlotPos(s.arena, b.team, b.slot);
        b.vel = { x: 0, z: 0 };
        b.sprinting = false;
        s.redTags += 1;
        events.push({ kind: 'tagged', actorId: r.id, targetId: b.id, team: 'red', at });
      }
    }
  }

  // 5. Team wipeout check: if every member of a team are prisoners, the other team wins the round!
  const blueActive = s.participants.some((p) => p.team === 'blue' && p.status === 'active');
  const redActive = s.participants.some((p) => p.team === 'red' && p.status === 'active');
  if (!redActive) {
    awardCapture(s, 'blue', PLAYER_ID, s.arena.bluePrison, true, events);
  } else if (!blueActive) {
    awardCapture(s, 'red', 'red-0', s.arena.redPrison, true, events);
  }

  if (!s.over && s.timeLeft === 0) {
    s.over = true;
    events.push({ kind: 'timeUp' });
  }
  return events;
}
