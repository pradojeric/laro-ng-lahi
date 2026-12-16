import * as THREE from 'three';
import type { Vec2 } from '../core/types';
import { getGroundTexture } from '../core/textures';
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
  createChalkLine,
  createCrates,
  createDrum,
  createGazebo,
  createHouse,
  createJeepney,
  createLaundryLine,
  createSariSariStore,
  createTirePlanter,
  createTrashBin,
  createTree,
  createTricycle,
  createWoodenBench,
  flatMaterial,
} from '../entities/props';
import {
  createBarangayHall,
  createChapel,
  createCoveredCourt,
  createFlagpole,
  createMarketStall,
  createSignpost,
} from './hub-landmarks';
import {
  BARANGAY_HALL_BOX,
  CHAPEL_BOX,
  COURT_CENTER,
  COURT_SIZE,
  FLAGPOLE_POS,
  GAZEBO_CENTER,
  HUB_BOUNDS,
  HUB_COLLIDERS,
  HUB_HOUSES,
  HUB_PALMS,
  HUB_SIGNPOSTS,
  HUB_TREES,
  HUB_VEHICLES,
  MARKET_STALLS,
} from './hub-layout';

export { HUB_BOUNDS, HUB_COLLIDERS };

export interface HubSceneryResult {
  /** Tall props registered with OcclusionCutout so the player stays visible behind them. */
  props: THREE.Object3D[];
  banderitas: THREE.Group[];
  motes: AmbientMotesHandle;
}

function groundMat(kind: 'asphalt' | 'plaza' | 'court' | 'concrete', repeat: number, tintColor: number): THREE.MeshStandardMaterial {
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

function addPath(scene: THREE.Scene, a: Vec2, b: Vec2, width = 1.8, color = 0xe3d2b4): void {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const path = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.022, len),
    flatMaterial(color, { roughness: 0.94 }),
  );
  path.position.set((a.x + b.x) / 2, 0.014, (a.z + b.z) / 2);
  path.rotation.y = Math.atan2(dx, dz);
  path.receiveShadow = true;
  scene.add(path);
}

