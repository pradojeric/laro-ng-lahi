import { describe, expect, it } from 'vitest';
import type { InputCommand } from '../../../core/types';
import { fumbleChanceFor, RumbleAiBrain, ringSlot, rumbleAiTuningFor } from './ai';
import { actorById, aliveActors, createRumbleState, PLAYER_ID, RUMBLE_COURT, stepRumble } from './sim';

const DT = 1 / 60;

describe('sipa rumble ai', () => {
  it('ring slots stay inside the court and shrink as players go out', () => {
    for (let n = 2; n <= 6; n++) {
      for (let k = 0; k < n; k++) {
        const p = ringSlot(k, n);
        expect(Math.abs(p.x)).toBeLessThan(RUMBLE_COURT.halfWidth);
        expect(Math.abs(p.z)).toBeLessThan(RUMBLE_COURT.halfDepth);
      }
    }
    expect(Math.hypot(ringSlot(0, 2).x, ringSlot(0, 2).z)).toBeLessThan(Math.hypot(ringSlot(0, 6).x, ringSlot(0, 6).z));
  });

  it('makes fewer mistakes and reacts faster with more skill', () => {
    expect(rumbleAiTuningFor(5).fumbleChance).toBeLessThan(rumbleAiTuningFor(1).fumbleChance);
    expect(rumbleAiTuningFor(5).reaction).toBeLessThan(rumbleAiTuningFor(1).reaction);
  });

  it('misjudges sweet-spot passes and windy passes more often', () => {
    expect(fumbleChanceFor(3, true, 0)).toBeGreaterThan(fumbleChanceFor(3, false, 0));
    expect(fumbleChanceFor(3, false, 4)).toBeGreaterThan(fumbleChanceFor(3, false, 0));
  });

  it('chases the landing spot on its turn', () => {
    const s = createRumbleState();
    const me = s.actors[1];
    const brain = new RumbleAiBrain(me.id, 3);
    me.pos = { x: -4, z: 0 };
    s.sipa.state = 'air';
    s.sipa.turn = me.id;
    s.sipa.pos = { x: 3, z: 0 };
    s.sipa.y = 2.5;
    s.sipa.vel = { x: 0, z: 0 };
    s.sipa.vy = 2;
    s.wind = { x: 0, z: 0 };
    const out = brain.think(s, DT);
    expect(out.move.x).toBeGreaterThan(0.5);
    expect(out.action).toBe(false);
  });

  it('never kicks when it is not its turn', () => {
    const s = createRumbleState();
    const me = s.actors[1];
    const brain = new RumbleAiBrain(me.id, 3);
    s.sipa.state = 'air';
    s.sipa.turn = PLAYER_ID;
    s.sipa.pos = { ...me.pos };
    s.sipa.y = 0.55;
    s.sipa.vy = -1.8;
    expect(brain.think(s, DT).action).toBe(false);
  });

  it('serves, sets and passes to another player', () => {
    const s = createRumbleState(5);
    const me = s.actors[2];
    s.sipa.turn = me.id;
    s.sipa.serveTimer = 0.2;
    s.windTimer = 99;
    const brain = new RumbleAiBrain(me.id, 11);
    const actions: string[] = [];
    for (let i = 0; i < 400 && actions.length < 2; i++) {
      for (const e of stepRumble(s, { [me.id]: brain.think(s, DT) }, DT)) {
        if (e.kind === 'kick' && e.by === me.id) actions.push(e.action);
      }
    }
    expect(actions).toEqual(['set', 'pass']);
    expect(s.sipa.turn).not.toBe(me.id);
  });

  it('a match of six AI-driven players ends with exactly one left', () => {
    const s = createRumbleState(9);
    // The player is driven by a top-skill brain so the match plays out.
    actorById(s, PLAYER_ID)!.skill = 5;
    const brains = s.actors.map((a, i) => [a.id, new RumbleAiBrain(a.id, 100 + i)] as const);
    for (let i = 0; i < 60 * 600 && !s.over; i++) {
      const inputs: Record<string, InputCommand> = {};
      for (const [id, b] of brains) inputs[id] = b.think(s, DT);
      stepRumble(s, inputs, DT);
    }
    expect(s.over).toBe(true);
    const left = aliveActors(s);
    if (s.won) expect(left).toHaveLength(1);
    else expect(actorById(s, PLAYER_ID)!.alive).toBe(false);
  });
});
