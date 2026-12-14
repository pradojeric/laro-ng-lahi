import * as THREE from 'three';
import { getSurfaceTexture, type SurfaceTextureKind } from '../core/textures';
import type { Vec2 } from '../core/types';
import { createLabelSprite } from './label-sprite';

export type SurfaceKind = SurfaceTextureKind;

export interface HouseOptions {
  litWindows?: boolean;
  stories?: 1 | 2;
  awningColor?: number;
}

export interface SariSariOptions {
  lit?: boolean;
  awningColor?: number;
}

const BUMP_SCALES: Record<SurfaceKind, number> = {
  stucco: 0.02,
  corrugated: 0.055,
  wood: 0.035,
  hollowblock: 0.045,
  capiz: 0.015,
  bark: 0.045,
  'awning-stripe': 0.015,
};

export function flatMaterial(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...extra });
}

/** Per-prop textured material wired to cached procedural CanvasTextures. */
export function surfaceMaterial(
  kind: SurfaceKind,
  color: number,
  extra: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  if (typeof document === 'undefined') return flatMaterial(color, extra);
  const { map, bumpMap } = getSurfaceTexture(kind, color);
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    ...(bumpMap ? { bumpMap, bumpScale: BUMP_SCALES[kind] } : {}),
    roughness: 0.85,
    ...extra,
  });
}

export function boxMesh(w: number, h: number, d: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flatMaterial(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function cylinderMesh(rTop: number, rBottom: number, h: number, color: number, segments = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), flatMaterial(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function texBox(
  w: number,
  h: number,
  d: number,
  kind: SurfaceKind,
  color: number,
  extra: THREE.MeshStandardMaterialParameters = {},
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), surfaceMaterial(kind, color, extra));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function at<T extends THREE.Object3D>(obj: T, x: number, y: number, z: number): T {
  obj.position.set(x, y, z);
  return obj;
}

/** Pitched corrugated Filipino yero roof with overhang, gable ends, fascia, and ridge cap. */
function addPitchedRoof(g: THREE.Group, w: number, d: number, baseY: number, roofColor: number): number {
  const overW = w + 0.54;
  const overD = d + 0.54;
  const rise = Math.min(1.65, Math.max(1.0, d * 0.3));
  const halfD = overD / 2;
  const slopeLen = Math.hypot(halfD, rise);
  const slopeAngle = Math.atan2(rise, halfD);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-d / 2, 0);
  gableShape.lineTo(d / 2, 0);
  gableShape.lineTo(0, rise * (d / overD));
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: w - 0.04, bevelEnabled: false });
  gableGeo.rotateY(Math.PI / 2);
  gableGeo.translate(-(w - 0.04) / 2, baseY, 0);
  const gable = new THREE.Mesh(gableGeo, surfaceMaterial('stucco', 0xdfd3be, { roughness: 0.92 }));
  gable.castShadow = true;
  gable.receiveShadow = true;
  g.add(gable);

  for (const dir of [-1, 1]) {
    const sheet = texBox(overW, 0.11, slopeLen + 0.1, 'corrugated', roofColor, { roughness: 0.62, metalness: 0.18 });
    sheet.position.set(0, baseY + rise / 2 + 0.02, dir * (halfD / 2));
    sheet.rotation.x = dir * slopeAngle;
    g.add(sheet, at(boxMesh(overW + 0.02, 0.15, 0.07, 0xf3ead8), 0, baseY - 0.02, dir * (halfD - 0.02)));
  }
  g.add(at(boxMesh(overW + 0.08, 0.14, 0.22, roofColor), 0, baseY + rise + 0.06, 0));
  return baseY + rise;
}

/** Recessed Filipino capiz-shell window with wooden frame, sill, mullions, and side shutters. */
function addCapizWindow(
  g: THREE.Group,
  x: number,
  y: number,
  z: number,
  rotY: number,
  lit: boolean,
  shutterColor = 0x5d7a64,
): void {
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  wg.rotation.y = rotY;
  const w = 0.96;
  const h = 0.86;
  wg.add(
    at(texBox(w + 0.12, h + 0.12, 0.08, 'wood', 0x6b4423), 0, 0, 0.01),
    at(texBox(w + 0.22, 0.08, 0.16, 'wood', 0x5c391c), 0, -h / 2 - 0.05, 0.05),
  );
  const paneMat = lit
    ? surfaceMaterial('capiz', 0xffe49e, { emissive: 0xffc857, emissiveIntensity: 0.9, roughness: 0.45 })
    : surfaceMaterial('capiz', 0xaed9e6, { roughness: 0.35, metalness: 0.08 });
  wg.add(
    at(new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.045), paneMat), 0, 0, 0.04),
    at(boxMesh(0.035, h - 0.04, 0.035, 0x6b4423), 0, 0, 0.055),
    at(boxMesh(w - 0.04, 0.035, 0.035, 0x6b4423), 0, 0, 0.055),
  );
  for (const side of [-1, 1]) {
    const shutter = texBox(0.24, h, 0.045, 'wood', shutterColor);
    shutter.position.set(side * (w / 2 + 0.14), 0, 0.055);
    shutter.rotation.y = -side * 0.22;
    wg.add(shutter);
  }
  g.add(wg);
}

