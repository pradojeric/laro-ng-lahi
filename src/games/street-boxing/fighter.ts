import { inCancelWindow, startPunch } from './combat';
import {
  DAZE_MOVE_FACTOR,
  GUARD_MOVE_FACTOR,
  INPUT_BUFFER,
  MAX_STAMINA,
  MOVE_SPEED,
  PARRY_COOLDOWN,
  PARRY_WHIFF_COOLDOWN,
  PARRY_WHIFF_GUARD_LOCK,
  PARRY_WINDOW,
  RING_HALF,
  ROPE_ZONE,
  SLIP_COOLDOWN,
  SLIP_DURATION,
  SLIP_STAMINA_COST,
  STAMINA_REGEN,
  STAMINA_REGEN_BACK,
  STAMINA_REGEN_DELAY,
  START_OFFSET,
  type BoxerInput,
  type BoxingEvent,
  type FighterId,
  type FighterState,
  type PunchKind,
  type Side,
} from './types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function clearCombatTimers(f: FighterState): void {
  f.staminaRegenDelay = 0;
  f.attack = null;
  f.buffered = null;
  f.guarding = false;
  f.wasGuardHeld = false;
  f.guardHeldTime = 0;
  f.guardLockTimer = 0;
  f.parryTimer = 0;
  f.parryCooldown = 0;
  f.slipDir = 0;
  f.slipTimer = 0;
  f.slipCooldown = 0;
  f.staggerTimer = 0;
  f.hurtTimer = 0;
  f.counterTimer = 0;
  f.counterKind = 'none';
  f.comboCount = 0;
  f.comboKind = null;
  f.comboTimer = 0;
  f.hitStreak = 0;
  f.hitStreakTimer = 0;
  f.dazeTimer = 0;
  f.dazeImmunity = 0;
  f.down = false;
  f.moveDir = 0;
}

export function createFighter(id: FighterId, maxHp: number): FighterState {
  const isPlayer = id === 'player';
  const f = {
    id,
    pos: isPlayer ? START_OFFSET : -START_OFFSET,
    facing: isPlayer ? -1 : 1,
    hp: maxHp,
    maxHp,
    stamina: MAX_STAMINA,
    maxStamina: MAX_STAMINA,
    onRopes: false,
    knockdownsTaken: 0,
    roundKnockdowns: 0,
    windupMult: 1,
    regenMult: 1,
    counterBonus: 0,
    chipMult: 1,
  } as FighterState;
  clearCombatTimers(f);
  return f;
}

export function resetFighterForRound(f: FighterState, healAmount: number, keepKnockdowns: boolean): void {
  f.pos = f.id === 'player' ? START_OFFSET : -START_OFFSET;
  f.hp = Math.min(f.maxHp, f.hp + healAmount);
  f.stamina = f.maxStamina;
  f.onRopes = false;
  f.roundKnockdowns = 0;
  if (!keepKnockdowns) f.knockdownsTaken = 0;
  clearCombatTimers(f);
}

export function stepFighterTimers(f: FighterState, dt: number, events: BoxingEvent[]): void {
  const dec = (v: number) => Math.max(0, v - dt);
  if (f.parryTimer > 0) {
    f.parryTimer = dec(f.parryTimer);
    if (f.parryTimer <= 0) {
      // Window expired without catching a punch: punish mashing.
      f.parryCooldown = PARRY_WHIFF_COOLDOWN;
      if (!f.wasGuardHeld) {
        // A released tap leaves the guard open; holding guard through the window is just a normal block.
        f.guardLockTimer = PARRY_WHIFF_GUARD_LOCK;
        events.push({ kind: 'parry-whiff', fighter: f.id });
      }
    }
  }
  f.parryCooldown = dec(f.parryCooldown);
  f.guardLockTimer = dec(f.guardLockTimer);
  f.slipCooldown = dec(f.slipCooldown);
  f.staggerTimer = dec(f.staggerTimer);
  f.hurtTimer = dec(f.hurtTimer);
  f.staminaRegenDelay = dec(f.staminaRegenDelay);
  f.dazeTimer = dec(f.dazeTimer);
  f.dazeImmunity = dec(f.dazeImmunity);
  if (f.counterTimer > 0) {
    f.counterTimer = dec(f.counterTimer);
    if (f.counterTimer <= 0) f.counterKind = 'none';
  }
  if (f.slipTimer > 0) {
    f.slipTimer = dec(f.slipTimer);
    if (f.slipTimer <= 0) f.slipDir = 0;
  }
  if (f.comboTimer > 0) {
    f.comboTimer = dec(f.comboTimer);
    if (f.comboTimer <= 0) f.comboCount = 0;
  }
  if (f.hitStreakTimer > 0) {
    f.hitStreakTimer = dec(f.hitStreakTimer);
    if (f.hitStreakTimer <= 0) f.hitStreak = 0;
  }
  if (f.buffered) {
    f.buffered.timer -= dt;
    if (f.buffered.timer <= 0) f.buffered = null;
  }
}

