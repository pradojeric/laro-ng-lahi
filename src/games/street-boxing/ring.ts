import * as THREE from 'three';
import { getGroundTexture } from '../../core/textures';
import { flatMaterial } from '../../entities/props';
import { MAT_HEIGHT, RING_HALF } from './types';

const edge = RING_HALF + 0.65;
const apron = edge + 0.42;
const navy = 0x1c3858;
const gold = 0xefaf36;
const red = 0xc33230;
const blue = 0x2363ae;
const cream = 0xffefd2;

function box(parent: THREE.Object3D, w: number, h: number, d: number, color: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flatMaterial(color));
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Square raised canvas, four padded corners and straight ropes with vertical spacers. */
export function buildRing(scene: THREE.Scene, foreground: THREE.Object3D[]): void {
  const width = apron * 2;
  box(scene, width, MAT_HEIGHT - 0.04, width, navy, 0, (MAT_HEIGHT - 0.04) / 2, 0).castShadow = true;
  box(scene, width + 0.01, 0.05, width + 0.01, gold, 0, 0.1, 0);
  const { map, bumpMap } = getGroundTexture('concrete', 3);
  const mat = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, width),
    new THREE.MeshStandardMaterial({ color: 0xe8dcc4, map, bumpMap, bumpScale: 0.03, roughness: 0.92 }));
  mat.position.y = MAT_HEIGHT - 0.03;
  mat.receiveShadow = true;
  scene.add(mat);

  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const color = [red, cream, blue, cream][i];
    const trim = new THREE.Group();
    trim.rotation.y = angle;
    trim.position.y = MAT_HEIGHT;
    box(trim, width, 0.008, 0.36, navy, 0, 0, apron - 0.18);
    box(trim, 8.5, 0.009, 0.075, cream, 0, 0, 4.21);
    box(trim, 2.44, 0.01, 0.065, gold, 0, 0, 1.19);
    box(trim, 0.92, 0.011, 0.085, i % 2 ? navy : color, 0, 0, 1.37);
    scene.add(trim);

    const post = new THREE.Group();
    post.position.set(edge * (dx + dz), MAT_HEIGHT, edge * (dz - dx));
    post.rotation.y = angle + Math.PI / 4;
    const upright = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.55, 12), flatMaterial(navy));
    upright.position.y = 0.775;
    post.add(upright);
    box(post, 0.39, 1.36, 0.25, color, 0, 0.83, -0.13);
    for (const h of [0.24, 1.41]) box(post, 0.4, 0.05, 0.26, gold, 0, h, -0.13);
    scene.add(post);
    foreground.push(post);

    // Independent spans let the camera fade the near ropes while keeping the far side visible.
    for (let j = 0; j < 4; j++) {
      const span = new THREE.Group();
      const offset = (j - 1.5) * edge / 2;
      span.position.set(dx * edge + dz * offset, MAT_HEIGHT, dz * edge - dx * offset);
      span.rotation.y = angle;
      [blue, cream, cream, red].forEach((ropeColor, row) => {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, edge / 2, 8), flatMaterial(ropeColor));
        rope.rotation.z = Math.PI / 2;
        rope.position.y = 0.34 + row * 0.31;
        span.add(rope);
      });
      if (j === 1 || j === 2) box(span, 0.065, 1, 0.075, navy, Math.sign(offset) * 0.4, 0.805, 0);
      scene.add(span);
      foreground.push(span);
    }
  }
}