function addGroundAndPaths(scene: THREE.Scene, padPositions: Vec2[]): void {
  // Main Kalye east-west asphalt street along z = 14 with curbs, dashes, and crosswalk.
  const streetLen = HUB_BOUNDS * 2.6;
  const street = new THREE.Mesh(new THREE.PlaneGeometry(streetLen, 5.2), groundMat('asphalt', 16, 0x56575c));
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, 0.012, 14);
  street.receiveShadow = true;
  scene.add(street);

  for (const cz of [11.3, 16.7]) {
    const curb = boxMesh(streetLen, 0.14, 0.3, 0xd4cbbd);
    curb.position.set(0, 0.07, cz);
    scene.add(curb);
  }
  for (let dx = -38; dx <= 38; dx += 3.6) {
    if (Math.abs(dx + 4) < 3.5 || Math.abs(dx) < 2.2) continue;
    const dash = boxMesh(1.6, 0.014, 0.14, 0xf2d06b);
    dash.position.set(dx, 0.018, 14);
    scene.add(dash);
  }
  // Pedestrian crosswalk connecting Central Plaza to South Barangay.
  for (let cz = 12.1; cz <= 15.9; cz += 0.75) {
    const stripe = boxMesh(2.2, 0.016, 0.34, 0xf5f0e2);
    stripe.position.set(0, 0.018, cz);
    scene.add(stripe);
  }
  // Subtle chalk Patintero grid around the Patintero pad at (-4, 14).
  for (const gx of [-6.4, -4, -1.6]) {
    scene.add(createChalkLine({ x: gx, z: 12.1 }, { x: gx, z: 15.9 }, 0.09, 0xf7f4ea));
  }
  scene.add(createChalkLine({ x: -6.4, z: 14 }, { x: -1.6, z: 14 }, 0.09, 0xf7f4ea));

  // Main circular Fiesta Plaza with stone texture and curb ring.
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(10.5, 48), groundMat('plaza', 7, 0xd8b98a));
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(GAZEBO_CENTER.x, 0.011, GAZEBO_CENTER.z);
  plaza.receiveShadow = true;
  scene.add(plaza);

  const plazaRim = new THREE.Mesh(
    new THREE.TorusGeometry(10.5, 0.14, 8, 48),
    flatMaterial(0xcabca6, { roughness: 0.9 }),
  );
  plazaRim.rotation.x = Math.PI / 2;
  plazaRim.position.set(GAZEBO_CENTER.x, 0.05, GAZEBO_CENTER.z);
  plazaRim.receiveShadow = true;
  scene.add(plazaRim);

  // Barangay Hall forecourt slab.
  const hallApron = new THREE.Mesh(new THREE.PlaneGeometry(14, 8.5), groundMat('concrete', 4, 0xcfc4b0));
  hallApron.rotation.x = -Math.PI / 2;
  hallApron.position.set(-14, 0.012, -20.5);
  hallApron.receiveShadow = true;
  scene.add(hallApron);

  // Covered Basketball Court painted concrete slab.
  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT_SIZE.w, COURT_SIZE.d),
    groundMat('court', 5, 0x9aa99e),
  );
  court.rotation.x = -Math.PI / 2;
  court.position.set(COURT_CENTER.x, 0.014, COURT_CENTER.z);
  court.receiveShadow = true;
  scene.add(court);

  // Chapel stone patio.
  const chapelPatio = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 7.6), groundMat('plaza', 3, 0xddd1bc));
  chapelPatio.rotation.x = -Math.PI / 2;
  chapelPatio.position.set(19, 0.012, -5.5);
  chapelPatio.receiveShadow = true;
  scene.add(chapelPatio);

  // Fiesta Talipapa paved courtyard south of Main Kalye.
  const marketGround = new THREE.Mesh(new THREE.PlaneGeometry(21, 14.5), groundMat('plaza', 6, 0xd8c3a5));
  marketGround.rotation.x = -Math.PI / 2;
  marketGround.position.set(-16, 0.012, 24.5);
  marketGround.receiveShadow = true;
  scene.add(marketGround);

  // Connecting stone walkways & eskinita alleys between all zones.
  addPath(scene, GAZEBO_CENTER, { x: 0, z: 11.2 }, 2.4);
  addPath(scene, GAZEBO_CENTER, { x: 0, z: -13 }, 2.2);
  addPath(scene, { x: 0, z: -13 }, { x: 14, z: -13 }, 2.0);
  addPath(scene, { x: 0, z: -13 }, { x: -20, z: -13 }, 2.2);
  addPath(scene, { x: -14, z: -13 }, { x: -14, z: -17 }, 2.4);
  addPath(scene, { x: -10, z: 2 }, { x: -25, z: 2 }, 2.0, 0xd9cbb5);
  addPath(scene, { x: -22.5, z: -13 }, { x: -22.5, z: 11.2 }, 2.0, 0xd9cbb5);
  addPath(scene, { x: 10, z: -5.5 }, { x: 17.5, z: -5.5 }, 1.9);
  addPath(scene, { x: 10, z: 3 }, { x: 22, z: 6 }, 1.6, 0xcab897);
  addPath(scene, { x: 22, z: 6 }, { x: 22, z: 11.2 }, 1.6, 0xcab897);

  // Stone apron ring under each game pad.
  for (const pos of padPositions) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.32, 1.66, 32),
      flatMaterial(0xcabaa0, { roughness: 0.92, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.022, pos.z);
    ring.receiveShadow = true;
    scene.add(ring);
  }
}

