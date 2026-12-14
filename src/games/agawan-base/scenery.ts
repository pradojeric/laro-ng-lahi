import * as THREE from 'three';
import type { Vec2 } from '../../core/types';
import { getGroundTexture } from '../../core/textures';
import {
  createBanderitas, createPalmTree, createPottedPlant, createUtilityPole, createUtilityWire,
} from '../../entities/ambient';
import {
  boxMesh, createChalkLine, createChalkRing, createGazebo, createHedge, createHouse, createJeepney,
  createSariSariStore, createTirePlanter, createTrashBin, createTree, createTricycle, createWall,
  createWoodenBench, cylinderMesh, flatMaterial, surfaceMaterial,
} from '../../entities/props';
import type { Arena, Team } from './sim';

export interface AgawanSceneryResult {
  props: THREE.Object3D[];
  banderitas: THREE.Group[];
  blueFlag: THREE.Mesh;
  redFlag: THREE.Mesh;
  blueBaseDisc: THREE.Mesh;
  redBaseDisc: THREE.Mesh;
}

/** Carved stone plinth + painted narra/bamboo base post with waving team pennant. */
function createBasePost(pos: Vec2, team: Team): { group: THREE.Group; flag: THREE.Mesh } {
  const g = new THREE.Group();
  g.position.set(pos.x, 0, pos.z);
  const color = team === 'blue' ? 0x2f6fde : 0xd64040;
  const trim = team === 'blue' ? 0x93c5fd : 0xfca5a5;

  const lowerPlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.48, 0.16, 8),
    surfaceMaterial('hollowblock', 0xbab1a3, { roughness: 0.94 }),
  );
  lowerPlinth.position.y = 0.08;
  lowerPlinth.castShadow = true;
  lowerPlinth.receiveShadow = true;

  const upperPlinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.36, 0.18, 8),
    surfaceMaterial('stucco', 0xdcd3c4, { roughness: 0.9 }),
  );
  upperPlinth.position.y = 0.25;
  upperPlinth.castShadow = true;
  upperPlinth.receiveShadow = true;

  const teamBand = cylinderMesh(0.315, 0.315, 0.055, color, 8);
  teamBand.position.y = 0.29;

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.085, 2.55, 8),
    surfaceMaterial('wood', 0x7d5330, { roughness: 0.88 }),
  );
  pole.position.y = 1.48;
  pole.castShadow = true;
  pole.receiveShadow = true;

  // Bamboo-style joint rings up the base post.
  for (const ry of [0.85, 1.45, 2.05]) {
    const ring = cylinderMesh(0.088, 0.088, 0.045, 0x5c3c20, 8);
    ring.position.y = ry;
    g.add(ring);
  }

  const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), flatMaterial(trim, { roughness: 0.4 }));
  finial.position.y = 2.84;
  finial.castShadow = true;

  // Flag cloth anchored at the pole so rotating on Y waves it.
  const flag = boxMesh(1.0, 0.56, 0.06, color);
  flag.position.set(0.52, 2.38, 0);
  const stripe = boxMesh(0.96, 0.1, 0.072, trim);
  stripe.position.set(0, -0.14, 0);
  flag.add(stripe);

  g.add(lowerPlinth, upperPlinth, teamBand, pole, finial, flag);
  return { group: g, flag };
}

/** Team prison pad with four wooden corner bollards and low rope trim. */
function createPrisonMarker(pos: Vec2, radius: number, team: Team): THREE.Group {
  const g = new THREE.Group();
  g.position.set(pos.x, 0, pos.z);
  const tint = team === 'blue' ? 0x3b82f6 : 0xe63946;
  const pad = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 28),
    flatMaterial(tint, { transparent: true, opacity: 0.22 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.012;
  g.add(pad);

  const r = radius * 0.96;
  const corners: THREE.Vector3[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    corners.push(new THREE.Vector3(cx, 0.52, cz));
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.072, 0.72, 6),
      surfaceMaterial('wood', 0x8a6440),
    );
    post.position.set(cx, 0.36, cz);
    post.castShadow = true;
    const cap = cylinderMesh(0.068, 0.068, 0.06, tint, 6);
    cap.position.set(cx, 0.71, cz);
    g.add(post, cap);
  }
  for (let i = 0; i < 4; i++) {
    const p0 = corners[i];
    const p1 = corners[(i + 1) % 4];
    const rope = cylinderMesh(0.016, 0.016, p0.distanceTo(p1), 0xe6dcc8, 5);
    rope.position.copy(p0).add(p1).multiplyScalar(0.5);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    g.add(rope);
  }
  return g;
}

