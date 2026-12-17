import * as THREE from 'three';
import type { Vec2 } from '../../core/types';
import { getGroundTexture, type GroundTextureKind } from '../../core/textures';
import {
  createBanderitas, createPalmTree, createPottedPlant, createStreetLamp,
} from '../../entities/ambient';
import { createLabelSprite } from '../../entities/label-sprite';
import {
  boxMesh, createChalkLine, createChalkRing, createHouse, createSariSariStore, createTirePlanter,
  createTrashBin, createTree, createTricycle, createWoodenBench, cylinderMesh, flatMaterial, surfaceMaterial,
} from '../../entities/props';

import {
  DIAMOND, FIRST_BASE, HOME, MOUND, SECOND_BASE, THIRD_BASE,
} from './diamond.js';

export interface DiamondSpec {
  home: Vec2;
  first: Vec2;
  second: Vec2;
  third: Vec2;
  mound: Vec2;
  fenceRadius: number;
  midMarkerRadius?: number;
}

export interface SipaBallSceneryResult {
  props: THREE.Object3D[];
  banderitas: THREE.Group[];
}

/** Default diamond layout imported from diamond.ts (10 m bases, 22 m HR fence). */
export const DEFAULT_DIAMOND_SPEC: DiamondSpec = {
  home: HOME,
  first: FIRST_BASE,
  second: SECOND_BASE,
  third: THIRD_BASE,
  mound: MOUND,
  fenceRadius: DIAMOND.fenceRadius,
  midMarkerRadius: DIAMOND.midMarkerRadius,
};

const HOUSE_COLORS: Array<[number, number]> = [
  [0xf2c6a0, 0x8f3b2b],
  [0xe9d8b4, 0xb5523b],
  [0xcfe3c8, 0x5a7d4a],
  [0xf6dfa4, 0x9c5a2e],
  [0xd9c7e8, 0x6b4f8f],
];

function unit(dx: number, dz: number): Vec2 {
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

function addScaled(a: Vec2, dir: Vec2, dist: number): Vec2 {
  return { x: a.x + dir.x * dist, z: a.z + dir.z * dist };
}

function shapePlane(
  shape: THREE.Shape,
  y: number,
  kind: GroundTextureKind,
  color: number,
  tileMeters: number,
  roughness = 0.9,
): THREE.Mesh {
  const geo = new THREE.ShapeGeometry(shape, 28);
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) / tileMeters, uv.getY(i) / tileMeters);
    }
    uv.needsUpdate = true;
  }
  const { map, bumpMap } = getGroundTexture(kind, 1);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color, map, bumpMap, bumpScale: 0.03, roughness, metalness: 0 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

/** Builds a flat rubber/chalk base bag or pentagon home plate. */
function createBaseBag(pos: Vec2, yaw: number, isHome = false): THREE.Mesh {
  const mat = flatMaterial(0xf8f6f0, { roughness: 0.72 });
  if (isHome) {
    const s = new THREE.Shape();
    s.moveTo(-0.34, 0.2);
    s.lineTo(0.34, 0.2);
    s.lineTo(0.34, -0.05);
    s.lineTo(0, -0.34);
    s.lineTo(-0.34, -0.05);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const plate = new THREE.Mesh(geo, mat);
    plate.position.set(pos.x, 0.014, pos.z);
    plate.rotation.y = yaw;
    plate.receiveShadow = true;
    plate.castShadow = true;
    return plate;
  }
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.62), mat);
  bag.position.set(pos.x, 0.03, pos.z);
  bag.rotation.y = yaw;
  bag.receiveShadow = true;
  bag.castShadow = true;
  return bag;
}

/** Adds chalk batter's boxes flanking home plate. */
function addBattersBox(scene: THREE.Scene, home: Vec2, cfDir: Vec2): void {
  const right = { x: -cfDir.z, z: cfDir.x };
  const addRect = (side: -1 | 1) => {
    const cx = home.x + right.x * side * 0.95;
    const cz = home.z + right.z * side * 0.95;
    const hw = 0.42;
    const hl = 0.85;
    const pt = (r: number, f: number): Vec2 => ({
      x: cx + right.x * r + cfDir.x * f,
      z: cz + right.z * r + cfDir.z * f,
    });
    const a = pt(-hw, -hl);
    const b = pt(hw, -hl);
    const c = pt(hw, hl);
    const d = pt(-hw, hl);
    scene.add(
      createChalkLine(a, b, 0.07),
      createChalkLine(b, c, 0.07),
      createChalkLine(c, d, 0.07),
      createChalkLine(d, a, 0.07),
    );
  };
  addRect(-1);
  addRect(1);
}