/** Builds the enlarged Barangay neighborhood diorama across all 5 themed zones. */
export function buildHubScenery(scene: THREE.Scene, padPositions: Vec2[]): HubSceneryResult {
  const props: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];

  addGroundAndPaths(scene, padPositions);

  // Central fiesta gazebo landmark.
  const gazebo = createGazebo(2.4);
  gazebo.position.set(GAZEBO_CENTER.x, 0, GAZEBO_CENTER.z);
  scene.add(gazebo);
  props.push(gazebo);

  // North Civic: Barangay Hall + Philippine Flagpole.
  const hallW = BARANGAY_HALL_BOX.maxX - BARANGAY_HALL_BOX.minX;
  const hallD = BARANGAY_HALL_BOX.maxZ - BARANGAY_HALL_BOX.minZ;
  const hall = createBarangayHall(hallW, hallD);
  hall.position.set(
    (BARANGAY_HALL_BOX.minX + BARANGAY_HALL_BOX.maxX) / 2,
    0,
    (BARANGAY_HALL_BOX.minZ + BARANGAY_HALL_BOX.maxZ) / 2,
  );
  scene.add(hall);
  props.push(hall);

  const flagpole = createFlagpole();
  flagpole.position.set(FLAGPOLE_POS.x, 0, FLAGPOLE_POS.z);
  scene.add(flagpole);
  props.push(flagpole);

  // North-East: Covered Basketball Court.
  const { courtBase, canopy } = createCoveredCourt(COURT_SIZE.w, COURT_SIZE.d);
  courtBase.position.set(COURT_CENTER.x, 0, COURT_CENTER.z);
  canopy.position.set(COURT_CENTER.x, 0, COURT_CENTER.z);
  scene.add(courtBase, canopy);
  props.push(canopy);

  // East: Neighborhood Chapel (Bisita) facing west toward the plaza.
  const chapelW = CHAPEL_BOX.maxZ - CHAPEL_BOX.minZ;
  const chapelD = CHAPEL_BOX.maxX - CHAPEL_BOX.minX;
  const chapel = createChapel(chapelW, chapelD);
  chapel.position.set(
    (CHAPEL_BOX.minX + CHAPEL_BOX.maxX) / 2,
    0,
    (CHAPEL_BOX.minZ + CHAPEL_BOX.maxZ) / 2,
  );
  chapel.rotation.y = -Math.PI / 2;
  scene.add(chapel);
  props.push(chapel);

  // South-West: Fiesta Talipapa / Food Stalls.
  for (const s of MARKET_STALLS) {
    const stall = createMarketStall(s.box.maxX - s.box.minX, s.box.maxZ - s.box.minZ, s.canopyColor, s.kind);
    stall.position.set((s.box.minX + s.box.maxX) / 2, 0, (s.box.minZ + s.box.maxZ) / 2);
    stall.rotation.y = s.rotY;
    scene.add(stall);
    props.push(stall);
  }

  // Neighborhood houses & sari-sari stores.
  for (const h of HUB_HOUSES) {
    const bw = h.box.maxX - h.box.minX;
    const bd = h.box.maxZ - h.box.minZ;
    const rotated = h.rotY === Math.PI / 2 || h.rotY === -Math.PI / 2;
    const w = rotated ? bd : bw;
    const d = rotated ? bw : bd;
    const obj =
      h.kind === 'sari-sari'
        ? createSariSariStore(w, d, { lit: true, awningColor: h.awningColor })
        : createHouse(w, d, h.wall ?? 0xefe0c0, h.roof ?? 0xb5523b, {
            stories: h.stories ?? 1,
            litWindows: true,
            awningColor: h.awningColor,
          });
    obj.position.set((h.box.minX + h.box.maxX) / 2, 0, (h.box.minZ + h.box.maxZ) / 2);
    if (h.rotY) obj.rotation.y = h.rotY;
    scene.add(obj);
    props.push(obj);
  }

  // Distant south-edge backdrop houses beyond walkable bounds for horizon depth.
  for (const [hx, wall, roof] of [
    [-26, 0xead8b5, 0x8f3b2b],
    [-8, 0xc7dcd0, 0x3b6d8c],
    [12, 0xf2c6a0, 0xa84c35],
    [28, 0xbcd8e6, 0x3f6f8f],
  ] as [number, number, number][]) {
    const bgHouse = createHouse(7.2, 5.2, wall, roof, { litWindows: true });
    bgHouse.position.set(hx, 0, 41);
    bgHouse.rotation.y = Math.PI;
    scene.add(bgHouse);
  }

  // Parked jeepneys and tricycles along Main Kalye.
  for (const v of HUB_VEHICLES) {
    const obj =
      v.kind === 'jeepney'
        ? createJeepney(v.box.maxX - v.box.minX, v.box.maxZ - v.box.minZ, {
            body: 0xe4e8ec,
            roof: 0x2a5db0,
            primary: 0xe63946,
            accent: 0xffc300,
          })
        : createTricycle(v.color ?? 0x2a7de1);
    obj.position.set((v.box.minX + v.box.maxX) / 2, 0, (v.box.minZ + v.box.maxZ) / 2);
    obj.rotation.y = v.rotY;
    scene.add(obj);
    props.push(obj);
  }

  // Wooden directional signposts.
  for (const sp of HUB_SIGNPOSTS) {
    const post = createSignpost(sp.blades);
    post.position.set(sp.pos.x, 0, sp.pos.z);
    scene.add(post);
    props.push(post);
  }

  // Mango/narra trees and tropical palm trees.
  for (const t of HUB_TREES) {
    const tree = createTree(1.08);
    tree.position.set(t.x, 0, t.z);
    scene.add(tree);
    props.push(tree);
  }
  for (const p of HUB_PALMS) {
    const palm = createPalmTree(1.05);
    palm.position.set(p.x, 0, p.z);
    scene.add(palm);
    props.push(palm);
  }

  // Overhead laundry lines in the Western Residential Eskinita.
  const laundrySpans: [Vec2, Vec2][] = [
    [{ x: -27.2, z: -7 }, { x: -19, z: -7 }],
    [{ x: -28, z: 5.5 }, { x: -19, z: 7 }],
    [{ x: -27.2, z: -19.5 }, { x: -19.5, z: -24.5 }],
  ];
  for (const [a, b] of laundrySpans) {
    scene.add(createLaundryLine(a, b, 3.35));
  }

  // Wooden benches across Plaza, Barangay Hall, Covered Court, Chapel, and Mango Grove.
  for (const [bx, bz, ry] of [
    [-6.2, 6.2, 0.35],
    [6.2, 6.2, -0.35],
    [-8.8, -4.5, Math.PI / 2 - 0.15],
    [8.8, -4.5, -Math.PI / 2 + 0.15],
    [-18.2, -22.2, 0],
    [-9.8, -22.2, 0],
    [10, -31.2, 0],
    [18, -31.2, 0],
    [19.2, -8.2, 0],
    [19.2, -2.8, Math.PI],
    [25.5, 4.5, -0.4],
  ] as [number, number, number][]) {
    const bench = createWoodenBench(2.1);
    bench.position.set(bx, 0, bz);
    bench.rotation.y = ry;
    scene.add(bench);
  }

  // Colorful tire planters, potted plants, crates, drums, and trash bins.
  for (const [tx, tz, col] of [
    [-3.2, 7.6, 0xe85d75],
    [3.2, 7.6, 0xffbe0b],
    [-10, 0.5, 0x2a9d8f],
    [10, 0.5, 0xe85d75],
    [-16.8, -19.5, 0xffbe0b],
    [-11.2, -19.5, 0x2a9d8f],
  ] as [number, number, number][]) {
    const planter = createTirePlanter(col);
    planter.position.set(tx, 0, tz);
    scene.add(planter);
  }

  const plantVariants: ('bougainvillea' | 'gumamela' | 'fern')[] = ['bougainvillea', 'gumamela', 'fern'];
  for (const [i, [px, pz]] of [
    [-2.8, -3.2],
    [2.8, -3.2],
    [-19.2, 10.6],
    [6.2, 19.6],
    [21.2, -8.5],
    [21.2, -2.5],
    [-26.5, -3.5],
    [-26.5, 7.5],
  ].entries()) {
    const pot = createPottedPlant(plantVariants[i % plantVariants.length]);
    pot.position.set(px, 0, pz);
    scene.add(pot);
  }

  for (const [cx, cz] of [[-25.5, 25.2], [-6.8, 25.2], [-27.2, 0.2]] as [number, number][]) {
    const crate = createCrates(1.1, 1.1);
    crate.position.set(cx, 0, cz);
    scene.add(crate);
  }
  for (const [dx, dz] of [[-26.8, -10.4], [-13.2, 10.4]] as [number, number][]) {
    const drum = createDrum(0.75, 0.75);
    drum.position.set(dx, 0, dz);
    scene.add(drum);
  }
  for (const [bx, bz] of [[5.8, 19.5], [-12.6, 10.5], [24.2, -16], [17.8, -2.2]] as [number, number][]) {
    const bin = createTrashBin();
    bin.position.set(bx, 0, bz);
    scene.add(bin);
  }

  // Utility poles + overhead wires along the north curb of Main Kalye.
  const poleXs = [-32, -16, 0, 16, 32];
  for (const px of poleXs) {
    const pole = createUtilityPole(7.8);
    pole.position.set(px, 0, 10.9);
    scene.add(pole);
    props.push(pole);
  }
  for (let i = 0; i < poleXs.length - 1; i++) {
    for (const wy of [6.9, 7.35]) {
      scene.add(createUtilityWire({ x: poleXs[i], y: wy, z: 10.9 }, { x: poleXs[i + 1], y: wy, z: 10.9 }, 0.55));
    }
  }

  // Warm golden-hour street lamps across all zones.
  for (const [lx, lz, ry] of [
    [-9.2, 6.8, 0.4],
    [9.2, 6.8, -0.4],
    [-8.6, -8.6, Math.PI - 0.5],
    [8.6, -8.6, Math.PI + 0.5],
    [-19, -18, 0.3],
    [-8, -18, -0.3],
    [5.5, -15, 0.2],
    [22.5, -15, -0.2],
    [-25, 9.8, 0],
    [25, 9.8, 0],
    [-24, 18.2, Math.PI],
    [-8, 18.2, Math.PI],
    [16, 18.2, Math.PI],
    [18, 1.5, -Math.PI / 2],
  ] as [number, number, number][]) {
    const lamp = createStreetLamp({ lit: true, height: 5.6 });
    lamp.position.set(lx, 0, lz);
    lamp.rotation.y = ry;
    scene.add(lamp);
    props.push(lamp);
  }

  // Colorful crisscrossing fiesta banderitas over the Plaza and Talipapa.
  const spans: [Vec2, Vec2, number][] = [
    [{ x: -12, z: 8 }, { x: 0, z: -1 }, 5.7],
    [{ x: 12, z: 8 }, { x: 0, z: -1 }, 5.7],
    [{ x: -11, z: -10 }, { x: 0, z: -1 }, 5.8],
    [{ x: 11, z: -10 }, { x: 0, z: -1 }, 5.8],
    [{ x: -12, z: 8 }, { x: -11, z: -10 }, 6.0],
    [{ x: 12, z: 8 }, { x: 11, z: -10 }, 6.0],
    // Talipapa fiesta canopies
    [{ x: -25, z: 20 }, { x: -7, z: 20 }, 4.8],
    [{ x: -24, z: 26.5 }, { x: -8, z: 26.5 }, 4.8],
    // Barangay Hall forecourt banner
    [{ x: -20, z: -22 }, { x: -8, z: -22 }, 5.4],
  ];
  for (const [a, b, h] of spans) {
    const strand = createBanderitas(a, b, h, 0.8);
    scene.add(strand);
    banderitas.push(strand);
  }

  // Warm golden afternoon dust motes drifting across the enlarged barangay.
  const motes = createAmbientMotes(HUB_BOUNDS, 'dust', 95);
  scene.add(motes.group);

  return { props, banderitas, motes };
}