/** Builds the sunlit tropical afternoon barangay park diorama around the Agawan Base arena. */
export function buildAgawanPark(scene: THREE.Scene, arena: Arena): AgawanSceneryResult {
  const props: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];
  const hw = arena.halfWidth;
  const hl = arena.halfLength;
  const propX = (x: number): number => x + Math.sign(x) * (hw - 7.5);
  const propZ = (z: number): number => z * (hl / 11);

  // Central packed-earth park playing field with crisp concrete perimeter edging.
  const fieldW = hw * 2 + 1.1;
  const fieldL = hl * 2 + 1.1;
  const { map: earthMap, bumpMap: earthBump } = getGroundTexture('earth', 8);
  const fieldSlab = new THREE.Mesh(
    new THREE.BoxGeometry(fieldW, 0.02, fieldL),
    new THREE.MeshStandardMaterial({
      color: 0xd4b27c,
      map: earthMap,
      bumpMap: earthBump,
      bumpScale: 0.035,
      roughness: 0.96,
    }),
  );
  fieldSlab.position.y = 0.002;
  fieldSlab.receiveShadow = true;
  scene.add(fieldSlab);

  const curbMat = surfaceMaterial('hollowblock', 0xd8d0c2, { roughness: 0.94 });
  const addCurb = (w: number, d: number, x: number, z: number) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), curbMat);
    curb.position.set(x, 0.05, z);
    curb.receiveShadow = true;
    curb.castShadow = true;
    scene.add(curb);
  };
  addCurb(0.28, fieldL + 0.56, -(fieldW / 2 + 0.14), 0);
  addCurb(0.28, fieldL + 0.56, fieldW / 2 + 0.14, 0);
  addCurb(fieldW, 0.28, 0, -(fieldL / 2 + 0.14));
  addCurb(fieldW, 0.28, 0, fieldL / 2 + 0.14);

  // Court chalk lines: boundary + center line + base & prison circles.
  scene.add(
    createChalkLine({ x: -hw, z: -hl }, { x: -hw, z: hl }),
    createChalkLine({ x: hw, z: -hl }, { x: hw, z: hl }),
    createChalkLine({ x: -hw, z: -hl }, { x: hw, z: -hl }),
    createChalkLine({ x: -hw, z: hl }, { x: hw, z: hl }),
    createChalkLine({ x: -hw, z: 0 }, { x: hw, z: 0 }, 0.14, 0xf2e8cf),
    createChalkRing(arena.blueBase, arena.baseRadius, 0.14),
    createChalkRing(arena.redBase, arena.baseRadius, 0.14),
    createChalkRing(arena.bluePrison, arena.prisonRadius, 0.11),
    createChalkRing(arena.redPrison, arena.prisonRadius, 0.11),
  );

  // Team base ground discs.
  const blueBaseDisc = new THREE.Mesh(
    new THREE.CircleGeometry(arena.baseRadius, 32),
    flatMaterial(0x3b82f6, { transparent: true, opacity: 0.36 }),
  );
  blueBaseDisc.rotation.x = -Math.PI / 2;
  blueBaseDisc.position.set(arena.blueBase.x, 0.012, arena.blueBase.z);

  const redBaseDisc = new THREE.Mesh(
    new THREE.CircleGeometry(arena.baseRadius, 32),
    flatMaterial(0xe63946, { transparent: true, opacity: 0.36 }),
  );
  redBaseDisc.rotation.x = -Math.PI / 2;
  redBaseDisc.position.set(arena.redBase.x, 0.012, arena.redBase.z);
  scene.add(blueBaseDisc, redBaseDisc);

  // Team base posts & prison zones.
  const bluePost = createBasePost({ x: arena.blueBase.x, z: arena.blueBase.z - 0.9 }, 'blue');
  const redPost = createBasePost({ x: arena.redBase.x, z: arena.redBase.z + 0.9 }, 'red');
  scene.add(
    bluePost.group,
    redPost.group,
    createPrisonMarker(arena.bluePrison, arena.prisonRadius, 'blue'),
    createPrisonMarker(arena.redPrison, arena.prisonRadius, 'red'),
  );

  // Park hollow-block perimeter walls & trimmed hedges (taller on far -x/-z, open on near +x/+z).
  const farWallX = propX(-10.1);
  const farWallZ = -(hl + 3.4);
  for (const [z, len] of [[-7.2, 5.2], [7.2, 5.2]] as [number, number][]) {
    const w = createWall(0.32, len);
    w.position.set(farWallX, 0, propZ(z));
    scene.add(w);
    props.push(w);
  }
  const backWallLeft = createWall(5.6, 0.32);
  backWallLeft.position.set(-hw * 0.55, 0, farWallZ);
  const backWallRight = createWall(5.6, 0.32);
  backWallRight.position.set(hw * 0.55, 0, farWallZ);
  scene.add(backWallLeft, backWallRight);
  props.push(backWallLeft, backWallRight);

  const hedgeSpecs: [number, number, number, number][] = [
    [farWallX, propZ(0), 0.9, 4.4],
    [0, farWallZ, 3.8, 0.9],
    [propX(9.9), propZ(-6.5), 0.85, 3.4],
    [propX(9.9), propZ(6.5), 0.85, 3.4],
  ];
  for (const [x, z, w, d] of hedgeSpecs) {
    const hedge = createHedge(w, d);
    hedge.position.set(x, 0, z);
    scene.add(hedge);
  }

  // Spectator wooden benches, trash bins, tire planters, and potted plants along the sidelines.
  const benchPositions: [number, number, number][] = [
    [-(hw + 1.45), -3.2, Math.PI / 2],
    [-(hw + 1.45), 3.2, Math.PI / 2],
    [hw + 1.45, -2.8, -Math.PI / 2],
    [hw + 1.45, 2.8, -Math.PI / 2],
  ];
  for (const [bx, bz, ry] of benchPositions) {
    const bench = createWoodenBench(2.1);
    bench.position.set(bx, 0, bz);
    bench.rotation.y = ry;
    scene.add(bench);
  }

  for (const [tx, tz] of [[-(hw + 1.55), -5.0], [hw + 1.55, 4.6]] as [number, number][]) {
    const bin = createTrashBin();
    bin.position.set(tx, 0, tz);
    scene.add(bin);
  }

  const planterSpecs: [number, number, number][] = [
    [-(hw + 1.6), -(hl + 0.6), 0xe85d75],
    [hw + 1.6, -(hl + 0.6), 0xffbe0b],
    [-(hw + 1.6), hl + 0.6, 0x2ec4b6],
    [hw + 1.6, hl + 0.6, 0xff7b54],
  ];
  for (const [px, pz, col] of planterSpecs) {
    const planter = createTirePlanter(col);
    planter.position.set(px, 0, pz);
    scene.add(planter);
  }

  // Tropical mango trees & coconut palms framing the park.
  const treeSpots: [number, number, number][] = [
    [-11.2, -9.2, 1.08],
    [11.0, -8.2, 1.0],
    [-11.0, 3.6, 1.02],
    [11.4, 5.8, 1.08],
    [-10.6, 11.4, 0.96],
  ];
  for (const [x, z, s] of treeSpots) {
    const tree = createTree(s);
    tree.position.set(propX(x), 0, propZ(z));
    scene.add(tree);
    props.push(tree);
  }

  const palmSpots: [number, number, number, number][] = [
    [10.8, -12.0, 1.0, 0.4],
    [-8.6, -12.6, 1.05, -0.6],
    [8.8, 12.2, 0.95, 2.2],
  ];
  for (const [x, z, s, ry] of palmSpots) {
    const palm = createPalmTree(s);
    palm.position.set(propX(x), 0, propZ(z));
    palm.rotation.y = ry;
    scene.add(palm);
    props.push(palm);
  }

  // Barangay park gazebo in the far -x/-z corner.
  const gazebo = createGazebo(2.6);
  gazebo.position.set(propX(-13.2), 0, -(hl + 5.2));
  scene.add(gazebo);
  props.push(gazebo);

  // Neighborhood sari-sari store, houses, jeepney, and tricycle beyond the park fence.
  const store = createSariSariStore(5.6, 4.4, { lit: false });
  store.position.set(propX(-14.6), 0, propZ(-2.2));
  store.rotation.y = Math.PI / 2;
  const house1 = createHouse(6.2, 4.8, 0xf2c6a0, 0x8f3b2b, { stories: 2 });
  house1.position.set(propX(14.8), 0, propZ(-1.2));
  house1.rotation.y = -Math.PI / 2;
  const house2 = createHouse(5.8, 4.6, 0xe9d8b4, 0x3f6f8f, { stories: 1 });
  house2.position.set(propX(-14.6), 0, propZ(8.0));
  house2.rotation.y = Math.PI / 2;
  const house3 = createHouse(6.0, 4.8, 0xd8e8d0, 0x9c4a32, { stories: 1 });
  house3.position.set(0, 0, -(hl + 7.8));
  const jeep = createJeepney(5.8, 2.35);
  jeep.position.set(propX(13.4), 0, propZ(10.6));
  jeep.rotation.y = -Math.PI / 2;
  const trike = createTricycle(0x2a7de1);
  trike.position.set(propX(-12.2), 0, propZ(2.6));
  trike.rotation.y = 0.25;
  scene.add(store, house1, house2, house3, jeep, trike);
  props.push(store, house1, house2, house3, jeep, trike);

  // Potted plants near the sari-sari store entrance.
  const plant1 = createPottedPlant('bougainvillea');
  plant1.position.set(propX(-11.8), 0, propZ(-4.8));
  const plant2 = createPottedPlant('gumamela');
  plant2.position.set(propX(-11.8), 0, propZ(0.4));
  scene.add(plant1, plant2);

  // Utility poles & overhead wires along the outer -x road.
  const poleA = createUtilityPole(7.6);
  poleA.position.set(propX(-10.8), 0, propZ(-10.5));
  poleA.rotation.y = Math.PI / 2;
  const poleB = createUtilityPole(7.6);
  poleB.position.set(propX(-10.8), 0, propZ(10.5));
  poleB.rotation.y = Math.PI / 2;
  scene.add(poleA, poleB);
  props.push(poleA, poleB);

  for (const dz of [-0.55, 0.55]) {
    scene.add(
      createUtilityWire(
        { x: propX(-10.8) + dz * 0.4, y: 7.2, z: propZ(-10.5) },
        { x: propX(-10.8) + dz * 0.4, y: 7.2, z: propZ(10.5) },
        0.55,
      ),
    );
  }

  // Overhead fiesta banderitas strung across the park ends.
  const spanX = hw + 2.4;
  for (const bz of [-(hl + 1.4), hl + 1.4]) {
    const b = createBanderitas({ x: -spanX, z: bz }, { x: spanX, z: bz }, 5.6, 0.7);
    scene.add(b);
    banderitas.push(b);
  }
  const sideB = createBanderitas({ x: -spanX, z: -hl * 0.5 }, { x: -spanX, z: hl * 0.5 }, 5.5, 0.65);
  scene.add(sideB);
  banderitas.push(sideB);

  return {
    props,
    banderitas,
    blueFlag: bluePost.flag,
    redFlag: redPost.flag,
    blueBaseDisc,
    redBaseDisc,
  };
}
