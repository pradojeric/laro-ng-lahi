import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { SceneContext } from '../core/scene-manager';
import { IDLE_INPUT } from '../core/types';
import { createHub } from './hub-scene';

vi.mock('../core/textures', () => ({
  getGroundTexture: () => ({ map: null, bumpMap: null }),
  getSurfaceTexture: () => ({ map: null, bumpMap: null }),
}));
vi.mock('../entities/label-sprite', () => ({
  createLabelSprite: (name: string) => Object.assign(new THREE.Sprite(), { name }),
}));
vi.mock('./hub-minimap', () => ({ HubMinimap: class { update() {} dispose() {} } }));

it('walks up to Sipa, opens the invitation once on a held action and selects Royal Rumble', () => {
  let key = '';
  const enterGame = vi.fn();
  const setPrompt = vi.fn();
  const hub = createHub({
    hud: { setPrompt, setHelp: vi.fn(), setStamina: vi.fn(), setStatus: vi.fn() },
    audio: { play: vi.fn() },
    bests: { get: () => ({ score: 12, stars: 2 }) },
    pressed: (...keys: string[]) => keys.includes(key),
    enterGame,
  } as unknown as SceneContext);
  const dt = 1 / 60;
  try {
    hub.frameUpdate(dt);
    for (let i = 0; i < 40; i++) {
      hub.fixedUpdate(dt, { ...IDLE_INPUT, move: { x: 0.8, z: -0.6 } });
      hub.frameUpdate(dt);
    }
    expect(setPrompt.mock.lastCall?.[0]).toBe('Sipa');
    key = 'Digit3';
    hub.frameUpdate(dt);
    key = 'KeyE';
    hub.frameUpdate(dt);
    key = '';
    for (let i = 0; i < 10; i++) {
      hub.fixedUpdate(dt, { ...IDLE_INPUT, action: true });
      hub.frameUpdate(dt);
    }
    expect(enterGame).not.toHaveBeenCalled();
    const [text, choices] = setPrompt.mock.lastCall!;
    expect(text).toContain('Sali ka?');
    expect(choices).toHaveLength(3);
    expect(choices[2].label).toContain('Royal Rumble (best 12) ★★☆');
    choices[2].onPick();
    expect(enterGame).toHaveBeenCalledExactlyOnceWith('sipa', 'rumble');
  } finally {
    hub.dispose();
  }
});
