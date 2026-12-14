import * as THREE from 'three';
import { getGroundTexture } from '../../core/textures';
import {
  createAmbientMotes,
  createBanderitas,
  createPalmTree,
  createPottedPlant,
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
  createTirePlanter,
  createTrashBin,
  createTree,
  createTricycle,
  createWall,
  createWoodenBench,
  flatMaterial,
} from '../../entities/props';

export interface TumbangScenery {
  /** Tall props that may occlude characters from the isometric camera. */
  occluders: THREE.Object3D[];
  update(dt: number, elapsed: number): void;
}

function addCulDeSacBorders(scene: THREE.Scene): void {
  const { map: concMap, bumpMap: concBump } = getGroundTexture('concrete', 7);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd4c8b4,
    map: concMap,
    bumpMap: concBump,
    bumpScale: 0.03,
    roughness: 0.92,
  });

  // Raised concrete sidewalks framing the north, west, and east cul-de-sac edges
  const northWalk = new THREE.Mesh(new THREE.BoxGeometry(34, 0.14, 7.0), sidewalkMat);
  northWalk.position.set(0, 0.07, -13.8);
  northWalk.receiveShadow = true;
  scene.add(northWalk);

  for (const side of [-1, 1]) {
    const sideWalk = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.14, 26), sidewalkMat);
    sideWalk.position.set(side * 13.8, 0.07, 1.5);
    sideWalk.receiveShadow = true;
    scene.add(sideWalk);
  }

  // Painted yellow/cream barangay curbs along the cul-de-sac perimeter
  const yellowMat = flatMaterial(0xe0a62e, { roughness: 0.85 });
  const creamMat = flatMaterial(0xede6d6, { roughness: 0.88 });

  const northCurbGeo = new THREE.BoxGeometry(1.4, 0.17, 0.24);
  for (let i = 0; i < 15; i++) {
    const curb = new THREE.Mesh(northCurbGeo, i % 2 === 0 ? yellowMat : creamMat);
    curb.position.set(-9.8 + i * 1.4, 0.085, -10.3);
    curb.receiveShadow = true;
    curb.castShadow = true;
    scene.add(curb);
  }

  const sideCurbGeo = new THREE.BoxGeometry(0.24, 0.17, 1.5);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const curb = new THREE.Mesh(sideCurbGeo, i % 2 === 0 ? yellowMat : creamMat);
      curb.position.set(side * 10.3, 0.085, -9.5 + i * 1.5);
      curb.receiveShadow = true;
      curb.castShadow = true;
      scene.add(curb);
    }
  }
}

