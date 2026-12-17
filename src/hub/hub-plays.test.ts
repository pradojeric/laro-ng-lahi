import { describe, expect, it, vi } from 'vitest';
import { add, distance } from '../core/vec2';
import { resolveCircle } from '../entities/collision';
import { HUB_COLLIDERS, HUB_GAMES, HUB_SPAWN } from './hub-layout';
import { Greeting, HubInvitation, modesFor, sidelineDistance } from './hub-invitation';
import { samplePlay } from './hub-plays';

describe('neighborhood games', () => {
  const counts = { sipa: 3, 'sipa-ball': 4, 'agawan-base': 6, 'tumbang-preso': 4,
    patintero: 6, taguan: 4, 'dodge-ball': 6, 'street-boxing': 2 };

  for (const game of HUB_GAMES) {
    it(`keeps ${game.id} participants on clear, continuous paths across loop boundaries`, () => {
      let previous = samplePlay(game.id, 0);
      expect(previous.actors).toHaveLength(counts[game.id]);
      let separation = Infinity;
      let stride = 0;
      let obstruction = 0;
      let outside = 0;
      for (let frame = 1; frame <= 600; frame++) {
        const play = samplePlay(game.id, frame / 60);
        play.actors.forEach((actor, i) => {
          const pos = add(game.pos, actor);
          outside = Math.max(outside, sidelineDistance(game, pos));
          obstruction = Math.max(obstruction, distance(pos, resolveCircle(pos, 0.35, HUB_COLLIDERS)));
          stride = Math.max(stride, distance(actor, previous.actors[i]));
          for (let j = 0; j < i; j++) separation = Math.min(separation, distance(actor, play.actors[j]));
        });
        if (play.prop && previous.prop) {
          stride = Math.max(stride, distance(play.prop, previous.prop), Math.abs(play.prop.y - previous.prop.y));
        }
        previous = play;
      }
      expect(outside).toBeLessThan(1e-6);
      expect(obstruction).toBeLessThan(1e-6);
      expect(stride).toBeLessThan(0.2);
      expect(separation).toBeGreaterThan(0.65);
    });

    it(`offers every ${game.id} mode from a walkable sideline after interaction`, () => {
      const side = { x: game.pos.x, z: game.pos.z + game.halfDepth + 1 };
      expect(resolveCircle(side, 0.35, HUB_COLLIDERS)).toEqual(side);
      for (const role of modesFor(game.id)) {
        const enter = vi.fn();
        const invitation = new HubInvitation(enter);
        invitation.approach(side);
        invitation.choose(role);
        expect(enter).not.toHaveBeenCalled();
        invitation.interact();
        for (let i = 0; i < 60; i++) invitation.approach(side);
        expect(enter).not.toHaveBeenCalled();
        invitation.choose(role);
        invitation.interact();
        expect(enter).toHaveBeenCalledExactlyOnceWith(game.id, role);
      }
    });
  }

  it('synchronizes kicks and the can knockdown with contact', () => {
    const kick = samplePlay('sipa-ball', 1.3);
    expect(kick.actors[1].kick).toBe(1);
    expect(distance(kick.actors[1], kick.prop!)).toBeCloseTo(0.3);
    expect(samplePlay('sipa-ball', 2).prop!.y).toBeGreaterThan(2);
    expect(samplePlay('tumbang-preso', 1.5).tilt).toBe(0);
    expect(samplePlay('tumbang-preso', 2).tilt).toBeCloseTo(Math.PI / 2);
    expect(samplePlay('tumbang-preso', 4).tilt).toBe(0);
  });

  it('dismisses invitations when leaving or switching and rejects unsupported modes', () => {
    const enter = vi.fn();
    const invitation = new HubInvitation(enter);
    invitation.approach(HUB_GAMES.find(g => g.id === 'sipa')!.pos);
    invitation.interact();
    invitation.approach(HUB_SPAWN);
    expect(invitation.nearby).toBeNull();
    expect(invitation.open).toBe(false);
    invitation.approach(HUB_GAMES.find(g => g.id === 'taguan')!.pos);
    invitation.interact();
    invitation.choose('rumble');
    invitation.approach(HUB_GAMES.find(g => g.id === 'sipa')!.pos);
    invitation.choose('rumble');
    expect(enter).not.toHaveBeenCalled();
    invitation.interact();
    invitation.interact();
    expect(enter).toHaveBeenCalledExactlyOnceWith('sipa', 'standard');
  });

  it('greets once per visit and waits before greeting a returning player', () => {
    const greeting = new Greeting();
    expect(greeting.visible(1, 1)).toBe(true);
    expect(greeting.visible(1, 15)).toBe(false);
    greeting.visible(6, 16);
    expect(greeting.visible(1, 17)).toBe(true);
    greeting.visible(6, 18);
    expect(greeting.visible(1, 18.1)).toBe(false);
  });
});