/** Stylized Filipino barangay house; the front (door) faces +z. */
export function createHouse(
  w: number,
  d: number,
  wall = 0xe9d8b4,
  roof = 0xb5523b,
  options: HouseOptions = {},
): THREE.Group {
  const g = new THREE.Group();
  const stories = options.stories ?? 1;
  const lit = options.litWindows ?? false;
  const wallH = stories === 2 ? 6.1 : 3.5;
  const plinthH = 0.35;
  const frontZ = d / 2;

  g.add(
    at(texBox(w + 0.14, plinthH, d + 0.14, 'hollowblock', 0xb4aea2, { roughness: 0.95 }), 0, plinthH / 2, 0),
    at(texBox(w, wallH - plinthH, d, 'stucco', wall, { roughness: 0.9 }), 0, plinthH + (wallH - plinthH) / 2, 0),
  );
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(at(boxMesh(0.18, wallH, 0.18, 0xf2ead9), sx * (w / 2 - 0.05), wallH / 2, sz * (d / 2 - 0.05)));
    }
  }

  // Pitched corrugated roof + small metal roof vent cap.
  const peakY = addPitchedRoof(g, w, d, wallH, roof);
  g.add(
    at(cylinderMesh(0.16, 0.18, 0.32, 0x8e959c, 8), -w * 0.24, peakY - 0.18, -d * 0.18),
    at(cylinderMesh(0.24, 0.24, 0.06, 0x6c737a, 8), -w * 0.24, peakY, -d * 0.18),
  );

  // Framed wooden front door, porch step, and small entry awning.
  const doorW = Math.min(1.12, Math.max(0.86, w * 0.34));
  const doorH = 2.15;
  g.add(
    at(texBox(doorW + 0.32, 0.22, 0.48, 'hollowblock', 0xa8a296), 0, 0.11, frontZ + 0.22),
    at(texBox(doorW + 0.16, doorH + 0.1, 0.1, 'wood', 0x5c361a), 0, plinthH + (doorH + 0.1) / 2, frontZ + 0.02),
    at(texBox(doorW, doorH, 0.07, 'wood', 0x7e4d29), 0, plinthH + doorH / 2, frontZ + 0.045),
    at(boxMesh(0.075, 0.075, 0.075, 0xe8c15a), doorW * 0.34, plinthH + 1.02, frontZ + 0.095),
  );
  const doorAwning = texBox(Math.min(w - 0.2, doorW + 0.56), 0.07, 0.72, 'awning-stripe', options.awningColor ?? roof, { roughness: 0.75 });
  doorAwning.position.set(0, plinthH + doorH + 0.2, frontZ + 0.32);
  doorAwning.rotation.x = 0.28;
  g.add(doorAwning);

  // Ground-floor capiz windows (sill at y = 1.25) & side window-type AC unit.
  if (w >= 4.0) {
    const winX = Math.max(1.38, w / 2 - 0.88);
    addCapizWindow(g, -winX, 1.73, frontZ, 0, lit);
    addCapizWindow(g, winX, 1.73, frontZ, 0, lit);
  }
  addCapizWindow(g, w / 2, 1.73, 0, Math.PI / 2, lit);
  addCapizWindow(g, -w / 2, 1.73, 0, -Math.PI / 2, lit);
  g.add(
    at(boxMesh(0.36, 0.38, 0.52, 0xd8ddd8), w / 2 + 0.15, 1.35, d * 0.24),
    at(boxMesh(0.05, 0.28, 0.42, 0x5a6268), w / 2 + 0.33, 1.35, d * 0.24),
  );

  // Optional 2nd story belt molding, upper windows (sill at y = 3.90), and compact front balcony.
  if (stories === 2) {
    g.add(at(boxMesh(w + 0.18, 0.18, d + 0.18, 0xd8cfc0), 0, 3.22, 0));
    const upperWinX = Math.max(1.08, w * 0.27);
    addCapizWindow(g, -upperWinX, 4.38, frontZ, 0, lit);
    addCapizWindow(g, upperWinX, 4.38, frontZ, 0, lit);
    addCapizWindow(g, w / 2, 4.38, 0, Math.PI / 2, lit);

    const balW = Math.min(w * 0.58, 2.8);
    g.add(
      at(boxMesh(balW, 0.13, 0.64, 0xc8bfb0), 0, 3.3, frontZ + 0.32),
      at(boxMesh(balW, 0.06, 0.06, 0x4d3a2c), 0, 4.18, frontZ + 0.61),
    );
    const posts = Math.max(3, Math.floor(balW / 0.48));
    for (let i = 0; i <= posts; i++) {
      g.add(at(boxMesh(0.05, 0.82, 0.05, 0x4d3a2c), -balW / 2 + (balW * i) / posts, 3.77, frontZ + 0.61));
    }
  }
  return g;
}

