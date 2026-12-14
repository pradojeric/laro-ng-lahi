import * as THREE from 'three';
import { getGroundTexture, type GroundTextureKind } from '../../core/textures';
import {
  createBanderitas, createPalmTree, createPottedPlant, createStreetLamp, createUtilityPole, createUtilityWire,
} from '../../entities/ambient';
import { createLabelSprite } from '../../entities/label-sprite';
import {
  boxMesh, createBasketballHoop, createChalkLine, createChalkRing, createHouse, createJeepney, createLaundryLine,
  createSariSariStore, createTirePlanter, createTrashBin, createTree, createTricycle, createWoodenBench, cylinderMesh,
  surfaceMaterial,
} from '../../entities/props';
import { COURT, STREET } from './sim';
import { RUMBLE_COURT } from './rumble/sim';

/** Bunting colors, shared with the sipa's straw tails. */
export const FESTIVE_COLORS = [0xe63946, 0xffbe0b, 0x2ec4b6, 0xff006e, 0x8ac926, 0xff9f1c, 0x3a86ff, 0xf7f4ea];

export interface SipaSceneryResult {
  props: THREE.Object3D[];
  banderitas: THREE.Group[];
}

const HOUSE_COLORS: Array<[number, number]> = [
  [0xf2c6a0, 0x8f3b2b],
  [0xe9d8b4, 0xb5523b],
  [0xcfe3c8, 0x5a7d4a],
  [0xf6dfa4, 0x9c5a2e],
  [0xd9c7e8, 0x6b4f8f],
];

function texturedSlab(
  w: number,
  d: number,
  y: number,
  kind: GroundTextureKind,
  color: number,
  repeat = 6,
  roughness = 0.88,
): THREE.Mesh {
  const { map, bumpMap } = getGroundTexture(kind, repeat);
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, 0.02, d),
    new THREE.MeshStandardMaterial({ color, map, bumpMap, bumpScale: 0.03, roughness }),
  );
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

function chalkBox(hw: number, hd: number): THREE.Mesh[] {
  return [
    createChalkLine({ x: -hw, z: -hd }, { x: hw, z: -hd }, 0.14),
    createChalkLine({ x: -hw, z: hd }, { x: hw, z: hd }, 0.14),
    createChalkLine({ x: -hw, z: -hd }, { x: -hw, z: hd }, 0.14),
    createChalkLine({ x: hw, z: -hd }, { x: hw, z: hd }, 0.14),
  ];
}

function addPerimeterCurb(scene: THREE.Scene, hw: number, hd: number): void {
  const curbMat = surfaceMaterial('hollowblock', 0xd6cdc0, { roughness: 0.94 });
  const add = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), curbMat);
    m.position.set(x, 0.06, z);
    m.receiveShadow = true;
    m.castShadow = true;
    scene.add(m);
  };
  add(0.3, hd * 2 + 0.6, -(hw + 0.15), 0);
  add(0.3, hd * 2 + 0.6, hw + 0.15, 0);
  add(hw * 2, 0.3, 0, -(hd + 0.15));
  add(hw * 2, 0.3, 0, hd + 0.15);
}

/** Painted half-court markings for the end at sign * halfDepth: key and three-point arc. */
function courtEndLines(sign: 1 | -1, hd: number, keyDepth = 5.8, keyHalfW = 2.45, arcRadius = 6.3): THREE.Mesh[] {
  const lines: THREE.Mesh[] = [];
  const baseZ = sign * hd;
  const keyZ = sign * (hd - keyDepth);
  lines.push(
    createChalkLine({ x: -keyHalfW, z: baseZ }, { x: -keyHalfW, z: keyZ }, 0.1),
    createChalkLine({ x: keyHalfW, z: baseZ }, { x: keyHalfW, z: keyZ }, 0.1),
    createChalkLine({ x: -keyHalfW, z: keyZ }, { x: keyHalfW, z: keyZ }, 0.1),
  );
  const center = { x: 0, z: sign * (hd - 1.5) };
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const a0 = -Math.PI / 2 + (i / steps) * Math.PI;
    const a1 = -Math.PI / 2 + ((i + 1) / steps) * Math.PI;
    lines.push(createChalkLine(
      { x: Math.sin(a0) * arcRadius, z: center.z - sign * Math.cos(a0) * arcRadius },
      { x: Math.sin(a1) * arcRadius, z: center.z - sign * Math.cos(a1) * arcRadius },
      0.1,
    ));
  }
  return lines;
}

