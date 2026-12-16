import * as THREE from 'three';
import { getGroundTexture } from '../../core/textures';
import { CharacterRig, type CharacterLook } from '../../entities/character';
import {
  createAmbientMotes,
  createBanderitas,
  createPalmTree,
  createStreetLamp,
  createUtilityPole,
  createUtilityWire,
  updateBanderitas,
  type AmbientMotesHandle,
} from '../../entities/ambient';
import {
  createHouse,
  createJeepney,
  createSariSariStore,
  createTree,
  createWoodenBench,
  flatMaterial,
} from '../../entities/props';
import { RING_HALF } from './types';

export interface StreetBoxingScenery {
  occluders: THREE.Object3D[];
  cheer(intensity?: number): void;
  update(dt: number, elapsed: number): void;
}

interface Spectator {
  rig: CharacterRig;
  baseY: number;
  phase: number;
  x: number;
  z: number;
  facing: number;
}

const SPECTATOR_LOOKS: CharacterLook[] = [
  { shirt: 0xe63946, shorts: 0x2c3e50, hairStyle: 'spiky' },
  { shirt: 0x2ec4b6, shorts: 0x4a3f35, hairStyle: 'bob' },
  { shirt: 0xffbe0b, shorts: 0x1d3557, hairStyle: 'parted', accessory: 'headband', accent: 0xe63946 },
  { shirt: 0x3d8bff, shorts: 0x34495e, hairStyle: 'spiky' },
  { shirt: 0x9b5de5, shorts: 0x2b2d42, hairStyle: 'bob' },
  { shirt: 0xf4a261, shorts: 0x264653, hairStyle: 'parted' },
  { shirt: 0x52b788, shorts: 0x3d342f, hairStyle: 'spiky' },
  { shirt: 0xe76f51, shorts: 0x2f3e46, hairStyle: 'bob' },
];

function buildMakeshiftRing(scene: THREE.Scene): void {
  const halfW = 3.2;
  const halfL = RING_HALF + 0.65;

  // Chalk-dusted street canvas mat
  const { map: concMap, bumpMap: concBump } = getGroundTexture('concrete', 3);
  const matMesh = new THREE.Mesh(
    new THREE.BoxGeometry(halfW * 2, 0.08, halfL * 2),
    new THREE.MeshStandardMaterial({
      color: 0xe8dcc4,
      map: concMap,
      bumpMap: concBump,
      bumpScale: 0.02,
      roughness: 0.92,
    }),
  );
  matMesh.position.set(0, 0.04, 0);
  matMesh.receiveShadow = true;
  scene.add(matMesh);

  // Inner chalk square & center fight line
  const chalkMat = flatMaterial(0xfff9ee, { roughness: 0.95 });
  const borderGeoH = new THREE.BoxGeometry(halfW * 1.88, 0.015, 0.09);
  const borderGeoV = new THREE.BoxGeometry(0.09, 0.015, halfL * 1.88);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(borderGeoH, chalkMat);
    h.position.set(0, 0.088, s * (halfL - 0.35));
    h.receiveShadow = true;
    scene.add(h);
    const v = new THREE.Mesh(borderGeoV, chalkMat);
    v.position.set(s * (halfW - 0.35), 0.088, 0);
    v.receiveShadow = true;
    scene.add(v);
  }

  // Subtle center chalk line perpendicular to fight axis
  const centerLine = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.5, 0.014, 0.06), chalkMat);
  centerLine.position.set(0, 0.088, 0);
  scene.add(centerLine);

  // Corner posts (wooden poles wrapped with red/blue corner pads)
  const postMat = flatMaterial(0x5c3d24, { roughness: 0.85 });
  const redPadMat = flatMaterial(0xd62828, { roughness: 0.6 });
  const bluePadMat = flatMaterial(0x2563eb, { roughness: 0.6 });
  const neutralPadMat = flatMaterial(0xf5f0e1, { roughness: 0.7 });

  const corners: [number, number, THREE.Material][] = [
    [-halfW, halfL, redPadMat],
    [halfW, halfL, neutralPadMat],
    [halfW, -halfL, bluePadMat],
    [-halfW, -halfL, neutralPadMat],
  ];

  for (const [cx, cz, padMat] of corners) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.55, 10), postMat);
    post.position.set(cx, 0.775, cz);
    post.castShadow = true;
    post.receiveShadow = true;
    scene.add(post);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.92, 10), padMat);
    pad.position.set(cx, 0.78, cz);
    pad.castShadow = true;
    scene.add(pad);
  }

  // Three rows of hemp ropes connecting the 4 corner posts
  const ropeMat = flatMaterial(0xd4a373, { roughness: 0.88 });
  const ropeHeights = [0.45, 0.82, 1.18];
  for (const ry of ropeHeights) {
    // North & South ropes (along X)
    for (const sz of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, halfW * 2, 8), ropeMat);
      r.rotation.z = Math.PI / 2;
      r.position.set(0, ry, sz * halfL);
      r.castShadow = true;
      scene.add(r);
    }
    // West & East ropes (along Z)
    for (const sx of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, halfL * 2, 8), ropeMat);
      r.rotation.x = Math.PI / 2;
      r.position.set(sx * halfW, ry, 0);
      r.castShadow = true;
      scene.add(r);
    }
  }
}

