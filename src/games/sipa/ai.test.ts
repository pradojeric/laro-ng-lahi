import { describe, expect, it } from 'vitest';
import { IDLE_INPUT } from '../../core/types';
import { DuelAiBrain, duelAiTuningFor } from './ai';
import { AI_ID, createSipaState, MAX_LEVEL, PLAYER_ID, stepSipa } from './sim';

const DT = 1 / 60;

describe('sipa ai — DuelAiBrain', () => {
  it('ramps accuracy and sweet-spot preference with difficulty level', () => {
    const easy = duelAiTuningFor(0);
    const hard = duelAiTuningFor(MAX_LEVEL);
    expect(hard.aimJitter).toBeLessThan(easy.aimJitter);
    expect(hard.sweetBias).toBeGreaterThan(easy.sweetBias);
    expect(hard.sprintThreshold).toBeLessThan(easy.sprintThreshold);
    expect(hard.sneakyPass).toBeGreaterThan(easy.sneakyPass);
  });

  it('moves toward the predicted landing spot on its turn and sprints when far away', () => {
    const s = createSipaState('duel', 123);
    const brain = new DuelAiBrain(999);
    s.ai!.pos = { x: -2.0, z: -6.0 };
    s.sipa.state = 'air';
    s.sipa.possessionSide = 'ai';
    s.sipa.pos = { x: 1.5, z: 2.0 };
    s.sipa.y = 2.4;
    s.sipa.vel = { x: 0, z: 0 };
    s.sipa.vy = 2.0;

    const out = brain.think(s, DT);
    expect(out.move.z).toBeGreaterThan(0.5);
    expect(out.sprint).toBe(true);
  });

  it('sets on 1st kick and passes on 2nd kick, handing the turn to the player', () => {
    const s = createSipaState('duel', 321);
    s.level = 3;
    const brain = new DuelAiBrain(777);
    s.ai!.pos = { x: 0, z: -3.2 };
    s.sipa.state = 'air';
    s.sipa.pos = { x: 0.1, z: -3.2 };
    s.sipa.y = 0.55;
    s.sipa.vel = { x: 0, z: 0 };
    s.sipa.vy = -1.8;
    s.sipa.possessionSide = 'ai';
    s.sipa.sideTouches = 0;

    const aiCmd1 = brain.think(s, DT);
    expect(aiCmd1.action).toBe(true);
    const evs1 = stepSipa(s, { [PLAYER_ID]: IDLE_INPUT, [AI_ID]: aiCmd1 }, DT);
    const kick1 = evs1.find((e) => e.kind === 'kick' && e.by === AI_ID);
    expect(kick1 && kick1.kind === 'kick' && kick1.duelAction).toBe('set');
    expect(s.sipa.sideTouches).toBe(1);

    stepSipa(s, { [PLAYER_ID]: IDLE_INPUT, [AI_ID]: brain.think(s, DT) }, DT);
    s.ai!.kickCooldown = 0;
    s.sipa.pos = { ...s.ai!.pos };
    s.sipa.y = 0.55;
    s.sipa.vy = -1.8;

    const aiCmd2 = brain.think(s, DT);
    expect(aiCmd2.action).toBe(true);
    const evs2 = stepSipa(s, { [PLAYER_ID]: IDLE_INPUT, [AI_ID]: aiCmd2 }, DT);
    const kick2 = evs2.find((e) => e.kind === 'kick' && e.by === AI_ID);
    expect(kick2 && kick2.kind === 'kick' && kick2.duelAction).toBe('return');
    expect(s.sipa.possessionSide).toBe('player');
  });

  it('keeps its distance from the player and never kicks on the player\'s turn', () => {
    const s = createSipaState('duel', 44);
    const brain = new DuelAiBrain(55);
    s.player.pos = { x: 0, z: 0 };
    s.ai!.pos = { x: 0, z: -0.95 };
    s.sipa.state = 'air';
    s.sipa.possessionSide = 'player';
    s.sipa.pos = { x: 0, z: -0.9 };
    s.sipa.y = 0.55;
    s.sipa.vel = { x: 0, z: 0 };
    s.sipa.vy = -1.8;

    const out = brain.think(s, DT);
    expect(out.move.z).toBeLessThan(-0.5);
    expect(out.action).toBe(false);
  });

  it('waits on the far side of the player when the player is near an end wall', () => {
    const s = createSipaState('duel', 45);
    const brain = new DuelAiBrain(56);
    s.player.pos = { x: 0, z: -10 };
    s.ai!.pos = { x: 0, z: -11 };
    s.sipa.possessionSide = 'player';

    const out = brain.think(s, DT);
    expect(out.move.z).toBeGreaterThan(0.5);
  });

  it('sneaky passes aim at open space away from the player', () => {
    const s = createSipaState('duel', 46);
    s.level = MAX_LEVEL;
    s.wind = { x: 0, z: 0 };
    s.windTimer = 99;
    s.player.pos = { x: 0, z: 0 };
    s.ai!.pos = { x: 0, z: -3 };
    let sawAway = false;
    for (let seed = 1; seed < 20 && !sawAway; seed++) {
      const brain = new DuelAiBrain(seed);
      s.sipa.state = 'air';
      s.sipa.possessionSide = 'ai';
      s.sipa.sideTouches = 1;
      s.sipa.pos = { ...s.ai!.pos };
      s.sipa.y = 0.55;
      s.sipa.vy = -1.8;
      const out = brain.think(s, DT);
      if (out.action && out.move.z < -0.5) sawAway = true;
    }
    expect(sawAway).toBe(true);
  });

  it('handles its own serve, completes 2 kicks (set + pass), and hands over the turn', () => {
    const s = createSipaState('duel', 88);
    s.sipa.state = 'serve';
    s.sipa.serveTo = 'ai';
    s.sipa.possessionSide = 'ai';
    s.sipa.sideTouches = 0;
    s.sipa.serveTimer = 0.2;
    const brain = new DuelAiBrain(88);

    const actions: Array<'set' | 'return' | undefined> = [];
    for (let i = 0; i < 300; i++) {
      const aiCmd = brain.think(s, DT);
      const evs = stepSipa(s, { [PLAYER_ID]: IDLE_INPUT, [AI_ID]: aiCmd }, DT);
      for (const e of evs) {
        if (e.kind === 'kick' && e.by === AI_ID) {
          actions.push(e.duelAction);
        }
      }
      if (actions.length >= 2) break;
    }

    expect(actions).toEqual(['set', 'return']);
    expect(s.sipa.possessionSide).toBe('player');
  });
});