/**
 * Freestyle backdrop: golden-hour barangay open half-court with painted lines, basketball hoop,
 * wooden benches, sari-sari store, parked tricycle & jeepney, street lamps, palms, and banderitas.
 */
export function buildFreestyleCourt(scene: THREE.Scene): SipaSceneryResult {
  const props: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];
  const hw = COURT.halfWidth;
  const hd = COURT.halfDepth;

  // Concrete apron + painted barangay half-court surface + terracotta key.
  const apron = texturedSlab(hw * 2 + 3.2, hd * 2 + 3.2, 0.001, 'concrete', 0xb6aca0, 8, 0.92);
  const floor = texturedSlab(hw * 2 + 0.3, hd * 2 + 0.3, 0.004, 'court', 0x4b8770, 5, 0.86);
  const keyPad = texturedSlab(4.2, 4.4, 0.006, 'court', 0xc25f45, 3, 0.88);
  keyPad.position.z = -(hd - 2.2);
  scene.add(apron, floor, keyPad);
  addPerimeterCurb(scene, hw + 1.6, hd + 1.6);

  scene.add(
    ...chalkBox(hw, hd),
    createChalkRing({ x: 0, z: 0 }, 2.2, 0.12),
    ...courtEndLines(-1, hd, 4.4, 2.1, 5.4),
  );

  // Barangay street basketball hoop behind the far (-z) baseline.
  const hoop = createBasketballHoop();
  hoop.position.set(0, 0, -(hd + 0.78));
  scene.add(hoop);
  props.push(hoop);

  // Spectator wooden benches, trash bin & tire planters along the court apron.
  for (const [bx, bz, ry] of [
    [-(hw + 1.05), -2.4, Math.PI / 2],
    [-(hw + 1.05), 2.4, Math.PI / 2],
    [hw + 1.05, -2.6, -Math.PI / 2],
  ] as [number, number, number][]) {
    const bench = createWoodenBench(2.0);
    bench.position.set(bx, 0, bz);
    bench.rotation.y = ry;
    scene.add(bench);
  }
  const bin = createTrashBin();
  bin.position.set(-(hw + 1.1), 0, 4.4);
  scene.add(bin);
  for (const [px, pz, col] of [
    [-(hw + 1.1), -(hd + 0.8), 0xe85d75],
    [hw + 1.1, -(hd + 0.8), 0xffbe0b],
    [-(hw + 1.1), hd + 0.8, 0x2ec4b6],
  ] as [number, number, number][]) {
    const planter = createTirePlanter(col);
    planter.position.set(px, 0, pz);
    scene.add(planter);
  }

  // Sari-sari store & warm-lit neighborhood houses behind the court.
  const store = createSariSariStore(5.6, 4.4, { lit: true });
  store.position.set(-5.6, 0, -(hd + 5.0));
  const house1 = createHouse(6.0, 4.8, 0xf2c6a0, 0x8f3b2b, { stories: 2, litWindows: true });
  house1.position.set(5.6, 0, -(hd + 5.2));
  const house2 = createHouse(5.8, 4.6, 0xe9d8b4, 0x3f6f8f, { stories: 1, litWindows: true });
  house2.position.set(-(hw + 5.4), 0, -2.6);
  house2.rotation.y = Math.PI / 2;
  scene.add(store, house1, house2);
  props.push(store, house1, house2);

  // Potted plants beside the sari-sari store.
  const p1 = createPottedPlant('bougainvillea');
  p1.position.set(-8.5, 0, -(hd + 2.6));
  const p2 = createPottedPlant('gumamela');
  p2.position.set(-2.7, 0, -(hd + 2.6));
  scene.add(p1, p2);

  // Parked tricycle & jeepney on the side barangay road.
  const trike = createTricycle(0x2a7de1);
  trike.position.set(hw + 3.8, 0, 2.2);
  trike.rotation.y = -Math.PI / 2 + 0.15;
  const jeep = createJeepney(5.8, 2.35);
  jeep.position.set(-(hw + 4.4), 0, 5.4);
  jeep.rotation.y = Math.PI / 2;
  scene.add(trike, jeep);
  props.push(trike, jeep);

  // Glowing golden-hour street lamps at opposite court corners.
  const lampA = createStreetLamp({ lit: true, height: 5.6 });
  lampA.position.set(-(hw + 1.8), 0, -(hd + 1.8));
  lampA.rotation.y = Math.PI / 4;
  const lampB = createStreetLamp({ lit: true, height: 5.6 });
  lampB.position.set(hw + 1.8, 0, -(hd + 1.8));
  lampB.rotation.y = -Math.PI / 4;
  scene.add(lampA, lampB);
  props.push(lampA, lampB);

  // Mango trees & tropical coconut palms framing the corners.
  for (const [x, z, s] of [[-10.8, -8.0, 1.05], [10.4, -4.6, 1.0], [-10.8, 10.4, 0.95]] as [number, number, number][]) {
    const tree = createTree(s);
    tree.position.set(x, 0, z);
    scene.add(tree);
    props.push(tree);
  }
  for (const [x, z, s, ry] of [
    [10.2, 6.2, 1.0, 2.1],
    [-10.0, -(hd + 4.0), 1.05, -0.5],
    [10.0, -(hd + 3.8), 0.95, 0.7],
  ] as [number, number, number, number][]) {
    const palm = createPalmTree(s);
    palm.position.set(x, 0, z);
    palm.rotation.y = ry;
    scene.add(palm);
    props.push(palm);
  }

  // Overhead fiesta banderitas.
  const b1 = createBanderitas({ x: -(hw + 1.8), z: -(hd + 1.2) }, { x: hw + 1.8, z: -(hd + 1.2) }, 5.5, 0.65);
  const b2 = createBanderitas({ x: -(hw + 1.8), z: -hd * 0.4 }, { x: -(hw + 1.8), z: hd * 0.6 }, 5.4, 0.55);
  scene.add(b1, b2);
  banderitas.push(b1, b2);

  return { props, banderitas };
}

