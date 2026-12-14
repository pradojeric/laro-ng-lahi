import { distance } from '../../core/vec2';
import { linesAhead } from './ai';
import type { PatinteroState } from './sim';

/** A line stays the runner's "next" line for the player until the runner is this far past it. */
const KEEP_MARGIN = 1;

/**
 * Which guard the player drives when playing guard: the one on the next line the runner
 * must cross, switching as the runner passes each line. A manual switch (cycle) sticks
 * until the runner moves on to another line.
 */
export class GuardControl {
  private autoId: string | null = null;
  private manualId: string | null = null;

  /** The controlled guard's id for this tick. */
  update(s: PatinteroState): string {
    // Hysteresis: keep the current line until the runner is clearly past it, so a runner
    // hovering at a line doesn't flip control back and forth.
    const kept = linesAhead(s, KEEP_MARGIN)[0]?.id ?? null;
    if (kept !== this.autoId) {
      const next = linesAhead(s)[0]?.id ?? kept ?? this.autoId ?? s.guards[0].id;
      if (next !== this.autoId) {
        this.autoId = next;
        this.manualId = null;
      }
    }
    return this.manualId ?? this.autoId ?? s.guards[0].id;
  }

  /** Switches to the next guard, nearest the runner first. */
  cycle(s: PatinteroState): string {
    const current = this.update(s);
    const order = [...s.guards].sort((a, b) => distance(a.pos, s.runner) - distance(b.pos, s.runner));
    const i = order.findIndex((g) => g.id === current);
    const next = order[(i + 1) % order.length].id;
    this.manualId = next === this.autoId ? null : next;
    return next;
  }
}