/** Low bamboo-and-chain-link barangay outfield fence along the 22 m arc from RF to LF foul lines. */
function buildOutfieldFence(
  scene: THREE.Scene,
  home: Vec2,
  rfAngle: number,
  arcSweep: number,
  radius: number,
  midRadius: number,
): THREE.Object3D[] {
  const props: THREE.Object3D[] = [];
  const fenceGroup = new THREE.Group();
  const segments = 22;
  const height = DIAMOND.railHeight;

  const bambooMat = surfaceMaterial('wood', 0xb8935a, { roughness: 0.82 });
  const postMat = surfaceMaterial('wood', 0x7d5832, { roughness: 0.88 });
  const meshMat = new THREE.MeshStandardMaterial({
    color: 0x8ea0ab,
    roughness: 0.65,
    metalness: 0.35,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const topTrimMat = flatMaterial(0xffd23f, { roughness: 0.6 });

  const ptAt = (t: number): Vec2 => {
    const a = rfAngle + t * arcSweep;
    return { x: home.x + Math.cos(a) * radius, z: home.z + Math.sin(a) * radius };
  };

  for (let i = 0; i <= segments; i++) {
    const p = ptAt(i / segments);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, height + 0.16, 7), postMat);
    post.position.set(p.x, (height + 0.16) / 2, p.z);
    post.castShadow = true;
    post.receiveShadow = true;
    fenceGroup.add(post);

    if (i < segments) {
      const next = ptAt((i + 1) / segments);
      const segLen = Math.hypot(next.x - p.x, next.z - p.z);
      const midX = (p.x + next.x) / 2;
      const midZ = (p.z + next.z) / 2;
      const yaw = Math.atan2(next.x - p.x, next.z - p.z);

      // Chain-link panel
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(segLen, height - 0.14), meshMat);
      panel.position.set(midX, height * 0.5, midZ);
      panel.rotation.y = yaw + Math.PI / 2;
      fenceGroup.add(panel);

      // Bamboo horizontal rails + yellow HR top bumper
      for (const [ry, mat, thick] of [
        [0.24, bambooMat, 0.06],
        [0.72, bambooMat, 0.06],
        [height, topTrimMat, DIAMOND.railThickness],
      ] as [number, THREE.Material, number][]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, segLen + 0.04), mat);
        rail.position.set(midX, ry, midZ);
        rail.rotation.y = yaw;
        rail.castShadow = true;
        fenceGroup.add(rail);
      }
    }
  }

  // Hand-painted distance markers along the 22 m fence (LF, CF, RF) and 15 m mid-outfield markers.
  for (const t of [0.16, 0.5, 0.84]) {
    const p = ptAt(t);
    const sign = createLabelSprite(`${radius}m HR`, { background: '#ffd23f', color: '#1b1d24', height: 0.62 });
    sign.position.set(p.x, height + 0.72, p.z);
    fenceGroup.add(sign);
  }
  for (const t of [0.02, 0.98]) {
    const a = rfAngle + t * arcSweep;
    const px = home.x + Math.cos(a) * midRadius;
    const pz = home.z + Math.sin(a) * midRadius;
    const marker = createLabelSprite(`${midRadius}m`, { background: '#f7f4ea', color: '#1b1d24', height: 0.48 });
    marker.position.set(px, 0.85, pz);
    fenceGroup.add(marker);
    const pole = cylinderMesh(0.04, 0.05, 0.7, 0xf7f4ea, 6);
    pole.position.set(px, 0.35, pz);
    fenceGroup.add(pole);
  }

  scene.add(fenceGroup);
  props.push(fenceGroup);
  return props;
}

/**
 * Builds the golden-afternoon barangay plaza kickball diamond:
 * sandy dirt infield, lush grass/court outfield, chalk foul lines/basepaths/batter's box/pitcher's circle,
 * 4 flat bases, 22 m bamboo/chain-link outfield fence with distance markers, barangay houses, sari-sari store,
 * parked tricycle, wooden spectator benches, trees/palms, lamps, and overhead fiesta banderitas.
 */
