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
  type Vec3,
} from '../../entities/ambient';
import {
  boxMesh,
  createHouse,
  createLaundryLine,
  createTirePlanter,
  createTrashBin,
  createTricycle,
  createWoodenBench,
} from '../../entities/props';
import { BASE, MAP_HALF } from './map';

export interface TaguanSceneryHandle {
  update(dt: number): void;
}

function addGroundPatch(
  parent: THREE.Object3D,
  w: number,
  d: number,
  x: number,
  z: number,
  y: number,
  texture: 'asphalt' | 'concrete' | 'earth' | 'grass',
  color: number,
  repeat: number,
  roughness = 0.94,
): void {
  const { map, bumpMap } = getGroundTexture(texture, repeat);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({
      color,
      map,
      bumpMap,
      bumpScale: 0.03,
      roughness,
      metalness: 0,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function addGroundDisc(
  parent: THREE.Object3D,
  radius: number,
  x: number,
  z: number,
  y: number,
  texture: 'earth' | 'grass',
  color: number,
  repeat: number,
): void {
  const { map, bumpMap } = getGroundTexture(texture, repeat);
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 24),
    new THREE.MeshStandardMaterial({
      color,
      map,
      bumpMap,
      bumpScale: 0.03,
      roughness: 0.96,
      metalness: 0,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function buildGround(parent: THREE.Group): void {
  // Playable neighborhood yard slab so the play boundary reads clearly in twilight.
  addGroundPatch(parent, MAP_HALF * 2, MAP_HALF * 2, 0, 0, 0.004, 'concrete', 0xa69d91, 10, 0.9);

  // North barangay kalsada (asphalt lane) where the jeepney is parked in front of the sari-sari store.
  addGroundPatch(parent, MAP_HALF * 2 + 12, 4.4, 0, -8.4, 0.008, 'asphalt', 0x5c6070, 8, 0.88);
  const dashMat = new THREE.MeshStandardMaterial({ color: 0xd8cba8, roughness: 0.92 });
  for (let x = -15; x <= 15; x += 3.2) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.14), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.011, -8.4);
    dash.receiveShadow = true;
    parent.add(dash);
  }

  // Earth yard around Base and grass patches under trees, hedge, and houses.
  addGroundDisc(parent, 3.6, BASE.x, BASE.z, 0.009, 'earth', 0xb69572, 3);
  addGroundDisc(parent, 2.5, -4.6, -4.2, 0.01, 'grass', 0x6f9458, 3);
  addGroundDisc(parent, 2.4, 10.0, -1.0, 0.01, 'grass', 0x6b8f55, 3);
  addGroundPatch(parent, 3.4, 9.4, -11.8, 8.0, 0.009, 'grass', 0x668a50, 4, 0.95);
  addGroundPatch(parent, 6.8, 6.4, 9.5, 7.6, 0.007, 'earth', 0xa98d6c, 4, 0.95);
  addGroundPatch(parent, 6.8, 5.4, -5.5, 10.8, 0.007, 'earth', 0xa98d6c, 4, 0.95);

  // Low perimeter concrete curbstones framing the playable block without blocking sightlines.
  const curbEdge = MAP_HALF + 0.25;
  const curbLen = MAP_HALF * 2 + 0.7;
  for (const [w, d, x, z] of [
    [curbLen, 0.35, 0, -curbEdge],
    [curbLen, 0.35, 0, curbEdge],
    [0.35, curbLen, -curbEdge, 0],
    [0.35, curbLen, curbEdge, 0],
  ] as [number, number, number, number][]) {
    const curb = boxMesh(w, 0.14, d, 0x908b82);
    curb.position.set(x, 0.07, z);
    parent.add(curb);
  }
}

function buildPerimeterStreetscape(parent: THREE.Group): THREE.Group[] {
  // Warm dusk street lamps casting golden pools at street corners and walkways.
  const lamps: [number, number, number][] = [
    [-14.7, -6.0, Math.PI / 2],
    [14.7, -6.0, -Math.PI / 2],
    [2.2, -14.7, 0],
    [-14.7, 3.6, Math.PI / 2],
  ];
  for (const [x, z, rotY] of lamps) {
    const lamp = createStreetLamp({ lit: true, height: 5.6 });
    lamp.position.set(x, 0, z);
    lamp.rotation.y = rotY;
    parent.add(lamp);
  }

  // Warm ambient glow spilling out from the sari-sari store window onto the lane.
  const storeGlow = new THREE.PointLight(0xffcb74, 3.4, 9.5, 1.5);
  storeGlow.position.set(-9.5, 2.1, -7.2);
  parent.add(storeGlow);

  // Meralco-style utility poles along the back (-z and -x) edges with sagged wires.
  const poleCoords: [number, number, number][] = [
    [-14.8, -15.2, 0],
    [-1.2, -15.2, 0],
    [13.8, -15.2, 0],
    [-15.2, 1.2, Math.PI / 2],
    [-15.2, 13.8, Math.PI / 2],
  ];
  for (const [x, z, rotY] of poleCoords) {
    const pole = createUtilityPole(7.6);
    pole.position.set(x, 0, z);
    pole.rotation.y = rotY;
    parent.add(pole);
  }

  const wireSpans: [Vec3, Vec3][] = [
    [{ x: -14.8, y: 7.2, z: -15.1 }, { x: -1.2, y: 7.2, z: -15.1 }],
    [{ x: -14.8, y: 6.8, z: -15.1 }, { x: -1.2, y: 6.8, z: -15.1 }],
    [{ x: -1.2, y: 7.2, z: -15.1 }, { x: 13.8, y: 7.2, z: -15.1 }],
    [{ x: -1.2, y: 6.8, z: -15.1 }, { x: 13.8, y: 6.8, z: -15.1 }],
    [{ x: -15.1, y: 7.2, z: -15.2 }, { x: -15.1, y: 7.2, z: 1.2 }],
    [{ x: -15.1, y: 6.8, z: -15.2 }, { x: -15.1, y: 6.8, z: 1.2 }],
    [{ x: -15.1, y: 7.2, z: 1.2 }, { x: -15.1, y: 7.2, z: 13.8 }],
  ];
  for (const [a, b] of wireSpans) {
    parent.add(createUtilityWire(a, b, 0.45));
  }

  // Festive overhead banderitas swaying along the back street and west alley.
  const banderitas: THREE.Group[] = [
    createBanderitas({ x: -14.4, z: -14.9 }, { x: -1.2, z: -14.9 }, 5.6, 0.65),
    createBanderitas({ x: -1.2, z: -14.9 }, { x: 13.6, z: -14.9 }, 5.6, 0.65),
    createBanderitas({ x: -14.9, z: -14.2 }, { x: -14.9, z: 1.2 }, 5.5, 0.65),
  ];
  parent.add(...banderitas);
  return banderitas;
}

function buildBackdropNeighborhood(parent: THREE.Group): void {
  // Backdrop barangay houses on the -z and -x sides with warm glowing capiz windows.
  const backdropHouses: {
    x: number;
    z: number;
    w: number;
    d: number;
    wall: number;
    roof: number;
    stories: 1 | 2;
    rotY: number;
    awning: number;
  }[] = [
    { x: -6.2, z: -19.2, w: 6.6, d: 5.0, wall: 0xe8cfa8, roof: 0xa44734, stories: 2, rotY: 0, awning: 0x356c78 },
    { x: 7.4, z: -19.2, w: 6.4, d: 4.8, wall: 0xd8c9dc, roof: 0x3e5c76, stories: 1, rotY: 0, awning: 0xd96b43 },
    { x: -19.2, z: -2.6, w: 6.0, d: 4.8, wall: 0xd4dec7, roof: 0x9c4836, stories: 1, rotY: Math.PI / 2, awning: 0x2e7d5b },
    { x: -19.3, z: 9.2, w: 6.2, d: 5.0, wall: 0xf0d7b4, roof: 0x45627c, stories: 2, rotY: Math.PI / 2, awning: 0xc94f4f },
  ];
  for (const h of backdropHouses) {
    const house = createHouse(h.w, h.d, h.wall, h.roof, {
      litWindows: true,
      stories: h.stories,
      awningColor: h.awning,
    });
    house.position.set(h.x, 0, h.z);
    house.rotation.y = h.rotY;
    parent.add(house);
  }

  // Parked neighborhood tricycles on the street shoulders.
  const trikeEast = createTricycle(0x2a7de1);
  trikeEast.position.set(16.6, 0, -9.0);
  trikeEast.rotation.y = Math.PI - 0.14;
  parent.add(trikeEast);

  const trikeWest = createTricycle(0xd94848);
  trikeWest.position.set(-16.8, 0, -10.8);
  trikeWest.rotation.y = 0.12;
  parent.add(trikeWest);

  // Tropical coconut palms framing the corners (kept outside playable edges).
  const palms: [number, number, number, number][] = [
    [-16.4, -16.2, 1.0, 0.4],
    [16.2, -16.0, 0.95, 2.1],
    [-16.8, 15.8, 1.0, -0.7],
    [16.8, -1.8, 0.92, 3.6],
  ];
  for (const [x, z, s, rotY] of palms) {
    const palm = createPalmTree(s);
    palm.position.set(x, 0, z);
    palm.rotation.y = rotY;
    parent.add(palm);
  }

  // Potted plants, tire planters, bench, trash bin & backdrop laundry line.
  const plants: [number, number, 'bougainvillea' | 'gumamela' | 'fern'][] = [
    [-14.9, -12.4, 'bougainvillea'],
    [-2.8, -14.9, 'gumamela'],
    [11.2, -14.9, 'bougainvillea'],
    [-14.9, 6.2, 'fern'],
    [14.9, 6.8, 'gumamela'],
    [-3.4, 14.9, 'fern'],
    [5.8, 14.9, 'bougainvillea'],
  ];
  for (const [x, z, variant] of plants) {
    const plant = createPottedPlant(variant);
    plant.position.set(x, 0, z);
    parent.add(plant);
  }

  for (const [x, z, col] of [
    [-15.2, -3.4, 0xe85d75],
    [5.6, -15.0, 0x3b82c4],
    [15.0, 12.6, 0xf2a63b],
  ] as [number, number, number][]) {
    const planter = createTirePlanter(col);
    planter.position.set(x, 0, z);
    parent.add(planter);
  }

  const bench = createWoodenBench(2.0);
  bench.position.set(-14.9, 0, -0.2);
  bench.rotation.y = Math.PI / 2;
  parent.add(bench);

  const bin = createTrashBin();
  bin.position.set(-14.8, 0, -4.6);
  parent.add(bin);

  parent.add(createLaundryLine({ x: -16.8, z: 2.2 }, { x: -16.8, z: 6.0 }, 2.9));
}

/** Builds the twilight barangay ("takipsilim") ground, perimeter props, lights, and fireflies. */
export function addTaguanScenery(scene: THREE.Scene): TaguanSceneryHandle {
  const root = new THREE.Group();
  buildGround(root);
  const banderitas = buildPerimeterStreetscape(root);
  buildBackdropNeighborhood(root);

  const fireflies = createAmbientMotes(MAP_HALF + 2, 'fireflies', 48);
  root.add(fireflies.group);
  scene.add(root);

  let elapsed = 0;
  return {
    update(dt: number): void {
      elapsed += dt;
      fireflies.update(dt);
      for (const line of banderitas) updateBanderitas(line, elapsed);
    },
  };
}
