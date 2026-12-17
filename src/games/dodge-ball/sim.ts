import type { Vec2 } from '../../core/types';
import { add, clamp, distance, length, normalize, scale, sub } from '../../core/vec2';
import type { Stars } from '../../core/scoring';
import {
  BALL_RADIUS,
  COURT,
  DODGER_LIVES,
  DODGER_RADIUS,
  DODGER_SPEED,
  EVASION_SPEC,
  INVULN_SECONDS,
  NORTH_THROWER_ID,
  PLAYER_DODGER_ID,
  ROUND_SECONDS,
  SOUTH_THROWER_ID,
  THROW_SPEC,
  THROWER_SPEED,
  type ActionSlot,
  type DodgeBallEvent,
  type DodgeBallInput,
  type DodgeBallRole,
  type DodgeBallState,
  type Dodger,
  type EvasionKind,
  type ThrowKind,
  type Thrower,
} from './types';

export * from './types';

const DODGER_SPAWNS: Vec2[] = [
  { x: 0, z: 0 },
  { x: -3.2, z: -1.6 },
  { x: 3.2, z: 1.6 },
  { x: -3, z: 3.7 },
  { x: 3, z: -3.7 },
];

function makeDodger(id: string, isPlayer: boolean, pos: Vec2): Dodger {
  return {
    id,
    isPlayer,
    pos: { x: pos.x, z: pos.z },
    facing: { x: 0, z: 1 },
    lives: DODGER_LIVES,
    out: false,
    invuln: 0,
    evasion: 'none',
    evasionTimer: 0,
    evasionDuration: 0,
    dashDir: { x: 1, z: 0 },
    y: 0,
    cooldowns: { duck: 0, jump: 0, catch: 0, dash: 0 },
  };
}

function makeThrower(id: string, side: 'north' | 'south', isPlayer: boolean): Thrower {
  const z = side === 'north' ? -9.1 : 9.1;
  return {
    id,
    side,
    isPlayer,
    pos: { x: 0, z },
    facing: { x: 0, z: side === 'north' ? 1 : -1 },
    cooldowns: { high: 0, low: 0, fast: 0 },
  };
}

export function createDodgeBallState(playerRole: DodgeBallRole): DodgeBallState {
  const dodgers = DODGER_SPAWNS.map((pos, i) =>
    makeDodger(i === 0 ? PLAYER_DODGER_ID : `ai-dodger-${i}`, playerRole === 'dodger' && i === 0, pos));

  const south = makeThrower(SOUTH_THROWER_ID, 'south', playerRole === 'thrower');
  const north = makeThrower(NORTH_THROWER_ID, 'north', false);
  const starter = playerRole === 'thrower' ? south : north;

  return {
    playerRole,
    eliminated: [],
    timeLeft: ROUND_SECONDS,
    elapsed: 0,
    over: false,
    won: false,
    dodgers,
    throwers: [south, north],
    ball: {
      serial: 0, power: 0,
      phase: 'held',
      holderId: starter.id,
      fromId: null,
      targetThrowerId: null,
      pos: { x: starter.pos.x, z: starter.pos.z },
      vel: { x: 0, z: 0 },
      y: 0.72,
      kind: 'high',
      windupTimer: 0,
      windupDuration: 0,
      aimDir: { x: 0, z: starter.side === 'north' ? 1 : -1 },
      returnTimer: 0,
      dodgedBy: [],
    },
    cleanDodges: 0,
    dodgeStreak: 0,
    bestStreak: 0,
    hitsLanded: 0,
    eliminations: 0,
  };
}

/** True when a dodger's current evasion cleanly counters the incoming throw kind. */
export function doesEvasionBeatThrow(evasion: EvasionKind, throwKind: ThrowKind): boolean {
  if (evasion === 'dash') return true;
  if (evasion === 'duck' && throwKind === 'high') return true;
  if (evasion === 'jump' && throwKind === 'low') return true;
  return false;
}

function slotToEvasion(slot: ActionSlot): Exclude<EvasionKind, 'none'> {
  if (slot === 'slot1') return 'duck';
  if (slot === 'slot2') return 'jump';
  return slot === 'slot4' ? 'catch' : 'dash';
}

function slotToThrowKind(slot: ActionSlot): ThrowKind {
  if (slot === 'slot1') return 'high';
  if (slot === 'slot2') return 'low';
  return 'fast';
}

function oppositeThrower(state: DodgeBallState, throwerId: string | null): Thrower {
  const found = state.throwers.find((t) => t.id !== throwerId);
  return found ?? state.throwers[0];
}

