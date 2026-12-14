import * as THREE from 'three';
import { getGroundTexture } from '../../core/textures';
import {
  createBanderitas,
  createPalmTree,
  createPottedPlant,
  createStreetLamp,
  createUtilityPole,
  createUtilityWire,
  updateBanderitas,
} from '../../entities/ambient';
import {
  boxMesh,
  createHouse,
  createJeepney,
  createLaundryLine,
  createSariSariStore,
  createTrashBin,
  createTree,
  createTricycle,
  createWoodenBench,
  flatMaterial,
} from '../../entities/props';

export interface PatinteroScenery {
  /** Tall props that may occlude characters from the isometric camera. */
  occluders: THREE.Object3D[];
  update(time: number): void;
}

function addCurbAndSidewalks(scene: THREE.Scene): void {
  const { map: concMap, bumpMap: concBump } = getGroundTexture('concrete', 8);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd6d0c4,
    map: concMap,
    bumpMap: concBump,
    bumpScale: 0.03,
    roughness: 0.92,
  });

  // Raised concrete sidewalks flanking both sides of the asphalt play street
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.14, 38), sidewalkMat);
    walk.position.set(side * 8.0, 0.07, 0);
    walk.receiveShadow = true;
    scene.add(walk);
  }

  // Alternating red/white painted Filipino street curb blocks along x = ±4.45
  const redMat = flatMaterial(0xc93b36, { roughness: 0.85 });
  const whiteMat = flatMaterial(0xf0ece0, { roughness: 0.88 });
  const curbGeo = new THREE.BoxGeometry(0.24, 0.17, 1.5);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 24; i++) {
      const z = -17.25 + i * 1.5;
      const curb = new THREE.Mesh(curbGeo, i % 2 === 0 ? redMat : whiteMat);
      curb.position.set(side * 4.45, 0.085, z);
      curb.receiveShadow = true;
      curb.castShadow = true;
      scene.add(curb);
    }
  }

  // Metal storm-drain grates along the gutters
  const grateMat = flatMaterial(0x3a3f47, { roughness: 0.6, metalness: 0.45 });
  const grateGeo = new THREE.BoxGeometry(0.45, 0.025, 0.9);
  for (const side of [-1, 1]) {
    for (const z of [-8, 0, 8]) {
      const grate = new THREE.Mesh(grateGeo, grateMat);
      grate.position.set(side * 4.05, 0.014, z);
      grate.receiveShadow = true;
      scene.add(grate);
    }
  }

  // Subtle street crosswalk stripes well beyond home/far zones
  const stripeMat = flatMaterial(0xeae5d6, { roughness: 0.92 });
  const stripeGeo = new THREE.BoxGeometry(0.45, 0.012, 1.6);
  for (const z of [-14.2, 14.2]) {
    for (let x = -3.0; x <= 3.0; x += 1.0) {
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.set(x, 0.008, z);
      stripe.receiveShadow = true;
      scene.add(stripe);
    }
  }
}