/**
 * 1v1 kalye backdrop: golden-hour barangay street with warm-lit houses, sari-sari store,
 * street lamps, utility poles/wires, laundry line, parked jeepney & tricycle, and banderitas.
 */
export function buildStreet(scene: THREE.Scene): SipaSceneryResult {
  const props: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];
  const hw = STREET.halfWidth;
  const hd = STREET.halfDepth;

  const road = texturedSlab(hw * 2 + 0.4, hd * 2 + 0.4, 0.002, 'asphalt', 0x8e867e, 8, 0.94);
  scene.add(road, ...chalkBox(hw, hd));

  const curbMat = surfaceMaterial('hollowblock', 0xd8cfc0, { roughness: 0.94 });
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.14, hd * 2 + 0.4), curbMat);
    curb.position.set(side * (hw + 0.38), 0.07, 0);
    curb.receiveShadow = true;
    curb.castShadow = true;
    scene.add(curb);
  }

  // Far side (-x): houses & sari-sari store facing the street (+x).
  const houseLen = 5.6;
  const count = 4;
  const step = (hd * 2) / count;
  for (let i = 0; i < count; i++) {
    const z = -hd + step * (i + 0.5);
    const [wall, roof] = HOUSE_COLORS[i % HOUSE_COLORS.length];
    const building = i === 1
      ? createSariSariStore(houseLen, 4.4, { lit: true })
      : createHouse(houseLen, 4.6, wall, roof, { stories: i % 2 === 0 ? 2 : 1, litWindows: true });
    building.rotation.y = Math.PI / 2;
    building.position.set(-(hw + 3.1), 0, z);
    scene.add(building);
    props.push(building);
  }

  const storeBench = createWoodenBench(2.0);
  storeBench.position.set(-(hw + 0.72), 0, -2.8);
  storeBench.rotation.y = Math.PI / 2;
  scene.add(storeBench);

  for (const [pz, v] of [[-5.2, 'bougainvillea'], [5.2, 'gumamela']] as [number, 'bougainvillea' | 'gumamela'][]) {
    const plant = createPottedPlant(v);
    plant.position.set(-(hw + 0.7), 0, pz);
    scene.add(plant);
  }

  // Near side (+x): low fence so the street stays visible, houses set back behind small yards.
  const fence = boxMesh(0.14, 0.55, hd * 2 + 0.4, 0xb08a5a);
  fence.position.set(hw + 0.75, 0.275, 0);
  scene.add(fence);
  for (let i = 0; i < count; i++) {
    const z = -hd + step * (i + 0.5);
    const [wall, roof] = HOUSE_COLORS[(i + 2) % HOUSE_COLORS.length];
    const house = createHouse(houseLen, 4.6, wall, roof, { litWindows: true });
    house.rotation.y = -Math.PI / 2;
    house.position.set(hw + 6.8, 0, z);
    scene.add(house);
    props.push(house);
    if (i === 0 || i === 3) {
      const palm = createPalmTree(0.95);
      palm.position.set(hw + 2.7, 0, z + step * 0.2);
      palm.rotation.y = i * 1.4;
      scene.add(palm);
      props.push(palm);
    } else if (i === 1) {
      const tree = createTree(0.92);
      tree.position.set(hw + 2.7, 0, z);
      scene.add(tree);
      props.push(tree);
    }
  }

  scene.add(createLaundryLine({ x: hw + 2.2, z: 0.4 }, { x: hw + 2.2, z: 3.8 }, 2.9));

  // Far end (-z): parked jeepney + tricycle.
  const jeep = createJeepney(5.8, 2.35);
  jeep.position.set(-0.8, 0, -(hd + 2.0));
  const trike = createTricycle(0xd64040);
  trike.position.set(4.0, 0, -(hd + 2.0));
  trike.rotation.y = Math.PI - 0.25;
  scene.add(jeep, trike);
  props.push(jeep, trike);

  // Near end (+z): low wall with a "KALYE" sign.
  const endWall = boxMesh(hw * 2 + 1.2, 0.7, 0.3, 0xd8cfc0);
  endWall.position.set(0, 0.35, hd + 0.6);
  const sign = createLabelSprite('KALYE', { background: '#ffd23f', height: 0.6 });
  sign.position.set(0, 1.4, hd + 0.6);
  scene.add(endWall, sign);

  // Street lamps & utility poles along the far (-x) curb.
  for (const lz of [-hd * 0.55, hd * 0.55]) {
    const lamp = createStreetLamp({ lit: true, height: 5.6 });
    lamp.position.set(-(hw + 0.55), 0, lz);
    lamp.rotation.y = Math.PI / 2;
    scene.add(lamp);
    props.push(lamp);
  }
  const poleA = createUtilityPole(7.6);
  poleA.position.set(-(hw + 0.75), 0, -(hd - 0.5));
  poleA.rotation.y = Math.PI / 2;
  const poleB = createUtilityPole(7.6);
  poleB.position.set(-(hw + 0.75), 0, hd - 0.5);
  poleB.rotation.y = Math.PI / 2;
  scene.add(poleA, poleB);
  props.push(poleA, poleB);
  scene.add(
    createUtilityWire({ x: -(hw + 0.55), y: 7.2, z: -(hd - 0.5) }, { x: -(hw + 0.55), y: 7.2, z: hd - 0.5 }, 0.55),
  );

  // Banderitas strung across the street.
  for (const z of [-hd * 0.6, 0, hd * 0.6]) {
    const b = createBanderitas({ x: -(hw + 0.8), z }, { x: hw + 0.8, z }, 5.4, 0.6);
    scene.add(b);
    banderitas.push(b);
  }
  return { props, banderitas };
}

