import * as THREE from 'three';
import type { Vec2 } from '../core/types';
import { getGroundTexture } from '../core/textures';
import type { Aabb } from '../entities/collision';
import {
  createAmbientMotes,
  createBanderitas,
  createPalmTree,
  createPottedPlant,
  createStreetLamp,
  createUtilityPole,
  createUtilityWire,
  type AmbientMotesHandle,
} from '../entities/ambient';
import {
  boxMesh,
  createBasketballHoop,
  createGazebo,
  createHouse,
  createJeepney,
  createSariSariStore,
  createTirePlanter,
  createTrashBin,
  createTree,
  createTricycle,
  createWoodenBench,
  flatMaterial,
} from '../entities/props';

export const HUB_BOUNDS = 15;

export interface HubSceneryResult {
  /** Tall props registered with OcclusionCutout so the player stays visible behind them. */
  props: THREE.Object3D[];
  banderitas: THREE.Group[];
  motes: AmbientMotesHandle;
}

type Builder = (w: number, d: number) => THREE.Object3D;

interface PlacedBuilding {
  box: Aabb;
  rotY?: number;
  build: Builder;
}

const BUILDINGS: PlacedBuilding[] = [
  {
    box: { minX: -14.8, maxX: -8.6, minZ: -14.4, maxZ: -9.6 },
    build: (w, d) => createHouse(w, d, 0xefe0c0, 0xb5523b, { stories: 2, litWindows: true, awningColor: 0x2a9d8f }),
  },
  {
    box: { minX: -3.3, maxX: 3.3, minZ: -14.8, maxZ: -10.0 },
    build: (w, d) => createHouse(w, d, 0xf2c6a0, 0x8f3b2b, { stories: 1, litWindows: true, awningColor: 0xe07a5f }),
  },
  {
    box: { minX: 8.2, maxX: 13.8, minZ: -14.2, maxZ: -9.6 },
    build: (w, d) => createSariSariStore(w, d, { lit: true, awningColor: 0xe04f4f }),
  },
  {
    box: { minX: -4.0, maxX: 2.0, minZ: 7.12, maxZ: 9.47 },
    build: (w, d) => createJeepney(w, d, { body: 0xe4e8ec, roof: 0x2a5db0, primary: 0xe63946, accent: 0xffc300 }),
  },
  // Side perimeter houses framing the plaza edges.
  {
    box: { minX: -15.8, maxX: -11.2, minZ: -6.4, maxZ: -0.6 },
    rotY: Math.PI / 2,
    build: (w, d) => createHouse(d, w, 0xbcd8e6, 0x3f6f8f, { stories: 1, litWindows: true, awningColor: 0xf4a261 }),
  },
  {
    box: { minX: 12.8, maxX: 17.4, minZ: -7.2, maxZ: -1.4 },
    rotY: -Math.PI / 2,
    build: (w, d) => createHouse(d, w, 0xf4dc9c, 0xa84c35, { stories: 2, litWindows: true, awningColor: 0x3b82f6 }),
  },
];

const TREES: Vec2[] = [
  { x: -12, z: 3 },
  { x: 12.5, z: 4 },
  { x: -5.5, z: -10.0 },
  { x: 5.6, z: -9.8 },
  { x: 10.6, z: -6.2 },
];

const PALMS: Vec2[] = [
  { x: -13.2, z: 5.4 },
  { x: 13.4, z: 5.4 },
  { x: -13.8, z: -8.0 },
  { x: 14.2, z: -8.4 },
];

const GAZEBO_CENTER: Vec2 = { x: 0, z: -1 };
const GAZEBO_BOX: Aabb = { minX: -2.25, maxX: 2.25, minZ: -3.25, maxZ: 1.25 };

const EXTRA_COLLIDERS: Aabb[] = [
  GAZEBO_BOX,
  // Parked tricycles along the street.
  { minX: 5.05, maxX: 7.95, minZ: 7.55, maxZ: 9.65 },
  { minX: -10.95, maxX: -8.05, minZ: 7.55, maxZ: 9.65 },
  // Basketball hoop footing.
  { minX: 11.4, maxX: 12.4, minZ: -1.0, maxZ: 0.0 },
];

export const HUB_COLLIDERS: Aabb[] = [
  ...BUILDINGS.map((b) => b.box),
  ...TREES.map((t) => ({ minX: t.x - 0.35, maxX: t.x + 0.35, minZ: t.z - 0.35, maxZ: t.z + 0.35 })),
  ...PALMS.map((p) => ({ minX: p.x - 0.3, maxX: p.x + 0.3, minZ: p.z - 0.3, maxZ: p.z + 0.3 })),
  ...EXTRA_COLLIDERS,
];

