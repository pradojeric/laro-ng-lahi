import { distance } from '../../core/vec2';
import { advanceAlong } from './footwork';
import { applyChip, applyCleanHit, isFlashKnockdown } from './damage';
import { noteCleanHit } from './judges';
import { handleKnockdown } from './knockdown';
import { PUNCH_SPEC, canCharge, handDamageMult, handSide, handWindupMult, isInterruptible, minStaminaFor } from './punches';
import { addPoints } from './scoring';
import {
  CANCEL_FRACTION,
  HAYMAKER_DAMAGE_BONUS,
  HAYMAKER_EXTRA_RECOVERY,
  HAYMAKER_EXTRA_STAMINA,
  HAYMAKER_GUARD_DRAIN_BONUS,
  HAYMAKER_KNOCKBACK_BONUS,
  HAYMAKER_MAX_CHARGE,
  HAYMAKER_MIN_CHARGE,
  HAYMAKER_POINTS_BONUS,
  COMBO_CAP,
  COMBO_DAMAGE_STEP,
  COMBO_POINTS_STEP,
  COMBO_WINDOW,
  DAZE_DURATION,
  DAZE_HITS,
  DAZE_HIT_WINDOW,
  DAZE_IMMUNITY,
  GUARD_BREAK_STAGGER,
  INTERRUPT_MULT,
  PARRY_COUNTER_MULT,
  PARRY_COUNTER_WINDOW,
  PARRY_STAGGER,
  PARRY_STAMINA_GAIN,
  ROPE_DAMAGE_MULT,
  ROPE_GUARD_DRAIN_MULT,
  SLIP_COUNTER_MULT,
  SLIP_COUNTER_WINDOW,
  SLIP_INTO_HOOK_MULT,
  STAMINA_REGEN_DELAY,
  TIRED_DAMAGE_MULT,
  TIRED_STAMINA,
  TIRED_WINDUP_MULT,
  WHIFF_STAMINA_PENALTY,
  type BoxingEvent,
  type CounterKind,
  type FighterState,
  type Hand,
  type PunchKind,
  type StreetBoxingState,
  type Target,
} from './types';

/** True during the early part of a punch's recovery, when it can be cancelled into a slip or a different punch. */
export function inCancelWindow(f: FighterState): boolean {
  const atk = f.attack;
  return atk !== null && atk.phase === 'recovery' && atk.timer >= atk.recoveryTime * (1 - CANCEL_FRACTION);
}

/** A fighter can punch when free, or cancel early recovery into a *different* punch (kind or hand). */
export function canStartPunch(f: FighterState, kind: PunchKind, hand: Hand): boolean {
  if (f.down || f.staggerTimer > 0) return false;
  if (f.stamina < minStaminaFor(kind)) return false;
  if (f.attack === null) return true;
  return !(f.attack.kind === kind && f.attack.hand === hand) && inCancelWindow(f);
}

export function startPunch(f: FighterState, kind: PunchKind, hand: Hand, target: Target, events: BoxingEvent[]): boolean {
  if (!canStartPunch(f, kind, hand)) return false;
  const spec = PUNCH_SPEC[kind];
  const tired = f.stamina < TIRED_STAMINA;

  f.stamina = Math.max(0, f.stamina - spec.staminaCost);
  f.staminaRegenDelay = STAMINA_REGEN_DELAY;
  f.guarding = false;
  f.parryTimer = 0;
  f.slipTimer = 0;
  f.slipDir = 0;

  const counterKind: CounterKind = f.counterTimer > 0 ? f.counterKind : 'none';
  f.counterTimer = 0;
  f.counterKind = 'none';

  const windupTime = spec.windup * handWindupMult(kind, hand) * f.windupMult * (tired ? TIRED_WINDUP_MULT : 1);
  const side = kind === 'hook' ? handSide(f, hand) : 0;
  f.attack = {
    kind,
    hand,
    target,
    phase: 'windup',
    timer: windupTime,
    windupTime,
    hitResolved: false,
    counterKind,
    side,
    tired,
    charge: 0,
    recoveryTime: spec.recovery,
  };
  events.push({ kind: 'punch', fighter: f.id, punch: kind, hand, target, counter: counterKind, side });
  return true;
}

function whiff(attacker: FighterState, kind: PunchKind): void {
  attacker.stamina = Math.max(0, attacker.stamina - PUNCH_SPEC[kind].staminaCost * WHIFF_STAMINA_PENALTY);
  attacker.comboCount = 0;
  attacker.comboTimer = 0;
}