export function buildTumbangScenery(scene: THREE.Scene): TumbangScenery {
  const occluders: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];

  addCulDeSacBorders(scene);

  const place = (obj: THREE.Object3D, x: number, z: number, rotY = 0, occludes = false): void => {
    obj.position.set(x, 0, z);
    obj.rotation.y = rotY;
    scene.add(obj);
    if (occludes) occluders.push(obj);
  };

  // North cul-de-sac backdrop (facing +z toward the throwers)
  place(createSariSariStore(5.6, 4.4, { lit: true, awningColor: 0xd94b43 }), -6.2, -14.0, 0, true);
  place(createHouse(6.2, 4.8, 0xf2c6a0, 0x8f3b2b, { stories: 2, litWindows: true, awningColor: 0x3b6e8c }), 1.2, -14.2, 0, true);
  place(createHouse(5.6, 4.6, 0xe8d5b5, 0x456b59, { stories: 1, litWindows: true }), 8.6, -14.1, 0, true);

  // West perimeter
  place(createHouse(5.8, 4.6, 0xf0deb8, 0xb5523b, { stories: 1, litWindows: true }), -14.6, -5.0, Math.PI / 2, true);
  place(createWall(0.45, 5.2), -11.4, 0.8, 0, true);
  place(createJeepney(5.8, 2.35, { body: 0xe6e2d8, roof: 0x1e6091, primary: 0xe63946, accent: 0xffbe0b }), -12.8, 7.2, Math.PI / 2, true);

  // East perimeter
  place(createHouse(5.8, 4.6, 0xc7e0e8, 0x8f3b2b, { stories: 1, litWindows: true }), 14.6, -4.0, -Math.PI / 2, true);
  place(createWall(0.45, 4.8), 11.4, 1.8, 0, true);
  place(createTricycle(0xe05a3a), 12.2, 7.2, -Math.PI / 2 + 0.15, true);

  // Street furniture, tire planters, and potted plants along sidewalks
  place(createWoodenBench(2.0), -1.8, -11.0, 0);
  place(createTrashBin(), -8.8, -11.0, 0);

  for (const [x, z, color] of [
    [-11.0, -7.8, 0xe63946],
    [-11.0, -1.6, 0xffbe0b],
    [11.0, -7.2, 0x2a9d8f],
    [11.0, 4.4, 0xf77f00],
  ]) {
    const planter = createTirePlanter(color);
    planter.position.set(x, 0.14, z);
    scene.add(planter);
  }

  for (const [x, z, variant] of [
    [-8.0, -10.9, 'bougainvillea'],
    [5.2, -10.9, 'gumamela'],
    [10.9, -0.8, 'fern'],
    [-10.9, 3.6, 'bougainvillea'],
  ] as [number, number, 'bougainvillea' | 'gumamela' | 'fern'][]) {
    const p = createPottedPlant(variant);
    p.position.set(x, 0.14, z);
    scene.add(p);
  }

  // Warm golden-hour glowing street lamps
  place(createStreetLamp({ lit: true, height: 5.6 }), -10.5, -10.2, Math.PI * 0.25);
  place(createStreetLamp({ lit: true, height: 5.6 }), 10.5, -10.2, -Math.PI * 0.25);
  place(createStreetLamp({ lit: true, height: 5.6 }), -10.5, 9.2, Math.PI * 0.5);

  // Utility poles & overhead wires framing the cul-de-sac
  place(createUtilityPole(7.6), -10.8, -10.8, Math.PI / 4, true);
  place(createUtilityPole(7.6), 10.8, -10.8, -Math.PI / 4, true);
  scene.add(
    createUtilityWire({ x: -10.8, y: 7.2, z: -10.8 }, { x: 10.8, y: 7.2, z: -10.8 }, 0.65),
    createUtilityWire({ x: -10.8, y: 6.8, z: -10.8 }, { x: 10.8, y: 6.8, z: -10.8 }, 0.55),
  );

  // Tropical mango trees & palms framing the corners
  for (const [x, z, s] of [[-13.0, -12.0, 1.1], [13.2, -11.4, 1.05], [-12.6, 12.2, 1.0]]) {
    place(createTree(s), x, z, x * 0.3, true);
  }
  for (const [x, z, s] of [[12.8, 11.4, 1.0], [-14.2, 11.4, 0.95], [14.0, -13.4, 1.05]]) {
    place(createPalmTree(s), x, z, z * 0.25, true);
  }

  // Festive overhead banderitas high above the cul-de-sac corners (keeping play corridor clear)
  const strings: [{ x: number; z: number }, { x: number; z: number }, number][] = [
    [{ x: -10.6, z: -10.4 }, { x: 0.5, z: -10.8 }, 5.8],
    [{ x: 0.5, z: -10.8 }, { x: 10.6, z: -10.4 }, 5.8],
    [{ x: -10.6, z: -10.2 }, { x: -10.6, z: 2.0 }, 5.7],
    [{ x: 10.6, z: -10.2 }, { x: 10.6, z: 2.4 }, 5.7],
  ];
  for (const [a, b, h] of strings) {
    const band = createBanderitas(a, b, h, 0.7);
    scene.add(band);
    banderitas.push(band);
  }

  // Gentle golden sunset dust motes
  const motes: AmbientMotesHandle = createAmbientMotes(13, 'dust', 48);
  scene.add(motes.group);

  return {
    occluders,
    update(dt: number, elapsed: number): void {
      motes.update(dt);
      for (const b of banderitas) {
        updateBanderitas(b, elapsed);
      }
    },
  };
}