export function buildPatinteroScenery(scene: THREE.Scene): PatinteroScenery {
  const occluders: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];

  addCurbAndSidewalks(scene);

  const place = (obj: THREE.Object3D, x: number, z: number, rotY = 0, occludes = false): void => {
    obj.position.set(x, 0, z);
    obj.rotation.y = rotY;
    scene.add(obj);
    if (occludes) occluders.push(obj);
  };

  // West street frontage (facing +x toward the court)
  place(createSariSariStore(5.6, 4.4, { awningColor: 0xd94b43 }), -11.0, -9.0, Math.PI / 2, true);
  place(createHouse(6.2, 4.8, 0xf2e4c8, 0x3b6e8c, { stories: 2, awningColor: 0xe89b3c }), -11.4, 0.0, Math.PI / 2, true);
  place(createHouse(5.8, 4.6, 0xf2c6a0, 0x9e4332, { stories: 1 }), -11.2, 9.0, Math.PI / 2, true);

  // East street frontage (facing -x toward the court)
  place(createHouse(5.8, 4.6, 0xe8d5b5, 0xb5523b, { stories: 1 }), 11.2, -8.6, -Math.PI / 2, true);
  place(createHouse(6.2, 4.8, 0xc7e0e8, 0x456b59, { stories: 2, awningColor: 0x3f78a8 }), 11.4, 0.8, -Math.PI / 2, true);
  place(createHouse(5.8, 4.6, 0xf5dba8, 0x8f3b2b, { stories: 1 }), 11.2, 10.2, -Math.PI / 2, true);

  // Off-court parked Filipino vehicles
  place(createTricycle(0x2d7dd2), -6.8, -14.2, 0.35, true);
  place(createJeepney(5.8, 2.35), 7.0, -15.2, Math.PI / 2 - 0.12, true);

  // Sidewalk life: benches, potted plants, trash bins
  place(createWoodenBench(2.0), -5.6, -4.4, Math.PI / 2);
  place(createWoodenBench(2.0), 5.6, 5.4, -Math.PI / 2);
  place(createTrashBin(), -5.3, -10.6, 0);
  place(createTrashBin(), 5.3, 11.4, Math.PI);

  const plants: [number, number, 'bougainvillea' | 'gumamela' | 'fern'][] = [
    [-5.8, -2.0, 'bougainvillea'],
    [-5.8, 3.2, 'gumamela'],
    [-5.8, 10.6, 'fern'],
    [5.8, -5.2, 'gumamela'],
    [5.8, -1.6, 'fern'],
    [5.8, 7.6, 'bougainvillea'],
  ];
  for (const [x, z, variant] of plants) {
    const p = createPottedPlant(variant);
    p.position.set(x, 0.14, z);
    scene.add(p);
  }

  // Laundry line along west side yard
  scene.add(createLaundryLine({ x: -7.5, z: -4.2 }, { x: -7.5, z: 4.5 }, 2.9));

  // Tropical trees & palms framing the street corners
  for (const [x, z, s] of [[-9.2, -15.4, 1.05], [9.6, 15.6, 1.1], [-9.2, 15.0, 1.0]]) {
    place(createTree(s), x, z, x * 0.4, true);
  }
  for (const [x, z, s] of [[11.0, -14.8, 1.0], [-11.6, 14.6, 0.95], [11.8, 15.2, 1.0]]) {
    place(createPalmTree(s), x, z, z * 0.3, true);
  }

  // Utility poles + overhead wires + street lamps
  const poleCoords: [number, number][] = [
    [-5.0, -11.2],
    [-5.0, 11.2],
    [5.0, -11.2],
    [5.0, 11.2],
  ];
  for (const [px, pz] of poleCoords) {
    place(createUtilityPole(7.6), px, pz, px < 0 ? Math.PI / 2 : -Math.PI / 2, true);
  }
  scene.add(
    createUtilityWire({ x: -5.0, y: 7.2, z: -11.2 }, { x: -5.0, y: 7.2, z: 11.2 }, 0.55),
    createUtilityWire({ x: 5.0, y: 7.2, z: -11.2 }, { x: 5.0, y: 7.2, z: 11.2 }, 0.55),
    createUtilityWire({ x: -5.0, y: 6.8, z: -11.2 }, { x: 5.0, y: 6.8, z: -11.2 }, 0.4),
    createUtilityWire({ x: -5.0, y: 6.8, z: 11.2 }, { x: 5.0, y: 6.8, z: 11.2 }, 0.4),
  );

  place(createStreetLamp({ lit: false, height: 5.6 }), -4.9, -0.5, Math.PI / 2);
  place(createStreetLamp({ lit: false, height: 5.6 }), 4.9, 5.0, -Math.PI / 2);

  // Festive overhead banderitas crisscrossing the street
  const strings: [{ x: number; z: number }, { x: number; z: number }, number][] = [
    [{ x: -5.1, z: -10.8 }, { x: 5.1, z: -6.5 }, 5.6],
    [{ x: 5.1, z: -5.2 }, { x: -5.1, z: 0.4 }, 5.8],
    [{ x: -5.1, z: 1.5 }, { x: 5.1, z: 6.8 }, 5.6],
    [{ x: 5.1, z: 7.4 }, { x: -5.1, z: 11.0 }, 5.6],
  ];
  for (const [a, b, h] of strings) {
    const band = createBanderitas(a, b, h, 0.65);
    scene.add(band);
    banderitas.push(band);
  }

  // Subtle barangay street marker post near the north corner
  const post = boxMesh(0.08, 2.6, 0.08, 0x4b5563);
  post.position.set(-4.8, 1.3, -13.0);
  scene.add(post);

  return {
    occluders,
    update(time: number): void {
      for (const b of banderitas) {
        updateBanderitas(b, time);
      }
    },
  };
}