function registerHitTaken(f: FighterState, events: BoxingEvent[]): void {
  f.hitStreak = f.hitStreakTimer > 0 ? f.hitStreak + 1 : 1;
  f.hitStreakTimer = DAZE_HIT_WINDOW;
  if (f.hitStreak >= DAZE_HITS && f.dazeImmunity <= 0 && f.hp > 0) {
    f.dazeTimer = DAZE_DURATION;
    f.dazeImmunity = DAZE_DURATION + DAZE_IMMUNITY;
    f.hitStreak = 0;
    f.parryTimer = 0;
    events.push({ kind: 'dazed', fighter: f.id });
  }
}

function resolveAttackHit(state: StreetBoxingState, attacker: FighterState, defender: FighterState, events: BoxingEvent[]): void {
  const atk = attacker.attack;
  if (!atk || atk.hitResolved) return;
  atk.hitResolved = true;

  const spec = PUNCH_SPEC[atk.kind];
  const baseDamage = spec.damage * handDamageMult(atk.kind, atk.hand);
  const dist = distance(attacker.pos, defender.pos);

  if (dist > spec.reach) {
    whiff(attacker, atk.kind);
    return;
  }

  // Slip: hooks are evaded by slipping away from their side; others by distance vs slipReach.
  let slippedInto = false;
  if (defender.slipTimer > 0) {
    const evaded = atk.kind === 'hook' ? defender.slipDir === -atk.side : dist > spec.slipReach;
    if (evaded) {
      defender.counterTimer = SLIP_COUNTER_WINDOW;
      defender.counterKind = 'slip';
      addPoints(state, defender.id, 45);
      whiff(attacker, atk.kind);
      events.push({ kind: 'slip-evade', defender: defender.id, punch: atk.kind });
      return;
    }
    slippedInto = atk.kind === 'hook';
  }

  // Parry (timed guard tap)
  if (defender.parryTimer > 0) {
    defender.parryTimer = 0;
    defender.stamina = Math.min(defender.maxStamina, defender.stamina + PARRY_STAMINA_GAIN);
    defender.counterTimer = PARRY_COUNTER_WINDOW;
    defender.counterKind = 'parry';
    attacker.attack = null;
    attacker.buffered = null;
    attacker.staggerTimer = PARRY_STAGGER;
    attacker.comboCount = 0;
    attacker.comboTimer = 0;
    addPoints(state, defender.id, 90);
    if (defender.id === 'player') state.parries += 1;
    events.push({ kind: 'parry', defender: defender.id, attacker: attacker.id, punch: atk.kind });
    return;
  }

  // Held guard: high blocks head shots, low blocks body shots.
  const body = atk.target === 'body';
  if (defender.guarding && defender.guardLow === body) {
    const power = 1 + HAYMAKER_DAMAGE_BONUS * atk.charge;
    const chip = Math.max(1, Math.round(baseDamage * power * spec.guardChip * defender.chipMult));
    applyChip(defender, chip);
    const drain = spec.guardStaminaDrain * (1 + HAYMAKER_GUARD_DRAIN_BONUS * atk.charge) * (defender.onRopes ? ROPE_GUARD_DRAIN_MULT : 1);
    defender.stamina = Math.max(0, defender.stamina - drain);
    advanceAlong(defender, attacker, -spec.knockback * 0.45);
    attacker.comboCount = 0;
    attacker.comboTimer = 0;
    const guardBreak = defender.stamina <= 0;
    if (guardBreak) {
      defender.guarding = false;
      defender.staggerTimer = GUARD_BREAK_STAGGER;
      addPoints(state, attacker.id, 80);
      if (attacker.id === 'player') state.guardBreaks += 1;
    } else {
      addPoints(state, attacker.id, Math.round(spec.points * 0.25));
    }
    events.push({ kind: 'block', attacker: attacker.id, defender: defender.id, punch: atk.kind, target: atk.target, chip, guardBreak, charge: atk.charge });
    return;
  }

  // Clean hit
  const isStaggerPunish = defender.staggerTimer > 0;
  const counter: CounterKind = atk.counterKind !== 'none' ? atk.counterKind : isStaggerPunish ? 'parry' : 'none';
  // A jab breaks a heavy windup; any clean shot breaks a haymaker being charged.
  const defAtk = defender.attack;
  const interrupt =
    defAtk !== null &&
    (defAtk.phase === 'charge' || (atk.kind === 'jab' && defAtk.phase === 'windup' && isInterruptible(defAtk.kind)));
  const brokeCharge = interrupt && defAtk.phase === 'charge';
  if (interrupt) defender.attack = null;

  // Only varied punches build a combo: repeating the last punch (same kind and hand) starts a new chain.
  const repeated = attacker.comboKind === atk.kind && attacker.comboHand === atk.hand;
  const chain = attacker.comboTimer > 0 && !repeated ? Math.min(attacker.comboCount, COMBO_CAP) : 0;

  let mult = 1;
  if (counter === 'parry') mult = PARRY_COUNTER_MULT + attacker.counterBonus;
  else if (counter === 'slip') mult = SLIP_COUNTER_MULT + attacker.counterBonus;
  else if (interrupt) mult = INTERRUPT_MULT;
  if (slippedInto) mult *= SLIP_INTO_HOOK_MULT;
  if (defender.onRopes) mult *= ROPE_DAMAGE_MULT;
  if (atk.tired) mult *= TIRED_DAMAGE_MULT;
  if (chain > 0) mult *= 1 + COMBO_DAMAGE_STEP * chain;
  mult *= 1 + HAYMAKER_DAMAGE_BONUS * atk.charge;

  const hpBefore = defender.hp;
  const { damage, staminaDrain } = applyCleanHit(defender, baseDamage * mult, baseDamage, atk.target);
  defender.hurtTimer = 0.22;
  advanceAlong(defender, attacker, -spec.knockback * (1 + HAYMAKER_KNOCKBACK_BONUS * atk.charge));

  attacker.comboCount = chain + 1;
  attacker.comboKind = atk.kind;
  attacker.comboHand = atk.hand;
  attacker.comboTimer = COMBO_WINDOW;

  let pts = spec.points + COMBO_POINTS_STEP * chain;
  if (counter === 'parry') pts += 55;
  else if (counter === 'slip') pts += 45;
  if (interrupt) pts += 25;
  pts += Math.round(HAYMAKER_POINTS_BONUS * atk.charge);
  noteCleanHit(state, attacker.id, atk.kind, atk.target, counter !== 'none' || atk.charge > 0);
  addPoints(state, attacker.id, pts);

  if (attacker.id === 'player') {
    if (atk.kind === 'jab') state.jabsLanded += 1;
    else if (atk.kind === 'straight') state.straightsLanded += 1;
    else if (atk.kind === 'hook') state.hooksLanded += 1;
    else state.uppercutsLanded += 1;
    if (counter === 'slip') state.slipCounters += 1;
    state.bestCombo = Math.max(state.bestCombo, attacker.comboCount);
  }

  events.push({
    kind: 'hit',
    attacker: attacker.id,
    defender: defender.id,
    punch: atk.kind,
    target: atk.target,
    damage,
    staminaDrain,
    counter,
    interrupt,
    charge: atk.charge,
    combo: attacker.comboCount,
    onRopes: defender.onRopes,
    slippedInto,
  });

  const flash = defender.hp > 0 && isFlashKnockdown(hpBefore, defender.maxHp, counter, brokeCharge, atk.charge);
  if (defender.hp <= 0 || flash) {
    handleKnockdown(state, attacker, defender, events, flash);
  } else {
    registerHitTaken(defender, events);
  }
}

