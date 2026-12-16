import type { Vec2 } from '../../core/types';
import { distance } from '../../core/vec2';
import { cameraSide } from './footwork';
import type { FighterState, Side } from './types';

/** Read sustained lateral motion before committing to a short intercept or escape. */
export class Positioning {
  private observed: Vec2 | null = null;
  private age = 0;
  private lateral: Side = 0;
  private remaining = 0;
  private recovery = 0.65;

  reset(): void {
    this.observed = null;
    this.age = this.remaining = this.lateral = 0;
    this.recovery = 0.65;
  }

  decide(me: FighterState, foe: FighterState, reaction: number, dt: number, random: () => number): Side {
    const side = me.id === 'player' ? cameraSide(me.pos, foe.pos) : cameraSide(foe.pos, me.pos);
    // At a flat rope the nearest wall's normal matters more than the vector to center.
    const inward = !me.onRopes ? -(me.pos.x * side.x + me.pos.z * side.z)
      : Math.abs(me.pos.x) > Math.abs(me.pos.z) ? -me.pos.x * side.x : -me.pos.z * side.z;
    this.remaining -= dt;
    this.recovery -= dt;
    this.age += dt;
    this.observed ??= { ...foe.pos };
    if (this.age >= reaction) {
      const travel = (foe.pos.x - this.observed.x) * side.x + (foe.pos.z - this.observed.z) * side.z;
      this.observed = { ...foe.pos };
      this.age = 0;
      if (this.remaining <= 0) {
        if (me.onRopes && Math.abs(inward) > 0.25) {
          this.lateral = inward > 0 ? 1 : -1;
          this.remaining = 0.45;
        } else if (Math.abs(travel) > 0.15 && distance(me.pos, foe.pos) > 1.5) {
          this.lateral = travel > 0 ? 1 : -1;
          this.remaining = 0.32;
        } else if (this.recovery <= 0) {
          this.lateral = Math.abs(inward) > 1 ? (inward > 0 ? 1 : -1) : random() < 0.5 ? -1 : 1;
          this.remaining = 0.35 + random() * 0.35;
        }
        if (this.remaining > 0) this.recovery = this.remaining + 0.8 + reaction * 5;
      }
    }
    if (this.remaining <= 0 || (me.onRopes && inward * this.lateral < 0)) return 0;
    return this.lateral;
  }
}
