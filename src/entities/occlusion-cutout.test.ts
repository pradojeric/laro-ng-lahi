import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { OcclusionCutout } from './occlusion-cutout';

/** A camera looking down from the (+x, +y, +z) corner, like the game's isometric camera. */
function isoCamera(): THREE.OrthographicCamera {
  const cam = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
  cam.position.set(20, 20, 20);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  return cam;
}

function wall(x: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 2), new THREE.MeshStandardMaterial());
  m.position.set(x, 1.5, z);
  m.updateMatrixWorld();
  return m;
}

const run = (c: OcclusionCutout, seconds: number) => {
  for (let i = 0; i < seconds * 30; i++) c.update(isoCamera(), 1 / 30);
};

describe('OcclusionCutout', () => {
  it('opens a circle only in the prop that hides the player, and keeps props opaque', () => {
    const between = wall(1.5, 1.5);
    const aside = wall(-5, 5);
    const cutout = new OcclusionCutout(() => ({ x: 0, z: 0 })).add(between, aside);
    run(cutout, 1);
    expect(cutout.openness(between)).toBe(1);
    expect(cutout.openness(aside)).toBe(0);
    const mat = between.material as THREE.Material;
    expect(mat.transparent).toBe(false);
    expect(mat.opacity).toBe(1);
    expect(mat.customProgramCacheKey()).toBe('occlusion-cutout');
  });

  it('closes the circle once the player steps out', () => {
    const between = wall(1.5, 1.5);
    let pos = { x: 0, z: 0 };
    const cutout = new OcclusionCutout(() => pos).add(between);
    run(cutout, 1);
    pos = { x: -6, z: 0 };
    run(cutout, 1);
    expect(cutout.openness(between)).toBe(0);
  });
});
