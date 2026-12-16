import * as THREE from 'three';
import { createLabelSprite } from '../entities/label-sprite';
import {
  boxMesh,
  createBasketballHoop,
  createChalkLine,
  createChalkRing,
  cylinderMesh,
  flatMaterial,
} from '../entities/props';

/** Two-story Filipino Barangay Hall with front portico, steps, lit windows, and bulletin board. */
export function createBarangayHall(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const h = 5.6;

  // Raised concrete plinth & front entrance steps.
  const plinth = boxMesh(w + 0.6, 0.36, d + 0.8, 0xc9beab);
  plinth.position.set(0, 0.18, 0.15);
  g.add(plinth);

  const step = boxMesh(4.4, 0.18, 0.7, 0xd8cfc0);
  step.position.set(0, 0.09, d / 2 + 0.85);
  g.add(step);

  // Main civic hall body (warm cream with lower terracotta wainscot).
  const body = boxMesh(w, h, d - 1.2, 0xf7ebd2);
  body.position.set(0, 0.36 + h / 2, -0.5);
  g.add(body);

  const wainscot = boxMesh(w + 0.08, 1.3, d - 1.12, 0xc96f53);
  wainscot.position.set(0, 0.36 + 0.65, -0.5);
  g.add(wainscot);

  // Trim band between floors.
  const band = boxMesh(w + 0.2, 0.22, d - 1.0, 0xd4a373);
  band.position.set(0, 3.25, -0.5);
  g.add(band);

  // Hip-like layered roof overhang.
  const roofBase = boxMesh(w + 1.0, 0.35, d + 0.6, 0x8f3b2b);
  roofBase.position.set(0, 0.36 + h + 0.18, -0.2);
  g.add(roofBase);

  const roofTop = boxMesh(w - 1.4, 0.85, d - 1.6, 0xa84c35);
  roofTop.position.set(0, 0.36 + h + 0.78, -0.35);
  g.add(roofTop);

  // Front portico columns supporting the entrance overhang.
  const frontZ = d / 2 + 0.15;
  for (const px of [-w * 0.38, -w * 0.15, w * 0.15, w * 0.38]) {
    const col = cylinderMesh(0.2, 0.24, h - 0.1, 0xf2e6ce, 10);
    col.position.set(px, 0.36 + (h - 0.1) / 2, frontZ);
    g.add(col);
  }

  // Double wooden entrance doors.
  const doorFrame = boxMesh(2.3, 2.35, 0.18, 0x5c3a21);
  doorFrame.position.set(0, 0.36 + 1.18, d / 2 - 1.05);
  g.add(doorFrame);

  // Warm lit windows across first & second floors.
  const winMat = flatMaterial(0xffe19c, { emissive: 0xffb74d, emissiveIntensity: 0.45 });
  for (const wy of [1.9, 4.45]) {
    for (const wx of [-w * 0.34, -w * 0.18, w * 0.18, w * 0.34]) {
      if (wy < 3 && Math.abs(wx) < w * 0.22) continue;
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 0.14), winMat);
      win.position.set(wx, wy, d / 2 - 1.05);
      g.add(win);
    }
  }

  // Wooden barangay bulletin board on the front-left portico wall.
  const board = boxMesh(1.5, 1.0, 0.12, 0x7c4d2b);
  board.position.set(-w * 0.28, 1.85, d / 2 - 1.02);
  g.add(board);
  const paper = boxMesh(1.22, 0.74, 0.14, 0xfff8e8);
  paper.position.set(-w * 0.28, 1.85, d / 2 - 1.01);
  g.add(paper);

  // Header sign above the portico.
  const sign = createLabelSprite('BARANGAY HALL', { height: 0.68 });
  sign.position.set(0, 0.36 + h + 1.55, frontZ);
  g.add(sign);

  return g;
}