function stepDodger(d: Dodger, input: DodgeBallInput | undefined, dt: number, events: DodgeBallEvent[]): void {
  if (d.out) return;

  d.invuln = Math.max(0, d.invuln - dt);
  d.cooldowns.catch = Math.max(0, d.cooldowns.catch - dt);
  d.cooldowns.duck = Math.max(0, d.cooldowns.duck - dt);
  d.cooldowns.jump = Math.max(0, d.cooldowns.jump - dt);
  d.cooldowns.dash = Math.max(0, d.cooldowns.dash - dt);

  const move = input?.move ?? { x: 0, z: 0 };
  if (length(move) > 0.05) {
    d.facing = normalize(move);
  }

  // Trigger Duck / Jump / Dash if requested and not already mid-evasion.
  const trigger = input?.trigger ?? null;
  if (trigger && d.evasion === 'none') {
    const moveKind = slotToEvasion(trigger);
    if (d.cooldowns[moveKind] <= 0) {
      const spec = EVASION_SPEC[moveKind];
      d.evasion = moveKind;
      d.evasionTimer = spec.duration;
      d.evasionDuration = spec.duration;
      d.cooldowns[moveKind] = spec.cooldown;
      if (moveKind === 'dash') {
        d.dashDir = length(move) > 0.05 ? normalize(move) : { x: d.facing.x, z: d.facing.z };
      }
      events.push({ kind: 'evade', dodgerId: d.id, move: moveKind, pos: { ...d.pos } });
    }
  }

  // Advance active evasion.
  if (d.evasion !== 'none') {
    d.evasionTimer -= dt;
    if (d.evasion === 'jump') {
      const progress = clamp(1 - d.evasionTimer / Math.max(0.001, d.evasionDuration), 0, 1);
      d.y = Math.sin(progress * Math.PI) * EVASION_SPEC.jump.maxHeight;
    } else {
      d.y = 0;
    }

    if (d.evasionTimer <= 0) {
      d.evasion = 'none';
      d.evasionTimer = 0;
      d.y = 0;
    }
  } else {
    d.y = 0;
  }

  // Ground movement.
  if (d.evasion === 'dash') {
    d.pos = add(d.pos, scale(d.dashDir, EVASION_SPEC.dash.speed * dt));
  } else {
    const speedMul = d.evasion === 'duck' ? EVASION_SPEC.duck.speedMul : 1;
    d.pos = add(d.pos, scale(move, DODGER_SPEED * speedMul * dt));
  }

  d.pos.x = clamp(d.pos.x, -COURT.dodgerHalfW, COURT.dodgerHalfW);
  d.pos.z = clamp(d.pos.z, -COURT.dodgerHalfD, COURT.dodgerHalfD);
}

function stepThrower(
  t: Thrower,
  state: DodgeBallState,
  input: DodgeBallInput | undefined,
  dt: number,
  events: DodgeBallEvent[],
): void {
  t.cooldowns.high = Math.max(0, t.cooldowns.high - dt);
  t.cooldowns.low = Math.max(0, t.cooldowns.low - dt);
  t.cooldowns.fast = Math.max(0, t.cooldowns.fast - dt);

  const move = input?.move ?? { x: 0, z: 0 };
  const isWinding = state.ball.phase === 'winding' && state.ball.holderId === t.id;
  const speedMul = isWinding ? 0.35 : 1;
  t.pos = add(t.pos, scale(move, THROWER_SPEED * speedMul * dt));
  t.pos.x = clamp(t.pos.x, -COURT.halfW + 0.7, COURT.halfW - 0.7);
  if (t.side === 'south') {
    t.pos.z = clamp(t.pos.z, COURT.throwerMinZ, COURT.throwerMaxZ);
  } else {
    t.pos.z = clamp(t.pos.z, -COURT.throwerMaxZ, -COURT.throwerMinZ);
  }

  // Aim direction toward cursor (or default across the court).
  const defaultDir: Vec2 = { x: 0, z: t.side === 'south' ? -1 : 1 };
  let aimDir = defaultDir;
  if (input?.aim) {
    const raw = sub(input.aim, t.pos);
    const inFront = t.side === 'south' ? raw.z < -0.35 : raw.z > 0.35;
    if (length(raw) > 0.25 && inFront) {
      aimDir = normalize(raw);
    } else if (length(raw) > 0.25) {
      // Clamp aim so the thrower always throws forward across the center zone.
      aimDir = normalize({ x: raw.x, z: t.side === 'south' ? -Math.max(1.5, Math.abs(raw.x) * 0.45) : Math.max(1.5, Math.abs(raw.x) * 0.45) });
    }
  }
  t.facing = isWinding ? state.ball.aimDir : aimDir;

  // Trigger High / Low / Fastball throw when holding the ball.
  const trigger = input?.trigger ?? null;
  if (trigger && trigger !== 'slot4' && state.ball.phase === 'held' && state.ball.holderId === t.id) {
    const kind = slotToThrowKind(trigger);
    if (t.cooldowns[kind] <= 0) {
      const spec = THROW_SPEC[kind];
      state.ball.phase = 'winding';
      state.ball.kind = kind;
      state.ball.power = clamp(input?.charge ?? 0, 0, 1);
      state.ball.windupTimer = spec.windup;
      state.ball.windupDuration = spec.windup;
      state.ball.aimDir = aimDir;
      state.ball.y = spec.y;
      events.push({ kind: 'windup', throwerId: t.id, throwKind: kind, pos: { ...t.pos } });
    }
  }
}