/** Maps raw buttons + current state to a punch: slip → hook from the slip side, guard + straight → uppercut. */
export function resolvePressedPunch(f: FighterState, input: BoxerInput): { kind: PunchKind; side: Side } | null {
  if (!input.jab && !input.straight) return null;
  if (f.slipTimer > 0 && f.slipDir !== 0) return { kind: 'hook', side: f.slipDir };
  if (input.straight && input.guardHeld) return { kind: 'uppercut', side: 0 };
  return { kind: input.jab ? 'jab' : 'straight', side: 0 };
}

export function applyFighterInputs(f: FighterState, input: BoxerInput, dt: number, events: BoxingEvent[]): void {
  const guardEdge = input.guardHeld && !f.wasGuardHeld;
  f.wasGuardHeld = input.guardHeld;
  f.guardHeldTime = input.guardHeld ? f.guardHeldTime + dt : 0;

  if (f.down || f.staggerTimer > 0) {
    f.guarding = false;
    f.moveDir = 0;
    f.buffered = null;
    return;
  }

  const dazed = f.dazeTimer > 0;

  // Guard / Parry
  if (f.attack === null && f.slipTimer <= 0 && f.guardLockTimer <= 0) {
    if (guardEdge && f.parryCooldown <= 0 && !dazed) {
      f.parryTimer = PARRY_WINDOW;
      f.parryCooldown = PARRY_COOLDOWN;
    }
    f.guarding = input.guardHeld;
  } else {
    f.guarding = false;
  }

  // Slip (cancels guard and early punch recovery, so slip → hook chains work)
  const slipFree = f.attack === null || inCancelWindow(f);
  if (input.slip !== 0 && slipFree && f.slipTimer <= 0 && f.slipCooldown <= 0 && f.stamina >= SLIP_STAMINA_COST) {
    f.stamina = Math.max(0, f.stamina - SLIP_STAMINA_COST);
    f.staminaRegenDelay = STAMINA_REGEN_DELAY;
    f.guarding = false;
    f.parryTimer = 0;
    f.slipDir = input.slip;
    f.slipTimer = SLIP_DURATION;
    f.slipCooldown = SLIP_COOLDOWN;
    f.attack = null;
    events.push({ kind: 'slip', fighter: f.id, dir: input.slip });
  }

  // Punches: buffer the press, fire on the first tick the fighter can act.
  const pressed = resolvePressedPunch(f, input);
  if (pressed) f.buffered = { ...pressed, timer: INPUT_BUFFER };
  if (f.buffered && startPunch(f, f.buffered.kind, f.buffered.side, events)) {
    f.buffered = null;
  }

  // 1D footwork (disabled during punches and slips; no backing through the ropes)
  let forward = clamp(input.forward, -1, 1);
  if (f.onRopes && forward < 0) forward = 0;
  if (f.attack === null && f.slipTimer <= 0 && Math.abs(forward) > 0.05) {
    const speed = MOVE_SPEED * (f.guarding ? GUARD_MOVE_FACTOR : 1) * (dazed ? DAZE_MOVE_FACTOR : 1);
    f.pos += f.facing * forward * speed * dt;
    f.moveDir = forward;
  } else {
    f.moveDir = 0;
  }

  // Stamina regen when not punching, guarding, or slipping
  if (f.attack === null && !f.guarding && f.slipTimer <= 0 && f.staminaRegenDelay <= 0) {
    const rate = (f.moveDir < -0.1 ? STAMINA_REGEN_BACK : STAMINA_REGEN) * f.regenMult;
    f.stamina = Math.min(f.maxStamina, f.stamina + rate * dt);
  }
}

/** True when the ring edge behind the fighter is within the rope zone. */
export function updateRopes(f: FighterState): void {
  f.onRopes = f.pos * -f.facing >= RING_HALF - ROPE_ZONE;
}

export function resolveRingBounds(player: FighterState, opponent: FighterState, minSpacing: number): void {
  player.pos = clamp(player.pos, -RING_HALF, RING_HALF);
  opponent.pos = clamp(opponent.pos, -RING_HALF, RING_HALF);

  // Keep player on the positive side of the opponent with at least minSpacing.
  const gap = player.pos - opponent.pos;
  if (gap < minSpacing) {
    const push = (minSpacing - gap) * 0.5;
    player.pos = clamp(player.pos + push, -RING_HALF, RING_HALF);
    opponent.pos = clamp(opponent.pos - push, -RING_HALF, RING_HALF);
    const remaining = minSpacing - (player.pos - opponent.pos);
    if (remaining > 0) {
      if (player.pos >= RING_HALF - 0.001) {
        opponent.pos = clamp(player.pos - minSpacing, -RING_HALF, RING_HALF);
      } else {
        player.pos = clamp(opponent.pos + minSpacing, -RING_HALF, RING_HALF);
      }
    }
  }
  updateRopes(player);
  updateRopes(opponent);
}
