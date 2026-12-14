import { describe, expect, it } from 'vitest';
import { IDLE_INPUT, type InputCommand } from '../../../core/types';
import { directionTo, distance } from '../../../core/vec2';
import { kickWindowOf, predictLanding } from '../shuttle';
import { TUNING } from '../sim';
import { RumbleAiBrain } from './ai';
import { actorById, aliveActors, createRumbleState, PLAYER_ID, RIVALS, RUMBLE_COURT, stepRumble, type RumbleState } from './sim';

/** Perfect-timing player: chases the landing, kicks only in the sweet window, passes to whoever is farthest. */
function bot(s: RumbleState, held: { v: boolean }, sweetOnly: boolean): InputCommand {
  const me = actorById(s, PLAYER_ID)!; const sp = s.sipa;
  let move = { x: 0, z: 0 }; let action = false;
  if (sp.turn === PLAYER_ID && sp.state === 'air') {
    const land = predictLanding(sp, s.wind, RUMBLE_COURT);
    if (distance(me.pos, land.pos) > 0.15) move = directionTo(me.pos, land.pos);
    const w = kickWindowOf(sp);
    if (distance(me.pos, sp.pos) <= TUNING.kickRadius * 0.9 && (w === 'sweet' || (!sweetOnly && w === 'good' && sp.y < TUNING.sweetMinY))) {
      action = !held.v;
      if (action && sp.touches === 1) {
        const far = aliveActors(s).filter((a) => a.id !== PLAYER_ID).sort((a, b) => distance(me.pos, b.pos) - distance(me.pos, a.pos))[0];
        move = far ? directionTo(me.pos, far.pos) : move;
      } else if (action) move = { x: 0, z: 0 };
    }
  }
  held.v = action;
  return { ...IDLE_INPUT, move, action, sprint: true };
}

describe('sipa rumble — full match', () => {
  it('a never-miss player can win against all five rivals in a few minutes', () => {
    for (const seed of [1, 2, 3]) {
      const s = createRumbleState(seed);
      const brains = RIVALS.map((r, i) => [r.id, new RumbleAiBrain(r.id, seed * 31 + i)] as const);
      const held = { v: false };
      for (let i = 0; i < 60 * 600 && !s.over; i++) {
        const inputs: Record<string, InputCommand> = { [PLAYER_ID]: bot(s, held, true) };
        for (const [id, b] of brains) inputs[id] = b.think(s, 1 / 60);
        stepRumble(s, inputs, 1 / 60);
      }
      expect(s.over).toBe(true);
      expect(s.won).toBe(true);
      expect(s.playerPlace).toBe(1);
      expect(s.elapsed).toBeLessThan(300);
    }
  });
});