export function buildStreetBoxingScenery(scene: THREE.Scene): StreetBoxingScenery {
  const occluders: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];
  const spectators: Spectator[] = [];

  buildMakeshiftRing(scene);

  const place = (obj: THREE.Object3D, x: number, z: number, rotY = 0, occludes = false): void => {
    obj.position.set(x, 0, z);
    obj.rotation.y = rotY;
    scene.add(obj);
    if (occludes) occluders.push(obj);
  };

  // Raised concrete sidewalks flanking the barangay street
  const { map: concMap, bumpMap: concBump } = getGroundTexture('concrete', 5);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd8cbb6,
    map: concMap,
    bumpMap: concBump,
    bumpScale: 0.03,
    roughness: 0.92,
  });
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.14, 22), sidewalkMat);
    walk.position.set(side * 9.8, 0.07, 0);
    walk.receiveShadow = true;
    scene.add(walk);
  }

  // Barangay neighborhood backdrop (kept clear of the camera-to-ring sightline)
  place(createSariSariStore(5.2, 4.0, { lit: true, awningColor: 0xd62828 }), -10.8, -5.8, Math.PI / 2, true);
  place(createHouse(5.6, 4.4, 0xf2c6a0, 0x8f3b2b, { stories: 2, litWindows: true, awningColor: 0x2a9d8f }), -11.2, 2.2, Math.PI / 2, true);
  place(createHouse(5.4, 4.2, 0xe8d5b5, 0x3f6f8f, { stories: 1, litWindows: true }), -2.5, -11.2, 0, true);
  place(createHouse(5.2, 4.2, 0xf4dc9c, 0xa84c35, { stories: 2, litWindows: true, awningColor: 0xff9f1c }), 4.6, -11.0, 0, true);
  place(createJeepney(5.6, 2.2), 8.8, -6.5, -Math.PI * 0.42, false);

  // Trees & palms framing the street
  place(createTree(1.05), -8.6, -9.8, 0, false);
  place(createPalmTree(1.1), 10.2, -10.2, 0.4, false);
  place(createTree(0.95), -9.2, 8.8, 0, false);
  place(createPalmTree(1.0), 10.6, 6.2, 1.2, false);

  // Ringside wooden benches
  place(createWoodenBench(), -5.4, -2.0, Math.PI / 2);
  place(createWoodenBench(), -5.4, 2.0, Math.PI / 2);
  place(createWoodenBench(), 0, -7.2, 0);

  // Street lamps & utility poles with fiesta banderitas overhead (kept clear of +x/+z camera sightline)
  place(createStreetLamp({ lit: true, height: 5.4 }), -7.4, -6.8, Math.PI / 4);
  place(createStreetLamp({ lit: true, height: 5.4 }), 7.4, -6.8, -Math.PI / 4);
  place(createUtilityPole(7.4), -8.2, 6.4, 0);
  place(createUtilityPole(7.4), -8.2, -9.2, 0);
  scene.add(createUtilityWire({ x: -8.2, y: 6.4, z: 6.4 }, { x: -8.2, y: 6.4, z: -9.2 }));

  const b1 = createBanderitas({ x: -7.4, z: -6.4 }, { x: 7.4, z: -6.4 }, 4.6, 0.55);
  const b2 = createBanderitas({ x: -7.8, z: 0.4 }, { x: 7.4, z: -4.2 }, 4.8, 0.65);
  scene.add(b1, b2);
  banderitas.push(b1, b2);

  // Cheering barangay spectators on the far (west), north and south sides; the camera sits east, so none block it
  const spectatorSpots: [number, number, number][] = [
    [-4.3, -3.2, Math.PI / 2],
    [-4.5, -1.1, Math.PI / 2],
    [-4.4, 1.1, Math.PI / 2],
    [-4.3, 3.3, Math.PI / 2],
    [-2.0, -6.1, 0],
    [0.0, -6.2, 0],
    [2.1, -6.0, 0],
    [2.2, 6.1, Math.PI],
  ];

  spectatorSpots.forEach(([x, z, facing], i) => {
    const rig = new CharacterRig(SPECTATOR_LOOKS[i % SPECTATOR_LOOKS.length]);
    rig.group.position.set(x, 0, z);
    rig.group.rotation.y = facing;
    scene.add(rig.group);
    spectators.push({ rig, baseY: 0, phase: i * 0.9, x, z, facing });
  });

  const motes: AmbientMotesHandle = createAmbientMotes(14, 'dust', 32);
  scene.add(motes.group);

  let cheerTimer = 0;

  return {
    occluders,
    cheer(intensity = 1): void {
      cheerTimer = Math.max(cheerTimer, 0.65 + intensity * 0.55);
    },
    update(dt: number, elapsed: number): void {
      cheerTimer = Math.max(0, cheerTimer - dt);
      for (const b of banderitas) updateBanderitas(b, elapsed);
      motes.update(dt);

      const excited = cheerTimer > 0;
      for (const s of spectators) {
        const speed = excited ? 11 : 3.2;
        const amp = excited ? 0.14 : 0.025;
        const hop = Math.max(0, Math.sin(elapsed * speed + s.phase)) * amp;
        s.rig.setExpression(excited ? 'joy' : 'happy');
        s.rig.place({ x: s.x, z: s.z }, dt, s.facing + Math.sin(elapsed * 1.4 + s.phase) * 0.08);
        s.rig.group.position.y = s.baseY + hop;
      }
    },
  };
}