function groundMat(kind: 'asphalt' | 'plaza' | 'court', repeat: number, tintColor: number): THREE.MeshStandardMaterial {
  if (typeof document === 'undefined') return flatMaterial(tintColor, { roughness: 0.96 });
  const { map, bumpMap } = getGroundTexture(kind, repeat);
  return new THREE.MeshStandardMaterial({
    color: tintColor,
    map,
    bumpMap,
    bumpScale: 0.03,
    roughness: 0.94,
  });
}

function addGroundAndPaths(scene: THREE.Scene, padPositions: Vec2[]): void {
  // Textured asphalt street along z = 8.3 with concrete curbs and road dashes.
  const street = new THREE.Mesh(new THREE.PlaneGeometry(HUB_BOUNDS * 3, 4.2), groundMat('asphalt', 9, 0x56575c));
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, 0.012, 8.3);
  street.receiveShadow = true;
  scene.add(street);

  for (const cz of [6.15, 10.45]) {
    const curb = boxMesh(HUB_BOUNDS * 3, 0.14, 0.28, 0xd4cbbd);
    curb.position.set(0, 0.07, cz);
    scene.add(curb);
  }
  for (let dx = -18; dx <= 18; dx += 3.2) {
    const dash = boxMesh(1.4, 0.014, 0.14, 0xf2d06b);
    dash.position.set(dx, 0.018, 8.3);
    scene.add(dash);
  }

  // Main circular barangay plaza with tiled stone texture and perimeter curb ring.
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(9.2, 48), groundMat('plaza', 6, 0xd8b98a));
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(GAZEBO_CENTER.x, 0.01, GAZEBO_CENTER.z);
  plaza.receiveShadow = true;
  scene.add(plaza);

  const plazaRim = new THREE.Mesh(
    new THREE.TorusGeometry(9.2, 0.12, 8, 48),
    flatMaterial(0xcabca6, { roughness: 0.9 }),
  );
  plazaRim.rotation.x = Math.PI / 2;
  plazaRim.position.set(GAZEBO_CENTER.x, 0.05, GAZEBO_CENTER.z);
  plazaRim.receiveShadow = true;
  scene.add(plazaRim);

  // Radiating stone footpaths from gazebo center to every game pad and south to the street.
  const targets: Vec2[] = [...padPositions, { x: 0, z: 6.1 }];
  for (const target of targets) {
    const dx = target.x - GAZEBO_CENTER.x;
    const dz = target.z - GAZEBO_CENTER.z;
    const len = Math.hypot(dx, dz);
    const path = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.02, len),
      flatMaterial(0xe3d2b4, { roughness: 0.94 }),
    );
    path.position.set((GAZEBO_CENTER.x + target.x) / 2, 0.016, (GAZEBO_CENTER.z + target.z) / 2);
    path.rotation.y = Math.atan2(dx, dz);
    path.receiveShadow = true;
    scene.add(path);
  }

  // Subtle stone apron under each game pad.
  for (const pos of padPositions) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.32, 1.62, 32),
      flatMaterial(0xcabaa0, { roughness: 0.92, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.02, pos.z);
    ring.receiveShadow = true;
    scene.add(ring);
  }

  // Compact half-court apron for the east basketball hoop corner.
  const court = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.6), groundMat('court', 2, 0xb59c76));
  court.rotation.x = -Math.PI / 2;
  court.position.set(10.2, 0.014, -0.5);
  court.receiveShadow = true;
  scene.add(court);
}