/** Philippine flagpole for the Barangay Hall forecourt. */
export function createFlagpole(): THREE.Group {
  const g = new THREE.Group();
  const base = cylinderMesh(0.45, 0.55, 0.35, 0xc9beab, 8);
  base.position.y = 0.175;
  g.add(base);

  const pole = cylinderMesh(0.06, 0.08, 7.2, 0xe8eaed, 8);
  pole.position.y = 3.8;
  g.add(pole);

  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    flatMaterial(0xffc300, { metalness: 0.25, roughness: 0.35 }),
  );
  finial.position.y = 7.45;
  g.add(finial);

  // Philippine flag (blue top, red bottom, white hoist + gold sun accent).
  const flagGroup = new THREE.Group();
  flagGroup.position.set(0.06, 6.65, 0);
  const blue = boxMesh(1.7, 0.45, 0.04, 0x1d4ed8);
  blue.position.set(0.85, 0.225, 0);
  const red = boxMesh(1.7, 0.45, 0.04, 0xdc2626);
  red.position.set(0.85, -0.225, 0);
  const hoist = boxMesh(0.55, 0.9, 0.05, 0xffffff);
  hoist.position.set(0.275, 0, 0);
  const sun = boxMesh(0.2, 0.2, 0.06, 0xffd23f);
  sun.position.set(0.24, 0, 0);
  flagGroup.add(blue, red, hoist, sun);
  g.add(flagGroup);

  return g;
}

/** Covered Barangay Basketball Court with painted lines, hoops, and open steel canopy. */
export function createCoveredCourt(w: number, d: number): {
  courtBase: THREE.Group;
  canopy: THREE.Group;
} {
  const courtBase = new THREE.Group();
  const hw = w / 2;
  const hd = d / 2;

  // Painted court perimeter & inner markings.
  courtBase.add(createChalkLine({ x: -hw + 0.6, z: -hd + 0.6 }, { x: hw - 0.6, z: -hd + 0.6 }, 0.14, 0xfaf7ef));
  courtBase.add(createChalkLine({ x: -hw + 0.6, z: hd - 0.6 }, { x: hw - 0.6, z: hd - 0.6 }, 0.14, 0xfaf7ef));
  courtBase.add(createChalkLine({ x: -hw + 0.6, z: -hd + 0.6 }, { x: -hw + 0.6, z: hd - 0.6 }, 0.14, 0xfaf7ef));
  courtBase.add(createChalkLine({ x: hw - 0.6, z: -hd + 0.6 }, { x: hw - 0.6, z: hd - 0.6 }, 0.14, 0xfaf7ef));
  // Half-court line & center circle.
  courtBase.add(createChalkLine({ x: 0, z: -hd + 0.6 }, { x: 0, z: hd - 0.6 }, 0.14, 0xfaf7ef));
  courtBase.add(createChalkRing({ x: 0, z: 0 }, 2.1, 0.14));

  // Painted keys (terracotta) on west and east ends.
  for (const side of [-1, 1]) {
    const key = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.8),
      flatMaterial(0xc46347, { roughness: 0.9 }),
    );
    key.rotation.x = -Math.PI / 2;
    key.position.set(side * (hw - 2.3), 0.022, 0);
    key.receiveShadow = true;
    courtBase.add(key);

    const hoop = createBasketballHoop();
    hoop.position.set(side * (hw - 0.4), 0, 0);
    hoop.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    courtBase.add(hoop);
  }

  // Open steel-truss canopy (registered with OcclusionCutout so players stay visible inside).
  const canopy = new THREE.Group();
  const pillarX = hw + 0.7;
  const pillarZs = [-hd - 0.7, 0, hd + 0.7];
  const roofH = 6.2;

  for (const sx of [-1, 1]) {
    for (const pz of pillarZs) {
      const pillar = boxMesh(0.32, roofH, 0.32, 0x3b6d8c);
      pillar.position.set(sx * pillarX, roofH / 2, pz);
      canopy.add(pillar);
    }
    const sideBeam = boxMesh(0.28, 0.36, d + 1.8, 0x2b5068);
    sideBeam.position.set(sx * pillarX, roofH, 0);
    canopy.add(sideBeam);
  }

  // Cross trusses & translucent ribbed roof panels.
  for (const pz of pillarZs) {
    const truss = boxMesh(w + 1.8, 0.3, 0.24, 0x2b5068);
    truss.position.set(0, roofH + 0.15, pz);
    canopy.add(truss);
  }

  const roofMat = flatMaterial(0x5fa8d3, { roughness: 0.75, transparent: true, opacity: 0.42 });
  const roofPanel = new THREE.Mesh(new THREE.BoxGeometry(w + 2.2, 0.14, d + 2.2), roofMat);
  roofPanel.position.set(0, roofH + 0.42, 0);
  roofPanel.castShadow = false;
  canopy.add(roofPanel);

  return { courtBase, canopy };
}