export function stepAttack(state: StreetBoxingState, attacker: FighterState, defender: FighterState, dt: number, events: BoxingEvent[]): void {
  const atk = attacker.attack;
  if (!atk) return;
  const spec = PUNCH_SPEC[atk.kind];

  if (atk.phase === 'windup') {
    advanceAlong(attacker, defender, (spec.lunge / atk.windupTime) * dt);
  }

  atk.timer -= dt;
  const held = atk.hand === 'lead' ? attacker.leadHeld : attacker.rearHeld;

  if (atk.phase === 'charge') {
    if (held && atk.timer > 0) return;
    releaseCharge(attacker, atk);
    resolveAttackHit(state, attacker, defender, events);
    return;
  }
  if (atk.timer > 0) return;

  if (atk.phase === 'windup') {
    if (held && canCharge(atk.kind)) {
      // Still holding the button when the windup ends: hold into a haymaker.
      atk.phase = 'charge';
      atk.timer = HAYMAKER_MAX_CHARGE;
      events.push({ kind: 'haymaker-charge', fighter: attacker.id, punch: atk.kind });
      return;
    }
    atk.phase = 'active';
    atk.timer = spec.active;
    resolveAttackHit(state, attacker, defender, events);
  } else if (atk.phase === 'active') {
    atk.phase = 'recovery';
    atk.timer = atk.recoveryTime;
  } else {
    attacker.attack = null;
  }
}

/** Fires a charged punch: a long enough charge becomes a haymaker that costs extra stamina and recovers slower. */
function releaseCharge(attacker: FighterState, atk: NonNullable<FighterState['attack']>): void {
  const spec = PUNCH_SPEC[atk.kind];
  const held = HAYMAKER_MAX_CHARGE - Math.max(0, atk.timer);
  atk.charge = held >= HAYMAKER_MIN_CHARGE ? Math.min(1, held / HAYMAKER_MAX_CHARGE) : 0;
  attacker.stamina = Math.max(0, attacker.stamina - spec.staminaCost * HAYMAKER_EXTRA_STAMINA * atk.charge);
  atk.recoveryTime = spec.recovery + HAYMAKER_EXTRA_RECOVERY * atk.charge;
  atk.phase = 'active';
  atk.timer = spec.active;
}