/** Builds the complete Barangay Plaza golden-hour fiesta diorama. */
export function buildHubScenery(scene: THREE.Scene, padPositions: Vec2[]): HubSceneryResult {
  const props: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];

  addGroundAndPaths(scene, padPositions);

  // Central fiesta gazebo / bandstand landmark.
  const gazebo = createGazebo(2.4);
  gazebo.position.set(GAZEBO_CENTER.x, 0, GAZEBO_CENTER.z);
  scene.add(gazebo);
  props.push(gazebo);

  // Perimeter houses, sari-sari store, and parked jeepney.
  for (const { box, rotY, build } of BUILDINGS) {
    const obj = build(box.maxX - box.minX, box.maxZ - box.minZ);
    obj.position.set((box.minX + box.maxX) / 2, 0, (box.minZ + box.maxZ) / 2);
    if (rotY) obj.rotation.y = rotY;
    scene.add(obj);
    props.push(obj);
  }

  // Distant south-of-street backdrop houses (beyond walkable bounds) for depth.
  for (const [hx, wall, roof] of [
    [-9.5, 0xead8b5, 0x8f3b2b],
    [8.5, 0xc7dcd0, 0x3b6d8c],
  ] as [number, number, number][]) {
    const bgHouse = createHouse(6.4, 4.8, wall, roof, { litWindows: true });
    bgHouse.position.set(hx, 0, 14.8);
    bgHouse.rotation.y = Math.PI;
    scene.add(bgHouse);
  }

  // Parked Filipino tricycles along the street.
  const trikeEast = createTricycle(0x2a7de1);
  trikeEast.position.set(6.5, 0, 8.6);
  trikeEast.rotation.y = Math.PI + 0.06;
  scene.add(trikeEast);
  props.push(trikeEast);

  const trikeWest = createTricycle(0xe63946);
  trikeWest.position.set(-9.5, 0, 8.6);
  trikeWest.rotation.y = -0.05;
  scene.add(trikeWest);
  props.push(trikeWest);

  // East barangay basketball hoop corner.
  const hoop = createBasketballHoop();
  hoop.position.set(11.9, 0, -0.5);
  hoop.rotation.y = -Math.PI / 2;
  scene.add(hoop);
  props.push(hoop);

  // Tropical mango/narra trees and perimeter palm trees.
  for (const t of TREES) {
    const tree = createTree(1.05);
    tree.position.set(t.x, 0, t.z);
    scene.add(tree);
    props.push(tree);
  }
  for (const p of PALMS) {
    const palm = createPalmTree(1.0);
    palm.position.set(p.x, 0, p.z);
    scene.add(palm);
    props.push(palm);
  }

  // Plaza wooden benches, tire planters, potted tropical plants & street bins.
  for (const [bx, bz, ry] of [
    [-5.6, 5.1, 0.28],
    [5.6, 5.1, -0.28],
    [-8.6, -2.4, Math.PI / 2 - 0.15],
    [7.8, -5.8, -Math.PI / 3],
  ] as [number, number, number][]) {
    const bench = createWoodenBench(2.0);
    bench.position.set(bx, 0, bz);
    bench.rotation.y = ry;
    scene.add(bench);
  }

  for (const [tx, tz, col] of [
    [-2.4, 5.6, 0xe85d75],
    [2.4, 5.6, 0xffbe0b],
    [-8.8, 0.6, 0x2a9d8f],
    [8.8, 0.6, 0xe85d75],
  ] as [number, number, number][]) {
    const planter = createTirePlanter(col);
    planter.position.set(tx, 0, tz);
    scene.add(planter);
  }

  const plantVariants: ('bougainvillea' | 'gumamela' | 'fern')[] = ['bougainvillea', 'gumamela', 'fern'];
  for (const [i, [px, pz]] of [
    [-2.8, -2.8],
    [2.8, -2.8],
    [7.6, -9.2],
    [-8.4, -9.2],
  ].entries()) {
    const pot = createPottedPlant(plantVariants[i % plantVariants.length]);
    pot.position.set(px, 0, pz);
    scene.add(pot);
  }

  for (const [bx, bz] of [[7.6, -8.2], [10.8, 1.5]] as [number, number][]) {
    const bin = createTrashBin();
    bin.position.set(bx, 0, bz);
    scene.add(bin);
  }

  // Utility poles + overhead wires along the north curb of the street.
  const poleXs = [-11.5, 0, 11.5];
  for (const px of poleXs) {
    const pole = createUtilityPole(7.6);
    pole.position.set(px, 0, 5.9);
    scene.add(pole);
    props.push(pole);
  }
  for (let i = 0; i < poleXs.length - 1; i++) {
    for (const wy of [6.8, 7.2]) {
      scene.add(createUtilityWire({ x: poleXs[i], y: wy, z: 5.9 }, { x: poleXs[i + 1], y: wy, z: 5.9 }, 0.48));
    }
  }

  // Warm golden-hour street lamps ringing the plaza.
  for (const [lx, lz, ry] of [
    [-8.4, 5.5, 0.4],
    [8.4, 5.5, -0.4],
    [-7.4, -7.8, Math.PI - 0.5],
    [7.4, -7.8, Math.PI + 0.5],
  ] as [number, number, number][]) {
    const lamp = createStreetLamp({ lit: true, height: 5.6 });
    lamp.position.set(lx, 0, lz);
    lamp.rotation.y = ry;
    scene.add(lamp);
    props.push(lamp);
  }

  // Colorful crisscrossing fiesta banderitas overhead.
  const spans: [Vec2, Vec2, number][] = [
    [{ x: -11.5, z: 5.9 }, { x: 0, z: -1 }, 5.6],
    [{ x: 11.5, z: 5.9 }, { x: 0, z: -1 }, 5.6],
    [{ x: -10.5, z: -9.0 }, { x: 0, z: -1 }, 5.8],
    [{ x: 10.5, z: -9.0 }, { x: 0, z: -1 }, 5.8],
    [{ x: -11.5, z: 5.9 }, { x: -10.5, z: -9.0 }, 6.0],
    [{ x: 11.5, z: 5.9 }, { x: 10.5, z: -9.0 }, 6.0],
  ];
  for (const [a, b, h] of spans) {
    const strand = createBanderitas(a, b, h, 0.75);
    scene.add(strand);
    banderitas.push(strand);
  }

  // Warm golden afternoon dust motes drifting across the plaza.
  const motes = createAmbientMotes(HUB_BOUNDS, 'dust', 55);
  scene.add(motes.group);

  return { props, banderitas, motes };
}
