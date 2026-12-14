import { describe, expect, it } from 'vitest';
import { createBurst, createStamina, STAMINA, stepBurst, stepStamina } from './stamina';

const DT = 1 / 60;

describe('stepStamina', () => {
  it('drains while sprinting and moving, but not while standing still', () => {
    const st = createStamina();
    expect(stepStamina(st, true, false, DT)).toBe(false);
    expect(st.value).toBe(1);
    expect(stepStamina(st, true, true, DT)).toBe(true);
    expect(st.value).toBeLessThan(1);
  });

  it('locks sprint out when empty until it refills past the recovery mark', () => {
    const st = createStamina();
    for (let t = 0; t < STAMINA.drainTime + 0.1; t += DT) stepStamina(st, true, true, DT);
    expect(st.value).toBe(0);
    expect(st.exhausted).toBe(true);
    // Keep holding sprint: no sprint while exhausted, and stamina refills.
    let sprinted = false;
    for (let t = 0; t < STAMINA.restDelay + 0.5; t += DT) sprinted ||= stepStamina(st, true, true, DT);
    expect(sprinted).toBe(false);
    expect(st.value).toBeGreaterThan(0);
    for (let t = 0; t < STAMINA.refillTime; t += DT) stepStamina(st, false, true, DT);
    expect(st.exhausted).toBe(false);
    expect(stepStamina(st, true, true, DT)).toBe(true);
  });

  it('waits a moment after sprinting before refilling', () => {
    const st = createStamina();
    stepStamina(st, true, true, 0.5);
    const after = st.value;
    stepStamina(st, false, true, STAMINA.restDelay / 2);
    expect(st.value).toBe(after);
    stepStamina(st, false, true, STAMINA.restDelay);
    stepStamina(st, false, true, 0.5);
    expect(st.value).toBeGreaterThan(after);
  });
});

describe('stepBurst', () => {
  it('fires once per press and respects the cooldown', () => {
    const b = createBurst();
    expect(stepBurst(b, true, 0.2, 1, DT)).toBe(true);
    expect(b.active).toBeCloseTo(0.2);
    // Holding the button does not fire again.
    expect(stepBurst(b, true, 0.2, 1, DT)).toBe(false);
    // A new press during cooldown is ignored.
    stepBurst(b, false, 0.2, 1, DT);
    expect(stepBurst(b, true, 0.2, 1, DT)).toBe(false);
    stepBurst(b, false, 0.2, 1, 1);
    expect(stepBurst(b, true, 0.2, 1, DT)).toBe(true);
  });
});
