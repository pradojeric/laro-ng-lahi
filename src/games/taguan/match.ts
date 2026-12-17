import type { InputCommand, Vec2 } from '../../core/types';
import { NavGrid } from '../../entities/nav-grid';
import { SeekerBrain } from './ai';
import { HiderBrain } from './hider-ai';
import { hidingSpots, MAP_HALF, OBSTACLE_BOXES } from './map';
import { SEEKER_ID, stepTaguan, TUNING, type TaguanState } from './sim';

export const simulating = (s: TaguanState) =>
  s.playerRole === 'hider' && s.phase !== 'over' && !!s.hiders[0].outcome;

export function createMatch(s: TaguanState, rng = Math.random) {
  const nav = new NavGrid(-MAP_HALF, -MAP_HALF, MAP_HALF, MAP_HALF, 0.5, OBSTACLE_BOXES, TUNING.agentRadius + 0.1);
  const spots = hidingSpots();
  function brains() {
    const reserved: Vec2[] = [];
    return {
      seeker: new SeekerBrain(nav, spots, rng),
      hiders: s.hiders.map((_, i) => new HiderBrain(nav, spots, rng, i, reserved)),
    };
  }
  let ai = brains();

  function tick(dt: number, input: InputCommand) {
    const commands: Record<string, InputCommand> = {
      [SEEKER_ID]: s.playerRole === 'seeker' ? input : ai.seeker.think(s, dt),
    };
    s.hiders.forEach((h, i) => {
      if (!h.outcome && (!s.runner || s.runner === h)) {
        commands[h.id] = !i && s.playerRole === 'hider' ? input : ai.hiders[i].think(s, dt);
      }
    });
    const events = stepTaguan(s, commands, dt);
    if (events.includes('roundWon')) ai = brains();
    return events;
  }

  // Keep the same physics and decisions. Only the final result needs presentation.
  function advance(dt: number, input: InputCommand) {
    if (!simulating(s)) return tick(dt, input);
    for (let i = 0; i < 60; i++) {
      const events = tick(dt, input);
      if (!simulating(s)) return events;
    }
    return [];
  }
  return { tick, advance };
}