/**
 * Royal Rumble backdrop: golden-hour barangay basketball court with hoops at both ends,
 * bounce fence, wooden benches for knocked-out players, street lamps, vehicles, and houses.
 */
export function buildBasketballCourt(scene: THREE.Scene): SipaSceneryResult {
  const props: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];
  const hw = RUMBLE_COURT.halfWidth;
  const hd = RUMBLE_COURT.halfDepth;

  const apron = texturedSlab(hw * 2 + 4.8, hd * 2 + 3.6, 0.001, 'concrete', 0xa89f94, 10, 0.94);
  const floor = texturedSlab(hw * 2, hd * 2, 0.004, 'court', 0x43876a, 6, 0.86);
  const keyPaint = (sign: 1 | -1) => {
    const m = texturedSlab(4.9, 5.8, 0.006, 'court', 0xc4553b, 3, 0.88);
    m.position.z = sign * (hd - 2.9);
    return m;
  };
  scene.add(apron, floor, keyPaint(1), keyPaint(-1));
  scene.add(
    ...chalkBox(hw, hd),
    createChalkLine({ x: -hw, z: 0 }, { x: hw, z: 0 }, 0.1),
    createChalkRing({ x: 0, z: 0 }, 1.8, 0.1),
    ...courtEndLines(1, hd),
    ...courtEndLines(-1, hd),
  );

  // Upgraded barangay basketball hoops behind both baselines, facing the court.
  for (const sign of [1, -1] as const) {
    const hoop = createBasketballHoop();
    hoop.position.set(0, 0, sign * (hd + 1.05));
    hoop.rotation.y = sign === 1 ? Math.PI : 0;
    scene.add(hoop);
    props.push(hoop);
  }

  // Fence just outside the court edge where the sipa bounces back (low on camera sides +x/+z).
  const fx = hw + 0.2;
  const fz = hd + 0.2;
  const farRail = (w: number, d: number, x: number, z: number) => {
    const g = new THREE.Group();
    for (const y of [0.5, 1.6]) {
      const rail = boxMesh(w, 0.07, d, 0x7d8a94);
      rail.position.set(x, y, z);
      g.add(rail);
    }
    return g;
  };
  const nearX = boxMesh(0.07, 0.07, fz * 2, 0x7d8a94);
  nearX.position.set(fx, 0.45, 0);
  const nearZ = boxMesh(fx * 2, 0.07, 0.07, 0x7d8a94);
  nearZ.position.set(0, 0.45, fz);
  scene.add(farRail(0.07, fz * 2, -fx, 0), farRail(fx * 2, 0.07, 0, -fz), nearX, nearZ);
  for (let z = -fz; z <= fz + 0.01; z += 2.6) {
    const far = cylinderMesh(0.05, 0.05, 1.8, 0x5f6b74, 6);
    far.position.set(-fx, 0.9, z);
    const near = cylinderMesh(0.05, 0.05, 0.6, 0x5f6b74, 6);
    near.position.set(fx, 0.3, z);
    scene.add(far, near);
  }

  // Wooden spectator/knockout benches along the far (-x) sideline.
  for (const bz of [-3.6, 0.2, 4.0, 7.6]) {
    const bench = createWoodenBench(2.6);
    bench.position.set(-(hw + 1.15), 0, bz);
    bench.rotation.y = Math.PI / 2;
    scene.add(bench);
  }
  const bin = createTrashBin();
  bin.position.set(-(hw + 1.25), 0, -6.2);
  scene.add(bin);

  // Houses & sari-sari store behind the far fence; palms, trees, lamps, and parked vehicles around.
  const count = 4;
  const step = (hd * 2) / count;
  for (let i = 0; i < count; i++) {
    const z = -hd + step * (i + 0.5);
    const [wall, roof] = HOUSE_COLORS[i % HOUSE_COLORS.length];
    const building = i === 1
      ? createSariSariStore(5.6, 4.4, { lit: true })
      : createHouse(5.8, 4.6, wall, roof, { stories: i % 2 === 0 ? 2 : 1, litWindows: true });
    building.rotation.y = Math.PI / 2;
    building.position.set(-(fx + 5.0), 0, z);
    scene.add(building);
    props.push(building);
  }

  for (const [x, z, s] of [[-4.8, -(fz + 2.8), 1.05], [4.8, -(fz + 2.8), 1.0]] as [number, number, number][]) {
    const tree = createTree(s);
    tree.position.set(x, 0, z);
    scene.add(tree);
    props.push(tree);
  }
  for (const [x, z, ry] of [[-8.8, -(fz + 2.2), -0.4], [8.6, -(fz + 2.0), 0.8]] as [number, number, number][]) {
    const palm = createPalmTree(1.0);
    palm.position.set(x, 0, z);
    palm.rotation.y = ry;
    scene.add(palm);
    props.push(palm);
  }

  const trike = createTricycle(0x2ec4b6);
  trike.position.set(fx + 3.2, 0, -5.5);
  trike.rotation.y = -Math.PI / 2;
  const jeep = createJeepney(5.8, 2.35);
  jeep.position.set(fx + 3.8, 0, 4.5);
  jeep.rotation.y = -Math.PI / 2;
  scene.add(trike, jeep);
  props.push(trike, jeep);

  for (const lz of [-hd * 0.65, hd * 0.65]) {
    const lamp = createStreetLamp({ lit: true, height: 5.6 });
    lamp.position.set(-(fx + 1.5), 0, lz);
    lamp.rotation.y = Math.PI / 2;
    scene.add(lamp);
    props.push(lamp);
  }

  for (const bz of [-hd * 0.38, hd * 0.38]) {
    const b = createBanderitas({ x: -(hw + 1.5), z: bz }, { x: hw + 1.5, z: bz }, 5.6, 0.65);
    scene.add(b);
    banderitas.push(b);
  }
  return { props, banderitas };
}