/** Iconic Filipino corner sari-sari store with striped awning, rehas grille, snacks, bench & crates. */
export function createSariSariStore(w: number, d: number, options: SariSariOptions = {}): THREE.Group {
  const g = new THREE.Group();
  const lit = options.lit ?? true;
  const awningColor = options.awningColor ?? 0xe04f4f;
  const wallH = 3.5;
  const frontZ = d / 2;

  g.add(
    at(texBox(w + 0.14, 0.28, d + 0.14, 'hollowblock', 0xb2aba0), 0, 0.14, 0),
    at(texBox(w, 0.87, d, 'stucco', 0xf0e4cb), 0, 0.715, 0),
    at(texBox(w, wallH - 1.15, d, 'stucco', 0x6bc0a9), 0, 1.15 + (wallH - 1.15) / 2, 0),
  );
  const peakY = addPitchedRoof(g, w, d, wallH, 0x3b6d8c);

  // Recessed serving window opening (y = 1.15..2.35) + interior shelves, snack packs, bulb & rehas grille.
  const winW = Math.min(w * 0.64, w - 0.9);
  const winH = 1.2;
  const winY = 1.75;
  g.add(
    at(boxMesh(winW + 0.16, winH + 0.14, 0.12, 0x5c381c), 0, winY, frontZ + 0.01),
    at(boxMesh(winW, winH, 0.09, 0x2c1f16), 0, winY, frontZ + 0.03),
  );

  const jarColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0xff924c];
  for (const sy of [winY - 0.25, winY + 0.08]) {
    g.add(at(boxMesh(winW - 0.1, 0.05, 0.1, 0x8a5b32), 0, sy, frontZ + 0.06));
    const count = Math.max(3, Math.floor((winW - 0.18) / 0.32));
    for (let i = 0; i < count; i++) {
      const ix = -winW / 2 + 0.2 + (i * (winW - 0.4)) / Math.max(1, count - 1);
      g.add(at(boxMesh(0.17, 0.2, 0.08, jarColors[(i + Math.round(sy * 5)) % jarColors.length]), ix, sy + 0.12, frontZ + 0.07));
    }
  }
  const sachetCount = Math.max(4, Math.floor(winW / 0.34));
  for (let i = 0; i < sachetCount; i++) {
    const sx = -winW / 2 + 0.2 + (i * (winW - 0.4)) / Math.max(1, sachetCount - 1);
    g.add(at(boxMesh(0.13, 0.26, 0.035, jarColors[(i * 2) % jarColors.length]), sx, winY + winH / 2 - 0.2, frontZ + 0.095));
  }

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 8),
    flatMaterial(0xfff3b0, lit ? { emissive: 0xffd24c, emissiveIntensity: 1.15, roughness: 0.3 } : {}),
  );
  g.add(at(bulb, 0, winY + winH / 2 - 0.15, frontZ + 0.14));

  const bars = Math.max(4, Math.floor(winW / 0.3));
  for (let i = 0; i <= bars; i++) {
    g.add(at(boxMesh(0.03, winH, 0.03, 0x3b4046), -winW / 2 + (winW * i) / bars, winY, frontZ + 0.11));
  }
  g.add(
    at(boxMesh(winW, 0.03, 0.03, 0x3b4046), 0, winY, frontZ + 0.11),
    at(texBox(winW + 0.22, 0.12, 0.46, 'wood', 0x9c6b3c), 0, 1.09, frontZ + 0.23),
  );

  // Striped colorful awning + support rods.
  const awningW = w * 0.92;
  const awning = texBox(awningW, 0.09, 1.38, 'awning-stripe', awningColor, { roughness: 0.72 });
  awning.position.set(0, 2.75, frontZ + 0.62);
  awning.rotation.x = 0.32;
  g.add(awning);
  for (const sx of [-1, 1]) {
    const rod = cylinderMesh(0.024, 0.024, 1.08, 0x5c646b, 6);
    rod.position.set(sx * (awningW / 2 - 0.14), 2.34, frontZ + 0.52);
    rod.rotation.x = -0.72;
    g.add(rod);
  }

  // Side bangko bench & stacked soda crates hugging front corners.
  const benchW = Math.min(1.35, w * 0.3);
  const benchX = -w / 2 + benchW / 2 + 0.1;
  g.add(at(texBox(benchW, 0.075, 0.36, 'wood', 0x8f5d32), benchX, 0.52, frontZ + 0.3));
  for (const lx of [-benchW * 0.36, benchW * 0.36]) {
    g.add(at(texBox(0.08, 0.52, 0.3, 'wood', 0x734925), benchX + lx, 0.26, frontZ + 0.3));
  }
  const crateX = w / 2 - 0.4;
  g.add(
    at(boxMesh(0.48, 0.38, 0.4, 0xd63c3c), crateX, 0.19, frontZ + 0.28),
    at(boxMesh(0.48, 0.38, 0.4, 0x2f6fae), crateX, 0.57, frontZ + 0.26),
    at(boxMesh(Math.min(w * 0.64, 2.7), 0.44, 0.1, 0xffd23f), 0, 3.28, frontZ + 0.22),
  );
  const sign = createLabelSprite('SARI-SARI', { background: '#ffd23f', height: 0.85 });
  g.add(at(sign, 0, peakY + 0.85, 0));
  return g;
}