function stepBall(state: DodgeBallState, dt: number, events: DodgeBallEvent[]): void {
  const b = state.ball;

  if (b.phase === 'held') {
    const holder = state.throwers.find((t) => t.id === b.holderId);
    if (holder) {
      b.pos = add(holder.pos, scale(holder.facing, 0.55));
      b.y = 0.72;
    }
    return;
  }

  if (b.phase === 'winding') {
    const holder = state.throwers.find((t) => t.id === b.holderId);
    if (!holder) {
      b.phase = 'held';
      return;
    }
    b.windupTimer -= dt;

    b.pos = add(holder.pos, scale(holder.facing, 0.45));
    b.y = THROW_SPEC[b.kind].y;

    if (b.windupTimer <= 0) {
      const spec = THROW_SPEC[b.kind];
      b.phase = 'flying';
      b.fromId = holder.id;
      b.holderId = null;
      b.serial++;
      b.vel = scale(b.aimDir, spec.speed * (1 + b.power * 0.45));
      b.y = spec.y;
      b.dodgedBy = [];
      holder.cooldowns[b.kind] = spec.cooldown;
      events.push({ kind: 'throw', throwerId: holder.id, throwKind: b.kind, pos: { ...b.pos } });
    }
    return;
  }

  if (b.phase === 'returning') {
    const target = state.throwers.find((t) => t.id === b.targetThrowerId) ?? state.throwers[0];
    b.returnTimer -= dt;
    const toTarget = sub(target.pos, b.pos);
    const dist = length(toTarget);
    if (b.returnTimer <= 0 || dist < 0.65) {
      b.phase = 'held';
      b.holderId = target.id;
      b.targetThrowerId = null;
      b.vel = { x: 0, z: 0 };
      b.pos = add(target.pos, scale(target.facing, 0.55));
      b.y = 0.72;
      events.push({ kind: 'caught', throwerId: target.id, pos: { ...target.pos } });
    } else {
      const stepDist = Math.min(dist, 16 * dt);
      b.pos = add(b.pos, scale(normalize(toTarget), stepDist));
      b.y = 0.85;
    }
    return;
  }

  // Flying ball: advance and resolve hits / clean dodges / baseline catches.
  b.pos = add(b.pos, scale(b.vel, dt));

  const hitRadius = DODGER_RADIUS + BALL_RADIUS;
  const dodgeCheckRadius = hitRadius + 0.55;

  for (const d of state.dodgers) {
    if (d.out || d.invuln > 0 || b.dodgedBy.includes(d.id)) continue;
    const dist = distance(b.pos, d.pos);

    if (dist <= hitRadius) {
      if (doesEvasionBeatThrow(d.evasion, b.kind)) {
        if (!b.dodgedBy.includes(d.id)) {
          b.dodgedBy.push(d.id);
          if (d.isPlayer) {
            state.cleanDodges += 1;
            state.dodgeStreak += 1;
            state.bestStreak = Math.max(state.bestStreak, state.dodgeStreak);
          }
          events.push({
            kind: 'dodged',
            dodgerId: d.id,
            move: d.evasion as Exclude<EvasionKind, 'none'>,
            throwKind: b.kind,
            pos: { ...d.pos },
          });
        }
        continue;
      }

      if (d.evasion === 'catch' && d.evasionTimer > 0.20 && b.kind === 'high') {
        const id = state.eliminated.shift();
        const teammate = state.dodgers.find(other => other.id === id);
        if (teammate) {
          const spawn = DODGER_SPAWNS.find(pos => state.dodgers.every(other =>
            other.out || distance(pos, other.pos) > 1.1))!;
          Object.assign(teammate, makeDodger(teammate.id, false, spawn), { lives: 1, invuln: INVULN_SECONDS });
        }
        events.push({ kind: 'save', revived: !!teammate, pos: { ...d.pos } });
        b.phase = 'returning';
        b.targetThrowerId = oppositeThrower(state, b.fromId).id;
        b.returnTimer = 0.45;
        b.vel = { x: 0, z: 0 };
        return;
      }

      // Direct hit!
      d.lives = Math.max(0, d.lives - 1);
      d.invuln = INVULN_SECONDS;
      if (d.isPlayer) state.dodgeStreak = 0;
      state.hitsLanded += 1;
      events.push({
        kind: 'hit',
        dodgerId: d.id,
        throwerId: b.fromId ?? SOUTH_THROWER_ID,
        throwKind: b.kind,
        remainingLives: d.lives,
        pos: { ...d.pos },
      });

      if (d.lives <= 0) {
        d.out = true;
        state.eliminated.push(d.id);
        const next = state.dodgers.find(other => !other.out);
        if (d.isPlayer && next) {
          d.isPlayer = false;
          next.isPlayer = true;
        }
        state.eliminations += 1;
        events.push({ kind: 'eliminated', dodgerId: d.id, pos: { ...d.pos } });
      }

      // Deflect ball cleanly to the opposite thrower so the rally continues.
      const receiver = oppositeThrower(state, b.fromId);
      b.phase = 'returning';
      b.targetThrowerId = receiver.id;
      b.returnTimer = 0.45;
      b.vel = { x: 0, z: 0 };
      return;
    }

    // Near-miss clean dodge bonus when actively countering a close throw.
    if (dist <= dodgeCheckRadius && (b.pos.x - d.pos.x) * b.vel.x + (b.pos.z - d.pos.z) * b.vel.z >= 0
        && doesEvasionBeatThrow(d.evasion, b.kind) && !b.dodgedBy.includes(d.id)) {
      b.dodgedBy.push(d.id);
      if (d.isPlayer) {
        state.cleanDodges += 1;
        state.dodgeStreak += 1;
        state.bestStreak = Math.max(state.bestStreak, state.dodgeStreak);
      }
      events.push({
        kind: 'dodged',
        dodgerId: d.id,
        move: d.evasion as Exclude<EvasionKind, 'none'>,
        throwKind: b.kind,
        pos: { ...d.pos },
      });
    }
  }

  // Check if ball crossed the opposite baseline or left the sidelines.
  const receiver = oppositeThrower(state, b.fromId);
  const crossedEnd = receiver.side === 'north' ? b.pos.z <= COURT.northLineZ : b.pos.z >= COURT.southLineZ;
  const outSide = Math.abs(b.pos.x) >= COURT.halfW + 0.6 || Math.abs(b.pos.z) >= COURT.halfD + 0.6;
  if (crossedEnd || outSide) {
    if (distance(b.pos, receiver.pos) <= 2.2) {
      b.phase = 'held';
      b.holderId = receiver.id;
      b.vel = { x: 0, z: 0 };
      b.pos = add(receiver.pos, scale(receiver.facing, 0.55));
      b.y = 0.72;
      events.push({ kind: 'caught', throwerId: receiver.id, pos: { ...receiver.pos } });
    } else {
      b.phase = 'returning';
      b.targetThrowerId = receiver.id;
      b.returnTimer = 0.55;
      b.vel = { x: 0, z: 0 };
    }
  }
}

