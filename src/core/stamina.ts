/** Sprint stamina shared by every game: drains while sprinting, refills after a short rest. */
export interface Stamina {
  /** 0..1. */
  value: number;
  /** Ran dry; sprint stays off until stamina refills to RECOVER_AT, so it doesn't flicker at zero. */
  exhausted: boolean;
  /** Seconds until refilling starts. */
  restDelay: number;
}

export const STAMINA = {
  /** Seconds of continuous sprint from full. */
  drainTime: 2.2,
  /** Seconds to refill from empty. */
  refillTime: 3.5,
  /** Pause after sprinting before refill starts. */
  restDelay: 0.5,
  recoverAt: 0.3,
} as const;

export const createStamina = (): Stamina => ({ value: 1, exhausted: false, restDelay: 0 });

/**
 * Advances stamina by dt. Sprinting only costs stamina while actually moving.
 * Mutates st; returns whether the participant sprints this tick.
 */
export function stepStamina(st: Stamina, wantsSprint: boolean, moving: boolean, dt: number): boolean {
  const sprinting = wantsSprint && moving && !st.exhausted && st.value > 0;
  if (sprinting) {
    st.value = Math.max(0, st.value - dt / STAMINA.drainTime);
    st.restDelay = STAMINA.restDelay;
    if (st.value === 0) st.exhausted = true;
  } else if (st.restDelay > 0) {
    st.restDelay = Math.max(0, st.restDelay - dt);
  } else {
    st.value = Math.min(1, st.value + dt / STAMINA.refillTime);
    if (st.exhausted && st.value >= STAMINA.recoverAt) st.exhausted = false;
  }
  return sprinting;
}

/** A dodge-style burst: active for a moment, then on cooldown. */
export interface Burst {
  /** Seconds left in the active burst. */
  active: number;
  /** Seconds until the next burst is allowed. */
  cooldown: number;
  /** Button state last tick, for edge detection. */
  held: boolean;
}

export const createBurst = (): Burst => ({ active: 0, cooldown: 0, held: false });

/** Advances timers and returns true on the tick a new burst starts (button pressed, off cooldown). */
export function stepBurst(b: Burst, pressed: boolean, duration: number, cooldown: number, dt: number): boolean {
  b.active = Math.max(0, b.active - dt);
  b.cooldown = Math.max(0, b.cooldown - dt);
  const edge = pressed && !b.held;
  b.held = pressed;
  if (!edge || b.cooldown > 0) return false;
  b.active = duration;
  b.cooldown = cooldown;
  return true;
}
