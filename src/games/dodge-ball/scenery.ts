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
  createTree,
  createTricycle,
  createWall,
  createWoodenBench,
  flatMaterial,
} from '../../entities/props';

export interface DodgeBallScenery {
  occluders: THREE.Object3D[];
  update(dt: number, elapsed: number): void;
}

function addStreetSidewalks(scene: THREE.Scene): void {
  const { map: concMap, bumpMap: concBump } = getGroundTexture('concrete', 7);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd6cab5,
    map: concMap,
    bumpMap: concBump,
    bumpScale: 0.03,
    roughness: 0.92,
  });

  // East & West raised concrete sidewalks flanking the street court.
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.14, 29), sidewalkMat);
    walk.position.set(side * 12.2, 0.07, 0);
    walk.receiveShadow = true;
    scene.add(walk);
  }

  // Painted barangay curbs along both sides of the court.
  const orangeMat = flatMaterial(0xe07a3f, { roughness: 0.85 });
  const creamMat = flatMaterial(0xede6d6, { roughness: 0.88 });
  const curbGeo = new THREE.BoxGeometry(0.24, 0.17, 1.5);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 18; i += 1) {
      const curb = new THREE.Mesh(curbGeo, i % 2 === 0 ? orangeMat : creamMat);
      curb.position.set(side * 8.95, 0.085, -12.8 + i * 1.5);
      curb.receiveShadow = true;
      curb.castShadow = true;
      scene.add(curb);
    }
  }
}

export function buildDodgeBallScenery(scene: THREE.Scene): DodgeBallScenery {
  const occluders: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];

  addStreetSidewalks(scene);

  const place = (obj: THREE.Object3D, x: number, z: number, rotY = 0, occludes = false): void => {
    obj.position.set(x, 0, z);
    obj.rotation.y = rotY;
    scene.add(obj);
    if (occludes) occluders.push(obj);
  };

  // West barangay houses & sari-sari store
  place(createSariSariStore(5.4, 4.2, { lit: true, awningColor: 0xe63946 }), -12.6, -7.8, Math.PI / 2, true);
  place(createHouse(5.8, 4.6, 0xf2c6a0, 0x8f3b2b, { stories: 2, litWindows: true, awningColor: 0x2a9d8f }), -13.0, 0.5, Math.PI / 2, true);
  place(createHouse(5.4, 4.4, 0xe8d5b5, 0x3f6f8f, { stories: 1, litWindows: true }), -12.8, 8.6, Math.PI / 2, true);

  // East barangay houses & parked jeepney/tricycle
  place(createHouse(5.6, 4.6, 0xc7e0e8, 0xb5523b, { stories: 1, litWindows: true }), 13.0, -7.5, -Math.PI / 2, true);
  place(createWall(0.45, 5.0), 10.2, 0.2, 0, true);
  place(createJeepney(5.6, 2.3, { body: 0xe6e2d8, roof: 0x2a9d8f, primary: 0xff6b35, accent: 0xffbe0b }), 12.0, 7.6, -Math.PI / 2, true);
  place(createTricycle(0x3d8bff), -10.8, -13.2, 0.2, true);

  // Benches & planters along sidewalks
  place(createWoodenBench(2.0), -9.8, -3.5, Math.PI / 2);
  place(createWoodenBench(2.0), 9.8, -3.2, -Math.PI / 2);

  for (const [x, z, color] of [
    [-9.8, 4.5, 0xff6b35],
    [-9.8, -11.0, 0xffbe0b],
    [9.8, 3.8, 0x2ec4b6],
    [9.8, -11.2, 0xe63946],
  ]) {
    const planter = createTirePlanter(color);
    planter.position.set(x, 0.14, z);
    scene.add(planter);
  }

  for (const [x, z, variant] of [
    [-9.7, 0.5, 'bougainvillea'],
    [9.7, -0.5, 'gumamela'],
    [-9.7, 11.2, 'fern'],
    [9.7, 11.2, 'bougainvillea'],
  ] as [number, number, 'bougainvillea' | 'gumamela' | 'fern'][]) {
    const p = createPottedPlant(variant);
    p.position.set(x, 0.14, z);
    scene.add(p);
  }

  // Street lamps & utility poles
  place(createStreetLamp({ lit: true, height: 5.6 }), -9.4, -9.2, Math.PI * 0.35);
  place(createStreetLamp({ lit: true, height: 5.6 }), 9.4, -9.2, -Math.PI * 0.35);
  place(createStreetLamp({ lit: true, height: 5.6 }), -9.4, 9.2, Math.PI * 0.65);
  place(createStreetLamp({ lit: true, height: 5.6 }), 9.4, 9.2, -Math.PI * 0.65);

  place(createUtilityPole(7.6), -9.9, -12.2, Math.PI / 4, true);
  place(createUtilityPole(7.6), 9.9, -12.2, -Math.PI / 4, true);
  scene.add(
    createUtilityWire({ x: -9.9, y: 7.2, z: -12.2 }, { x: 9.9, y: 7.2, z: -12.2 }, 0.65),
  );

  // Tropical trees & palms framing the ends
  for (const [x, z, s] of [[-12.2, -13.6, 1.05], [12.4, -13.4, 1.0], [-12.0, 13.6, 1.0]]) {
    place(createTree(s), x, z, x * 0.3, true);
  }
  for (const [x, z, s] of [[12.4, 13.0, 1.0], [-14.0, -4.0, 0.95], [14.0, -3.5, 1.0]]) {
    place(createPalmTree(s), x, z, z * 0.2, true);
  }

  // Overhead fiesta banderitas across both ends of the court
  const strings: [{ x: number; z: number }, { x: number; z: number }, number][] = [
    [{ x: -9.5, z: -10.8 }, { x: 9.5, z: -10.8 }, 5.9],
    [{ x: -9.5, z: 10.8 }, { x: 9.5, z: 10.8 }, 5.9],
  ];
  for (const [a, b, h] of strings) {
    const band = createBanderitas(a, b, h, 0.75);
    scene.add(band);
    banderitas.push(band);
  }

  const motes: AmbientMotesHandle = createAmbientMotes(14, 'dust', 42);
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
