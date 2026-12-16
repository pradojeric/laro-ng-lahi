import {
  BODY_DAMAGE_MULT,
  BODY_MAX_STAMINA_LOSS_MULT,
  BODY_STAMINA_DRAIN_MULT,
  FLASH_KO_HP_FRAC,
  HP_CEILING_FLOOR,
  HP_CEILING_LOSS,
  HP_REGEN_DELAY,
  HP_REGEN_RATE,
  MIN_MAX_STAMINA,
  type CounterKind,
  type FighterState,
  type Target,
} from './types';

/**
 * Health vs damage: HP is what you have now and recovers between exchanges; the ceiling is how
 * high it can recover. Clean head shots wear the ceiling down for the rest of the fight, so long
 * wars get harder to survive even when a fighter catches a breather.
 */

export interface CleanHitResult {
  /** HP actually taken. */
  damage: number;
  /** Stamina drained (body shots only). */
  staminaDrain: number;
}

function ceilingFloor(f: FighterState): number {
  return f.maxHp * HP_CEILING_FLOOR;
}

/** Applies a clean (unblocked) hit. `scaledDamage` already includes counters, combos, ropes etc.; `baseDamage` is the punch's own. */
export function applyCleanHit(f: FighterState, scaledDamage: number, baseDamage: number, target: Target): CleanHitResult {
  const body = target === 'body';
  const damage = Math.round(scaledDamage * (body ? BODY_DAMAGE_MULT : 1));
  f.hp = Math.max(0, f.hp - damage);
  f.sinceHit = 0;

  let staminaDrain = 0;
  if (body) {
    staminaDrain = Math.round(baseDamage * BODY_STAMINA_DRAIN_MULT);
    f.maxStamina = Math.max(MIN_MAX_STAMINA, f.maxStamina - baseDamage * BODY_MAX_STAMINA_LOSS_MULT);
    f.stamina = Math.max(0, Math.min(f.maxStamina, f.stamina - staminaDrain));
  } else {
    f.hpCeiling = Math.max(ceilingFloor(f), f.hpCeiling - damage * HP_CEILING_LOSS);
  }
  return { damage, staminaDrain };
}

/** Chip damage through a guard. It never knocks down, never lowers the ceiling, and does not stop recovery. */
export function applyChip(f: FighterState, chip: number): void {
  f.hp = Math.max(1, f.hp - chip);
}

/** HP recovers toward the ceiling once the fighter has gone HP_REGEN_DELAY without a clean hit. */
export function stepHealthRegen(f: FighterState, dt: number): void {
  if (f.down) return;
  f.sinceHit += dt;
  if (f.sinceHit < HP_REGEN_DELAY || f.hp >= f.hpCeiling) return;
  f.hp = Math.min(f.hpCeiling, f.hp + HP_REGEN_RATE * dt);
}

/** Between rounds: some HP back (up to the ceiling) and the ceiling itself recovers a little. */
export function healBetweenRounds(f: FighterState, hpHeal: number, ceilingHeal: number): void {
  f.hpCeiling = Math.min(f.maxHp, f.hpCeiling + ceilingHeal);
  f.hp = Math.min(f.hpCeiling, f.hp + hpHeal);
  f.sinceHit = 0;
}

/** HP after rising from a knockdown, never above the damage ceiling. */
export function getUpHp(f: FighterState, hpFrac: number): number {
  return Math.max(1, Math.min(Math.floor(f.hpCeiling), Math.round(f.maxHp * hpFrac)));
}

/**
 * Flash knockdown: a clean counter, a haymaker, or a hit that breaks the defender's haymaker charge,
 * on a fighter who was already below FLASH_KO_HP_FRAC of max HP (before the hit), drops them whatever
 * the hit's damage. A plain jab interrupt doesn't count: blind jab spam lands those by luck.
 */
export function isFlashKnockdown(hpBefore: number, maxHp: number, counter: CounterKind, brokeCharge: boolean, charge: number): boolean {
  return hpBefore < maxHp * FLASH_KO_HP_FRAC && (counter !== 'none' || brokeCharge || charge > 0);
}

/** Raises max HP (e.g. a perk) and carries the ceiling and current HP up with it. */
export function raiseMaxHp(f: FighterState, amount: number): void {
  f.maxHp += amount;
  f.hpCeiling += amount;
  f.hp += amount;
}