/** Stylized tropical mango / narra tree with flared roots, branches, and sunlit canopy clusters. */
export function createTree(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const barkMat = surfaceMaterial('bark', 0x6f4a2c, { roughness: 0.95 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 2.3, 8), barkMat);
  trunk.position.y = 1.15;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.35;
    const root = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.18, 0.7, 6), barkMat);
    root.position.set(Math.cos(a) * 0.3, 0.22, Math.sin(a) * 0.3);
    root.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
    root.castShadow = true;
    root.receiveShadow = true;
    g.add(root);
  }

  for (const [bx, by, bz, rz] of [
    [0.36, 2.18, 0.18, -0.45],
    [-0.34, 2.12, -0.2, 0.5],
    [0.08, 2.24, -0.32, 0.32],
  ] as [number, number, number, number][]) {
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 1.05, 6), barkMat);
    limb.position.set(bx, by, bz);
    limb.rotation.set(bz > 0 ? 0.35 : -0.35, 0, rz);
    limb.castShadow = true;
    g.add(limb);
  }

  const clusters: [number, number, number, number, number][] = [
    [0, 3.25, 0, 1.38, 0x3f8832],
    [-0.86, 3.0, 0.48, 0.98, 0x4b993b],
    [0.88, 3.05, -0.36, 0.96, 0x459036],
    [0.18, 3.16, 0.84, 0.92, 0x56a844],
    [-0.32, 3.18, -0.78, 0.9, 0x3b802f],
    [0.2, 4.18, 0.12, 0.96, 0x6dbb4c],
    [-0.44, 3.96, -0.16, 0.76, 0x62b046],
  ];
  for (const [cx, cy, cz, r, col] of clusters) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), flatMaterial(col, { roughness: 0.88 }));
    puff.position.set(cx, cy, cz);
    puff.rotation.set(cx * 2, cy, cz * 2);
    puff.castShadow = true;
    puff.receiveShadow = true;
    g.add(puff);
  }
  g.scale.setScalar(scale);
  return g;
}