/** Filipino neighborhood Chapel (Bisita) with belfry arch, cross finial, and warm arched windows. */
export function createChapel(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const h = 4.6;

  // Stone base plinth & entrance steps (front faces +Z before group rotation).
  const base = boxMesh(w + 0.5, 0.3, d + 0.6, 0xd4cbbd);
  base.position.set(0, 0.15, 0);
  g.add(base);

  const steps = boxMesh(3.0, 0.18, 0.8, 0xe0d6c6);
  steps.position.set(0, 0.09, d / 2 + 0.55);
  g.add(steps);

  // Cream plaster nave.
  const nave = boxMesh(w, h, d, 0xfaf0dc);
  nave.position.set(0, 0.3 + h / 2, 0);
  g.add(nave);

  // Terracotta pitched roof (two angled slabs).
  const slopeW = w * 0.62;
  const roofMat = flatMaterial(0xa84c35, { roughness: 0.85 });
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(slopeW, 0.24, d + 0.8), roofMat);
    slab.position.set(side * (w * 0.26), 0.3 + h + 0.62, 0);
    slab.rotation.z = -side * 0.42;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
  }

  // Front belfry gable + small bell + cross finial.
  const belfry = boxMesh(2.2, 1.8, 0.48, 0xfaf0dc);
  belfry.position.set(0, 0.3 + h + 1.15, d / 2 - 0.18);
  g.add(belfry);

  const bell = cylinderMesh(0.16, 0.26, 0.36, 0xd4a017, 10);
  bell.position.set(0, 0.3 + h + 1.1, d / 2 + 0.04);
  g.add(bell);

  const crossV = boxMesh(0.16, 1.05, 0.16, 0x8f5b28);
  crossV.position.set(0, 0.3 + h + 2.5, d / 2 - 0.18);
  const crossH = boxMesh(0.66, 0.16, 0.16, 0x8f5b28);
  crossH.position.set(0, 0.3 + h + 2.68, d / 2 - 0.18);
  g.add(crossV, crossH);

  // Warm wooden arched-feel door + warm stained windows.
  const door = boxMesh(1.85, 2.4, 0.16, 0x6b3f22);
  door.position.set(0, 0.3 + 1.2, d / 2 + 0.02);
  g.add(door);

  const glassMat = flatMaterial(0xffdf8e, { emissive: 0xffb74d, emissiveIntensity: 0.5 });
  for (const sx of [-1, 1]) {
    const sideWin1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 0.85), glassMat);
    sideWin1.position.set(sx * (w / 2 + 0.02), 2.5, -d * 0.2);
    const sideWin2 = sideWin1.clone();
    sideWin2.position.z = d * 0.2;
    g.add(sideWin1, sideWin2);
  }

  const label = createLabelSprite('BISITA', { height: 0.56 });
  label.position.set(0, 0.3 + h + 3.45, d / 2 - 0.18);
  g.add(label);

  return g;
}