export function stepDodgeBall(
  state: DodgeBallState,
  inputs: Record<string, DodgeBallInput>,
  dt: number,
): DodgeBallEvent[] {
  if (state.over) return [];

  const events: DodgeBallEvent[] = [];
  state.elapsed += dt;
  state.timeLeft = Math.max(0, state.timeLeft - dt);

  for (const d of state.dodgers) {
    stepDodger(d, inputs[d.id], dt, events);
  }
  for (const t of state.throwers) {
    stepThrower(t, state, inputs[t.id], dt, events);
  }
  stepBall(state, dt, events);

  const allOut = state.dodgers.every(d => d.out);
  state.over = allOut || state.timeLeft <= 0;
  state.won = state.over && (state.playerRole === 'thrower' ? allOut : !allOut);

  return events;
}

export function dodgeBallScore(state: DodgeBallState): number {
  if (state.playerRole === 'dodger') {
    const player = state.dodgers.find((d) => d.isPlayer);
    const survivedSec = Math.floor(state.elapsed);
    const lifeBonus = (player?.lives ?? 0) * 20;
    const dodgePoints = state.cleanDodges * 12 + state.bestStreak * 5;
    return survivedSec + lifeBonus + dodgePoints;
  }
  const timeBonus = state.won ? Math.ceil(state.timeLeft) * 3 : 0;
  return state.hitsLanded * 15 + state.eliminations * 25 + timeBonus;
}

export function dodgeBallStars(state: DodgeBallState): Stars {
  if (!state.won) return 0;
  if (state.playerRole === 'dodger') {
    const lives = state.dodgers.find((d) => d.isPlayer)?.lives ?? 0;
    if (lives >= 3 || state.cleanDodges >= 10) return 3;
    if (lives >= 2 || state.cleanDodges >= 5) return 2;
    return 1;
  }
  if (state.timeLeft >= 25) return 3;
  if (state.timeLeft >= 12) return 2;
  return 1;
}