/** Organic multi-puff trimmed tropical hedge with santan/bougainvillea blossoms. */
export function createHedge(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  g.add(at(boxMesh(w * 0.88, 1.28, d * 0.88, 0x2b5c24), 0, 0.64, 0));

  const alongX = w >= d;
  const span = alongX ? w : d;
  const thick = alongX ? d : w;
  const count = Math.max(2, Math.round(span / Math.max(0.65, thick * 0.9)));
  const puffR = Math.min(0.72, Math.max(0.44, thick * 0.56));
  const baseY = 1.44 - puffR * 1.05;
  const flowerColors = [0xff595e, 0xe84393, 0xff9f1c];

  for (let i = 0; i < count; i++) {
    const pos = (count === 1 ? 0 : -0.5 + i / (count - 1)) * (span - puffR * 1.15);
    const x = alongX ? pos : 0;
    const z = alongX ? 0 : pos;
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(puffR, 0), flatMaterial(i % 2 === 0 ? 0x3d8233 : 0x4f9d41));
    puff.position.set(x, baseY + (i % 2) * 0.09, z);
    puff.scale.set(1, 1.12, 1);
    puff.rotation.y = i * 1.1;
    puff.castShadow = true;
    puff.receiveShadow = true;
    g.add(
      puff,
      at(
        boxMesh(0.13, 0.13, 0.13, flowerColors[i % flowerColors.length]),
        x + (i % 2 === 0 ? 0.18 : -0.18),
        1.42 + (i % 2) * 0.08,
        z + (alongX ? thick * 0.34 : 0),
      ),
    );
  }
  return g;
}

/** Hollow-block concrete barangay wall with pillars, base plinth, and capstone coping. */
export function createWall(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const h = 2.3;
  g.add(
    at(texBox(w, h - 0.14, d, 'hollowblock', 0xd6cdc0, { roughness: 0.95 }), 0, (h - 0.14) / 2, 0),
    at(boxMesh(w + 0.04, 0.28, d + 0.04, 0xbab1a3), 0, 0.14, 0),
    at(boxMesh(w + 0.12, 0.14, d + 0.12, 0xc3b9aa), 0, h - 0.07, 0),
  );
  const alongX = w >= d;
  const span = alongX ? w : d;
  const thick = alongX ? d : w;
  const pillars = Math.max(2, Math.floor(span / 2.6) + 1);
  for (let i = 0; i < pillars; i++) {
    const pos = -span / 2 + 0.16 + ((span - 0.32) * i) / (pillars - 1);
    const pw = alongX ? 0.34 : thick + 0.12;
    const pd = alongX ? thick + 0.12 : 0.34;
    g.add(
      at(texBox(pw, h + 0.1, pd, 'hollowblock', 0xc9c0b2), alongX ? pos : 0, (h + 0.1) / 2, alongX ? 0 : pos),
      at(boxMesh(pw + 0.09, 0.1, pd + 0.09, 0xb5ab9c), alongX ? pos : 0, h + 0.13, alongX ? 0 : pos),
    );
  }
  return g;
}

let chalkTex: THREE.CanvasTexture | undefined;

function getChalkTexture(): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  if (chalkTex) return chalkTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  // White dusty chalk stroke so material.color tints cleanly without double-multiplying.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(6, 0, 52, 128);
  // Soft feathered chalk dust along the left/right edges and subtle grain across the body.
  for (let i = 0; i < 240; i++) {
    const edge = i < 90;
    const x = edge ? (i % 2 === 0 ? (i * 7) % 10 : 54 + ((i * 7) % 10)) : 6 + ((i * 37) % 52);
    const y = (i * 53) % 128;
    ctx.fillStyle = edge ? 'rgba(255,255,255,0.45)' : i % 3 === 0 ? 'rgba(255,255,255,0.35)' : 'rgba(230,226,218,0.28)';
    ctx.fillRect(x, y, 3, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  chalkTex = tex;
  return tex;
}

/** Flat hand-drawn chalk line on the ground from a to b. */
export function createChalkLine(a: Vec2, b: Vec2, width = 0.12, color = 0xf7f4ea): THREE.Mesh {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const map = getChalkTexture();
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.018, len),
    flatMaterial(color, { roughness: 1, ...(map ? { map, transparent: true, depthWrite: false } : {}) }),
  );
  m.position.set((a.x + b.x) / 2, 0.012, (a.z + b.z) / 2);
  m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
  m.receiveShadow = true;
  return m;
}

/** Flat chalk circle outline on the ground. */
export function createChalkRing(center: Vec2, radius: number, width = 0.12): THREE.Mesh {
  const map = getChalkTexture();
  const m = new THREE.Mesh(
    new THREE.RingGeometry(radius - width / 2, radius + width / 2, 40),
    flatMaterial(0xf7f4ea, { roughness: 1, side: THREE.DoubleSide, ...(map ? { map, transparent: true, depthWrite: false } : {}) }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(center.x, 0.013, center.z);
  m.receiveShadow = true;
  return m;
}

export {
  createBasketballHoop, createCrates, createDrum, createGazebo, createJeepney,
  createLaundryLine, createTirePlanter, createTrashBin, createTricycle, createWoodenBench,
  type JeepneyPalette,
} from './barangay-props';