/** Fiesta Talipapa / street-food stall with tarpaulin canopy, counter, and themed goods. */
export function createMarketStall(
  w: number,
  d: number,
  canopyColor: number,
  kind: 'ihaw' | 'kakanin' | 'produce' | 'drinks',
): THREE.Group {
  const g = new THREE.Group();
  const h = 2.65;

  // Four wooden corner posts.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = boxMesh(0.14, h, 0.14, 0x7c4d2b);
      post.position.set(sx * (w / 2 - 0.18), h / 2, sz * (d / 2 - 0.18));
      g.add(post);
    }
  }

  // Wooden serving counter table.
  const counter = boxMesh(w - 0.2, 0.92, d * 0.58, 0xb07d4f);
  counter.position.set(0, 0.46, d * 0.12);
  g.add(counter);

  const tabletop = boxMesh(w - 0.06, 0.1, d * 0.66, 0xdcb482);
  tabletop.position.set(0, 0.95, d * 0.12);
  g.add(tabletop);

  // Sloped colorful tarpaulin canopy + striped valance.
  const canopy = boxMesh(w + 0.5, 0.12, d + 0.55, canopyColor);
  canopy.position.set(0, h + 0.1, 0);
  canopy.rotation.x = 0.12;
  g.add(canopy);

  const valance = boxMesh(w + 0.5, 0.26, 0.08, 0xfff8e8);
  valance.position.set(0, h - 0.05, d / 2 + 0.24);
  g.add(valance);

  // Hanging warm fiesta bulb under the canopy.
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    flatMaterial(0xfff1a8, { emissive: 0xffc857, emissiveIntensity: 0.9 }),
  );
  bulb.position.set(0, h - 0.22, 0.1);
  g.add(bulb);

  // Themed tabletop goods.
  if (kind === 'ihaw') {
    const grill = boxMesh(1.4, 0.35, 0.65, 0x3a3d42);
    grill.position.set(-0.5, 1.15, 0.12);
    const embers = boxMesh(1.2, 0.08, 0.48, 0xff5a1f);
    embers.position.set(-0.5, 1.34, 0.12);
    g.add(grill, embers);
  } else if (kind === 'kakanin') {
    for (const [bx, col] of [[-0.9, 0x8e44ad], [0, 0xf4c430], [0.9, 0x6ab04c]] as [number, number][]) {
      const bilao = cylinderMesh(0.42, 0.36, 0.12, 0xd4a373, 12);
      bilao.position.set(bx, 1.06, 0.12);
      const treat = cylinderMesh(0.34, 0.34, 0.1, col, 10);
      treat.position.set(bx, 1.14, 0.12);
      g.add(bilao, treat);
    }
  } else if (kind === 'produce') {
    for (const [bx, col] of [[-1.0, 0xe63946], [0, 0x52b788], [1.0, 0xff9f1c]] as [number, number][]) {
      const basket = boxMesh(0.76, 0.36, 0.72, 0xc2935b);
      basket.position.set(bx, 1.18, 0.12);
      const pile = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), flatMaterial(col));
      pile.scale.set(1.1, 0.65, 1.0);
      pile.position.set(bx, 1.38, 0.12);
      g.add(basket, pile);
    }
  } else {
    const cooler = boxMesh(1.1, 0.62, 0.65, 0x2a7de1);
    cooler.position.set(-0.7, 1.3, 0.12);
    g.add(cooler);
    for (const [jx, col] of [[0.35, 0xff6b9d], [0.85, 0xffd23f], [1.35, 0x9b5de5]] as [number, number][]) {
      const jar = cylinderMesh(0.16, 0.16, 0.44, col, 10);
      jar.position.set(jx, 1.22, 0.12);
      g.add(jar);
    }
  }

  return g;
}

/** Wooden directional signpost with angled arrow blades and a compact readable label. */
export function createSignpost(blades: { label: string; angle: number }[]): THREE.Group {
  const g = new THREE.Group();

  const post = cylinderMesh(0.11, 0.14, 3.1, 0x6f4728, 8);
  post.position.y = 1.55;
  g.add(post);

  const cap = boxMesh(0.3, 0.12, 0.3, 0x52341c);
  cap.position.y = 3.14;
  g.add(cap);

  blades.forEach((b, i) => {
    const y = 2.7 - i * 0.38;
    const holder = new THREE.Group();
    holder.position.y = y;
    holder.rotation.y = -b.angle;

    const board = boxMesh(1.25, 0.24, 0.08, 0xe8d5b5);
    board.position.set(0.56, 0, 0);
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.28, 4),
      flatMaterial(0xc96f53),
    );
    tip.rotation.z = -Math.PI / 2;
    tip.position.set(1.28, 0, 0);
    holder.add(board, tip);
    g.add(holder);
  });

  // Compact summary label floating above the signpost.
  const text = blades.slice(0, 2).map((b) => b.label).join(' · ');
  const sprite = createLabelSprite(text, { height: 0.48 });
  sprite.position.y = 3.7;
  g.add(sprite);

  return g;
}