export function buildDiamondScenery(
  scene: THREE.Scene,
  spec: DiamondSpec = DEFAULT_DIAMOND_SPEC,
): SipaBallSceneryResult {
  const props: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];

  const { home, first, second, third, mound, fenceRadius } = spec;
  const midRadius = spec.midMarkerRadius ?? DIAMOND.midMarkerRadius;
  const rfDir = unit(first.x - home.x, first.z - home.z);
  const lfDir = unit(third.x - home.x, third.z - home.z);
  const cfDir = unit(second.x - home.x, second.z - home.z);

  const rfAngle = Math.atan2(rfDir.z, rfDir.x);
  let lfAngle = Math.atan2(lfDir.z, lfDir.x);
  // Ensure shortest ~90° sweep from RF through CF to LF.
  let arcSweep = lfAngle - rfAngle;
  while (arcSweep > Math.PI) arcSweep -= Math.PI * 2;
  while (arcSweep < -Math.PI) arcSweep += Math.PI * 2;
  const cfAngle = rfAngle + arcSweep * 0.5;

  // 1. Outfield grass fan (slightly wider than foul lines for clean foul territory apron).
  const grassShape = new THREE.Shape();
  const fanPad = 0.22;
  const fanStart = rfAngle - Math.sign(arcSweep) * fanPad;
  const fanEnd = rfAngle + arcSweep + Math.sign(arcSweep) * fanPad;
  const backPoint = addScaled(home, cfDir, -3.2);
  grassShape.moveTo(backPoint.x, -backPoint.z);
  const fanSteps = 32;
  for (let i = 0; i <= fanSteps; i++) {
    const a = fanStart + (fanEnd - fanStart) * (i / fanSteps);
    const wx = home.x + Math.cos(a) * (fenceRadius + 1.2);
    const wz = home.z + Math.sin(a) * (fenceRadius + 1.2);
    grassShape.lineTo(wx, -wz);
  }
  grassShape.closePath();
  scene.add(shapePlane(grassShape, 0.004, 'grass', 0x7cb56b, 5.5, 0.94));

  // 2. Sandy dirt infield diamond + rounded basepath arc.
  const dirtShape = new THREE.Shape();
  const homeBack = addScaled(home, cfDir, -2.2);
  dirtShape.moveTo(homeBack.x, -homeBack.z);
  const dirtRadius = Math.hypot(second.x - home.x, second.z - home.z) + 1.9;
  const dirtSteps = 22;
  for (let i = 0; i <= dirtSteps; i++) {
    const a = rfAngle - Math.sign(arcSweep) * 0.08 + (arcSweep + Math.sign(arcSweep) * 0.16) * (i / dirtSteps);
    const wx = home.x + Math.cos(a) * dirtRadius;
    const wz = home.z + Math.sin(a) * dirtRadius;
    dirtShape.lineTo(wx, -wz);
  }
  dirtShape.closePath();
  scene.add(shapePlane(dirtShape, 0.008, 'earth', 0xd6b07c, 4.2, 0.96));

  // Inner grass cutout inside the basepaths so the diamond reads instantly from isometric view.
  const innerGrass = new THREE.Shape();
  const shrink = (p: Vec2, factor: number): Vec2 => ({
    x: mound.x + (p.x - mound.x) * factor,
    z: mound.z + (p.z - mound.z) * factor,
  });
  const ig0 = shrink(home, 0.72);
  const ig1 = shrink(first, 0.72);
  const ig2 = shrink(second, 0.72);
  const ig3 = shrink(third, 0.72);
  innerGrass.moveTo(ig0.x, -ig0.z);
  innerGrass.lineTo(ig1.x, -ig1.z);
  innerGrass.lineTo(ig2.x, -ig2.z);
  innerGrass.lineTo(ig3.x, -ig3.z);
  innerGrass.closePath();
  scene.add(shapePlane(innerGrass, 0.01, 'grass', 0x6ea85c, 4.5, 0.94));

  // Pitcher's dirt mound circle.
  const moundShape = new THREE.Shape();
  moundShape.absarc(mound.x, -mound.z, 1.55, 0, Math.PI * 2, false);
  scene.add(shapePlane(moundShape, 0.011, 'earth', 0xcfa46e, 3.0, 0.95));

  // 3. Crisp white chalk lines: foul lines to the 22 m fence, basepaths, batter's box, pitcher's circle, 15 m arc.
  const rfEnd = addScaled(home, rfDir, fenceRadius);
  const lfEnd = addScaled(home, lfDir, fenceRadius);
  scene.add(
    createChalkLine(home, rfEnd, 0.13),
    createChalkLine(home, lfEnd, 0.13),
    createChalkLine(first, second, 0.1),
    createChalkLine(second, third, 0.1),
    createChalkRing(mound, 1.45, 0.1),
  );
  // Subtle 15 m outfield distance chalk arc.
  const midArcSteps = 16;
  for (let i = 0; i < midArcSteps; i++) {
    const a0 = rfAngle + (arcSweep * i) / midArcSteps;
    const a1 = rfAngle + (arcSweep * (i + 1)) / midArcSteps;
    scene.add(createChalkLine(
      { x: home.x + Math.cos(a0) * midRadius, z: home.z + Math.sin(a0) * midRadius },
      { x: home.x + Math.cos(a1) * midRadius, z: home.z + Math.sin(a1) * midRadius },
      0.07,
      0xf5ecd6,
    ));
  }
  addBattersBox(scene, home, cfDir);

  // 4. Flat rubber/chalk bases + pitcher's rubber strip.
  const baseYaw = Math.atan2(rfDir.x, rfDir.z);
  const cfYaw = Math.atan2(cfDir.x, cfDir.z);
  scene.add(
    createBaseBag(home, cfYaw + Math.PI, true),
    createBaseBag(first, baseYaw),
    createBaseBag(second, baseYaw),
    createBaseBag(third, baseYaw),
  );
  const rubber = boxMesh(0.55, 0.04, 0.16, 0xf8f6f0);
  rubber.position.set(mound.x, 0.025, mound.z);
  rubber.rotation.y = cfYaw;
  scene.add(rubber);

  // 5. Outfield fence & distance markers.
  props.push(...buildOutfieldFence(scene, home, rfAngle, arcSweep, fenceRadius, midRadius));

  // 6. Surrounding barangay neighborhood behind the outfield fence (far side from isometric camera).
  const placeOnArc = (t: number, dist: number): { pos: Vec2; faceHomeYaw: number } => {
    const a = rfAngle + t * arcSweep;
    const pos = { x: home.x + Math.cos(a) * dist, z: home.z + Math.sin(a) * dist };
    const faceHomeYaw = Math.atan2(home.x - pos.x, home.z - pos.z);
    return { pos, faceHomeYaw };
  };

  // Sari-sari store & barangay houses beyond the 22 m fence.
  const buildingSlots: Array<{ t: number; dist: number; isStore?: boolean; stories?: 1 | 2 }> = [
    { t: 0.08, dist: fenceRadius + 5.6, stories: 1 },
    { t: 0.3, dist: fenceRadius + 5.4, isStore: true },
    { t: 0.54, dist: fenceRadius + 5.8, stories: 2 },
    { t: 0.78, dist: fenceRadius + 5.5, stories: 1 },
    { t: 0.96, dist: fenceRadius + 5.6, stories: 2 },
  ];
  buildingSlots.forEach((slot, i) => {
    const { pos, faceHomeYaw } = placeOnArc(slot.t, slot.dist);
    const [wall, roof] = HOUSE_COLORS[i % HOUSE_COLORS.length];
    const b = slot.isStore
      ? createSariSariStore(5.6, 4.4, { lit: true })
      : createHouse(5.8, 4.6, wall, roof, { stories: slot.stories ?? 1, litWindows: false });
    b.position.set(pos.x, 0, pos.z);
    b.rotation.y = faceHomeYaw;
    scene.add(b);
    props.push(b);
  });

  // Potted plants flanking the sari-sari store.
  for (const [dt, variant] of [[0.23, 'bougainvillea'], [0.37, 'gumamela']] as [number, 'bougainvillea' | 'gumamela'][]) {
    const { pos } = placeOnArc(dt, fenceRadius + 2.8);
    const plant = createPottedPlant(variant);
    plant.position.set(pos.x, 0, pos.z);
    scene.add(plant);
  }

  // Mango trees & coconut palms framing the outfield backdrop.
  for (const [t, dist, scale] of [
    [-0.08, fenceRadius + 3.2, 1.05],
    [0.42, fenceRadius + 3.6, 1.0],
    [1.08, fenceRadius + 3.2, 1.05],
  ] as [number, number, number][]) {
    const { pos } = placeOnArc(t, dist);
    const tree = createTree(scale);
    tree.position.set(pos.x, 0, pos.z);
    scene.add(tree);
    props.push(tree);
  }
  for (const [t, dist, scale, ry] of [
    [0.18, fenceRadius + 3.4, 1.0, 0.5],
    [0.66, fenceRadius + 3.5, 1.05, 2.2],
    [0.88, fenceRadius + 3.2, 0.95, -0.8],
  ] as [number, number, number, number][]) {
    const { pos } = placeOnArc(t, dist);
    const palm = createPalmTree(scale);
    palm.position.set(pos.x, 0, pos.z);
    palm.rotation.y = ry;
    scene.add(palm);
    props.push(palm);
  }

  // Parked barangay tricycle along the left-field sideline road.
  const trikeSpot = placeOnArc(1.16, 15.5);
  const trike = createTricycle(0x2a7de1);
  trike.position.set(trikeSpot.pos.x, 0, trikeSpot.pos.z);
  trike.rotation.y = trikeSpot.faceHomeYaw + Math.PI / 2;
  scene.add(trike);
  props.push(trike);

  // Wooden spectator benches, trash bin & tire planters along both foul sidelines (dugout vibe).
  const benchConfigs: Array<{ dir: Vec2; side: Vec2; dist: number; out: number }> = [
    { dir: lfDir, side: { x: -lfDir.z, z: lfDir.x }, dist: 5.5, out: 3.4 },
    { dir: lfDir, side: { x: -lfDir.z, z: lfDir.x }, dist: 9.0, out: 3.4 },
    { dir: rfDir, side: { x: rfDir.z, z: -rfDir.x }, dist: 5.5, out: 3.4 },
    { dir: rfDir, side: { x: rfDir.z, z: -rfDir.x }, dist: 9.0, out: 3.4 },
  ];
  for (const cfg of benchConfigs) {
    // Ensure side points away from centerfield.
    const dot = cfg.side.x * cfDir.x + cfg.side.z * cfDir.z;
    const sign = dot > 0 ? -1 : 1;
    const bx = home.x + cfg.dir.x * cfg.dist + cfg.side.x * sign * cfg.out;
    const bz = home.z + cfg.dir.z * cfg.dist + cfg.side.z * sign * cfg.out;
    const bench = createWoodenBench(2.3);
    bench.position.set(bx, 0, bz);
    bench.rotation.y = Math.atan2(cfg.dir.x, cfg.dir.z) + Math.PI / 2;
    scene.add(bench);
  }

  // Tire planters & trash bin near the dugout benches.
  const planterCols = [0xe85d75, 0xffbe0b, 0x2ec4b6];
  for (const [idx, t, dist] of [[0, -0.14, 13.5], [1, 1.14, 13.5], [2, 0.5, fenceRadius + 2.0]] as [number, number, number][]) {
    const { pos } = placeOnArc(t, dist);
    const planter = createTirePlanter(planterCols[idx]);
    planter.position.set(pos.x, 0, pos.z);
    scene.add(planter);
  }
  const binSpot = placeOnArc(1.16, 11.2);
  const bin = createTrashBin();
  bin.position.set(binSpot.pos.x, 0, binSpot.pos.z);
  scene.add(bin);

  // Street lamps behind left & right field.
  for (const t of [0.04, 0.96]) {
    const { pos, faceHomeYaw } = placeOnArc(t, fenceRadius + 2.2);
    const lamp = createStreetLamp({ lit: false, height: 5.8 });
    lamp.position.set(pos.x, 0, pos.z);
    lamp.rotation.y = faceHomeYaw;
    scene.add(lamp);
    props.push(lamp);
  }

  // Overhead fiesta banderitas strung across the outfield rim (high enough not to block play).
  const bPoints = [0.02, 0.35, 0.68, 0.98].map((t) => placeOnArc(t, fenceRadius + 1.8).pos);
  for (let i = 0; i < bPoints.length - 1; i++) {
    const b = createBanderitas(bPoints[i], bPoints[i + 1], 6.4, 0.75);
    scene.add(b);
    banderitas.push(b);
  }
  // Extra festive backstop banderitas near centerfield house roof.
  const cfLeft = {
    x: home.x + Math.cos(cfAngle - 0.3) * (fenceRadius + 2.5),
    z: home.z + Math.sin(cfAngle - 0.3) * (fenceRadius + 2.5),
  };
  const cfRight = {
    x: home.x + Math.cos(cfAngle + 0.3) * (fenceRadius + 2.5),
    z: home.z + Math.sin(cfAngle + 0.3) * (fenceRadius + 2.5),
  };
  const bTop = createBanderitas(cfLeft, cfRight, 7.2, 0.65);
  scene.add(bTop);
  banderitas.push(bTop);

  return { props, banderitas };
}
