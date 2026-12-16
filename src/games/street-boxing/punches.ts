import type { FighterState, Hand, PunchKind, PunchSpec, Side } from './types';

/**
 * Punch roster. Rock-paper-scissors:
 * - Jab: fast, interrupts heavier windups.
 * - Straight: long reach, any slip evades it.
 * - Hook: comes from a side and half goes around the guard; slip away from it to evade, slipping into it hurts more.
 * - Uppercut: short range, slips never evade it, heavy guard drain.
 */
export const PUNCH_SPEC: Record<PunchKind, PunchSpec> = {
  jab: {
    windup: 0.14,
    active: 0.08,
    recovery: 0.18,
    reach: 2.15,
    slipReach: 1.62,
    damage: 6,
    staminaCost: 10,
    guardChip: 0.25,
    guardStaminaDrain: 10,
    knockback: 0.24,
    lunge: 0.14,
    points: 30,
  },
  straight: {
    windup: 0.3,
    active: 0.09,
    recovery: 0.3,
    reach: 2.68,
    slipReach: 0,
    damage: 14,
    staminaCost: 20,
    guardChip: 0.25,
    guardStaminaDrain: 28,
    knockback: 0.56,
    lunge: 0.32,
    points: 65,
  },
  hook: {
    windup: 0.22,
    active: 0.09,
    recovery: 0.28,
    reach: 1.85,
    slipReach: 0, // side check decides (see combat.ts)
    damage: 12,
    staminaCost: 16,
    guardChip: 0.5,
    guardStaminaDrain: 18,
    knockback: 0.4,
    lunge: 0.18,
    points: 50,
  },
  uppercut: {
    windup: 0.34,
    active: 0.09,
    recovery: 0.34,
    reach: 1.55,
    slipReach: 99, // slips never evade
    damage: 18,
    staminaCost: 24,
    guardChip: 0.3,
    guardStaminaDrain: 45,
    knockback: 0.5,
    lunge: 0.26,
    points: 80,
  },
};

/**
 * Lead-hand hooks and uppercuts are a little quicker and lighter than rear-hand ones.
 * (Jabs are always lead and straights always rear, so their specs already include this.)
 */
export const LEAD_POWER_PUNCH = { windupMult: 0.88, damageMult: 0.85 } as const;

function isPowerPunch(kind: PunchKind): boolean {
  return kind === 'hook' || kind === 'uppercut';
}

export function handWindupMult(kind: PunchKind, hand: Hand): number {
  return hand === 'lead' && isPowerPunch(kind) ? LEAD_POWER_PUNCH.windupMult : 1;
}

export function handDamageMult(kind: PunchKind, hand: Hand): number {
  return hand === 'lead' && isPowerPunch(kind) ? LEAD_POWER_PUNCH.damageMult : 1;
}

/**
 * Camera-relative side a hand throws hooks from. Everyone fights orthodox; the lead glove is on the fighter's
 * local -x, which ends up on the -facing side once the fighter is turned toward the opponent.
 */
export function handSide(f: Pick<FighterState, 'facing'>, hand: Hand): Side {
  return hand === 'lead' ? -f.facing as Side : f.facing;
}

/** Minimum stamina needed to start a punch. Jabs stay throwable when nearly empty. */
export function minStaminaFor(kind: PunchKind): number {
  return kind === 'jab' ? 4 : PUNCH_SPEC[kind].staminaCost * 0.5;
}

/** Every punch but the jab can be held into a haymaker. */
export function canCharge(kind: PunchKind): boolean {
  return kind !== 'jab';
}

/** Heavier punches whose windup a landed jab interrupts. */
export function isInterruptible(kind: PunchKind): boolean {
  return kind !== 'jab';
}
