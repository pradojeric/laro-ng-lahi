import * as THREE from 'three';
import type { Vec2 } from '../core/types';
import { boxMesh, cylinderMesh, flatMaterial, surfaceMaterial, type SurfaceKind } from './props';

export interface JeepneyPalette {
  body?: number;
  roof?: number;
  primary?: number;
  accent?: number;
}

function at<T extends THREE.Object3D>(obj: T, x: number, y: number, z: number): T {
  obj.position.set(x, y, z);
  return obj;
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

/** Iconic colorful Filipino passenger jeepney, long along x, hood toward +x. */
export function createJeepney(len: number, wid: number, palette: JeepneyPalette = {}): THREE.Group {
  const g = new THREE.Group();
  const bodyCol = palette.body ?? 0xe2e6ea;
  const roofCol = palette.roof ?? 0x2a5db0;
  const primary = palette.primary ?? 0xe63946;
  const accent = palette.accent ?? 0xffc300;
  const chromeMat = flatMaterial(0xdde3e8, { metalness: 0.7, roughness: 0.25 });

  const cabinLen = len * 0.72;
  const hoodLen = len * 0.28;
  const cabinX = -len * 0.14;
  const hoodX = len * 0.36;
  const frontX = len / 2;

  g.add(
    at(boxMesh(cabinLen, 1.06, wid, bodyCol), cabinX, 1.15, 0),
    at(boxMesh(cabinLen + 0.22, 0.15, wid * 1.06, roofCol), cabinX, 2.495, 0),
    at(boxMesh(cabinLen + 0.02, 0.18, wid + 0.02, primary), cabinX, 1.08, 0),
    at(boxMesh(cabinLen + 0.02, 0.11, wid + 0.02, accent), cabinX, 1.3, 0),
  );
  for (let i = -2; i <= 2; i++) {
    const dx = cabinX + (i * cabinLen) / 6;
    for (const sz of [-1, 1]) {
      const diamond = boxMesh(0.22, 0.22, 0.03, i % 2 === 0 ? accent : roofCol);
      diamond.position.set(dx, 0.88, sz * (wid / 2 + 0.015));
      diamond.rotation.z = Math.PI / 4;
      g.add(diamond);
    }
  }

  // Open passenger side windows with pillars + interior benches.
  for (const px of [cabinX - cabinLen / 2 + 0.09, cabinX - cabinLen * 0.16, cabinX + cabinLen * 0.16, cabinX + cabinLen / 2 - 0.09]) {
    for (const sz of [-1, 1]) {
      g.add(at(boxMesh(0.1, 0.76, 0.08, bodyCol), px, 2.04, sz * (wid / 2 - 0.045)));
    }
  }
  for (const sz of [-1, 1]) {
    g.add(at(boxMesh(cabinLen - 0.24, 0.15, 0.34, 0x8c3b2b), cabinX, 1.02, sz * (wid / 2 - 0.22)));
  }

  // Windshield, sun visor, sculpted hood, chrome horse/crest ornament, grille & headlights.
  const wsX = cabinX + cabinLen / 2;
  const visor = boxMesh(0.36, 0.06, wid * 0.96, primary);
  visor.position.set(wsX + 0.15, 2.42, 0);
  visor.rotation.z = -0.25;
  g.add(
    at(boxMesh(0.07, 0.68, wid * 0.88, 0x263442), wsX, 2.02, 0),
    visor,
    at(boxMesh(hoodLen, 0.86, wid * 0.86, bodyCol), hoodX, 1.12, 0),
    at(boxMesh(hoodLen * 0.85, 0.11, wid * 0.42, primary), hoodX, 1.59, 0),
    at(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 0.07), chromeMat), frontX - 0.14, 1.74, 0),
  );
  for (let i = 0; i < 4; i++) {
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, wid * 0.56), chromeMat), frontX + 0.01, 0.88 + i * 0.13, 0));
  }
  for (const sz of [-1, 1]) {
    const lamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.09, 10),
      flatMaterial(0xfff4c2, { emissive: 0xffe082, emissiveIntensity: 0.7 }),
    );
    lamp.rotation.z = Math.PI / 2;
    g.add(at(lamp, frontX + 0.02, 1.22, sz * (wid * 0.33)));
  }
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, wid * 1.04), chromeMat);
  bumper.castShadow = true;
  g.add(at(bumper, frontX + 0.08, 0.62, 0));

  // Chrome roof rack rails, rear step & taillights.
  for (const sz of [-1, 1]) {
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(cabinLen * 0.76, 0.05, 0.05), chromeMat), cabinX, 2.74, sz * (wid * 0.42)));
  }
  for (const rx of [cabinX - cabinLen * 0.36, cabinX, cabinX + cabinLen * 0.36]) {
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, wid * 0.86), chromeMat), rx, 2.74, 0));
    for (const sz of [-1, 1]) {
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.05), chromeMat), rx, 2.65, sz * (wid * 0.42)));
    }
  }
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, wid * 0.64), chromeMat), -len / 2 - 0.12, 0.5, 0));
  for (const sz of [-1, 1]) {
    g.add(at(boxMesh(0.06, 0.16, 0.18, 0xd62828), -len / 2 - 0.01, 0.98, sz * (wid * 0.36)));
  }

  // Detailed tires with chrome hubcaps & wheel-arch flares.
  for (const x of [-len * 0.3, len * 0.32]) {
    for (const sz of [-1, 1]) {
      const z = sz * (wid / 2);
      const wheel = cylinderMesh(0.44, 0.44, 0.28, 0x222222, 12);
      wheel.rotation.x = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.3, 10), chromeMat);
      hub.rotation.x = Math.PI / 2;
      g.add(at(wheel, x, 0.44, z), at(hub, x, 0.44, z), at(boxMesh(0.9, 0.1, 0.14, primary), x, 0.94, z));
    }
  }
  return g;
}

/** Classic Filipino tricycle: motorcycle (-z) paired with covered passenger sidecar (+z), facing +x. */
export function createTricycle(color = 0x2a7de1): THREE.Group {
  const g = new THREE.Group();
  const chrome = flatMaterial(0xdbe2e8, { metalness: 0.72, roughness: 0.25 });
  const tireMat = flatMaterial(0x202224, { roughness: 0.92 });

  const addWheel = (x: number, y: number, z: number, r = 0.4) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.18, 12), tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.48, r * 0.48, 0.2, 10), chrome);
    hub.rotation.x = Math.PI / 2;
    g.add(at(tire, x, y, z), at(hub, x, y, z));
  };

  // Motorcycle half (-z side).
  const mz = -0.64;
  addWheel(1.02, 0.4, mz);
  addWheel(-0.96, 0.4, mz);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 1.02, 8), chrome);
  fork.position.set(0.88, 0.88, mz);
  fork.rotation.z = 0.26;
  const headLamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.16, 10),
    flatMaterial(0xfff4c2, { emissive: 0xffe082, emissiveIntensity: 0.75 }),
  );
  headLamp.rotation.z = Math.PI / 2;
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.28, 8), chrome);
  exhaust.rotation.z = Math.PI / 2;
  g.add(
    at(boxMesh(1.64, 0.36, 0.32, 0x30343a), 0, 0.65, mz),
    at(boxMesh(0.65, 0.31, 0.38, color), 0.37, 1.02, mz),
    at(boxMesh(0.96, 0.22, 0.38, 0x242424), -0.48, 1.02, mz),
    fork,
    at(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.86), chrome), 0.68, 1.36, mz),
    at(headLamp, 1.02, 1.22, mz),
    at(exhaust, -0.5, 0.42, mz - 0.22),
  );
  for (const cx of [-0.52, 0.48]) {
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.98), chrome), cx, 0.5, -0.07));
  }

  // Passenger sidecar (+z side).
  const sz = 0.52;
  addWheel(-0.32, 0.37, sz + 0.6, 0.37);
  const nose = boxMesh(0.6, 0.62, 0.98, color);
  nose.position.set(1.08, 0.74, sz);
  nose.rotation.z = -0.32;
  g.add(
    at(boxMesh(2.02, 0.8, 1.04, color), -0.06, 0.82, sz),
    at(boxMesh(2.05, 0.14, 1.07, 0xffc300), -0.06, 0.8, sz),
    nose,
    at(boxMesh(0.66, 0.2, 0.86, 0x3b261b), -0.37, 0.74, sz),
    at(boxMesh(0.2, 0.74, 0.86, 0x3b261b), -0.74, 1.16, sz),
    at(boxMesh(0.07, 0.62, 0.94, 0x263544), 0.74, 1.5, sz),
    at(texBox(2.22, 0.1, 1.26, 'corrugated', color, { roughness: 0.65, metalness: 0.18 }), -0.03, 2.1, sz),
  );
  for (const px of [-0.96, 0.74]) {
    for (const pz of [sz - 0.47, sz + 0.47]) {
      g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.94, 6), chrome), px, 1.63, pz));
    }
  }
  return g;
}

/** Classic neighborhood wooden bangko bench. */
export function createWoodenBench(len = 2.0): THREE.Group {
  const g = new THREE.Group();
  const h = 0.52;
  for (const sz of [-0.12, 0.12]) {
    g.add(at(texBox(len, 0.07, 0.21, 'wood', 0x9c6b3c), 0, h, sz));
  }
  const legOffset = Math.max(0.3, len / 2 - 0.26);
  for (const lx of [-legOffset, legOffset]) {
    for (const sz of [-0.14, 0.14]) {
      const leg = texBox(0.085, h, 0.085, 'wood', 0x7a4f28);
      leg.position.set(lx, h / 2, sz);
      leg.rotation.x = sz > 0 ? -0.08 : 0.08;
      g.add(leg);
    }
    g.add(at(texBox(0.07, 0.07, 0.4, 'wood', 0x7a4f28), lx, h - 0.09, 0));
  }
  g.add(at(texBox(legOffset * 2, 0.065, 0.07, 'wood', 0x734924), 0, 0.18, 0));
  return g;
}

/** Barangay street basketball hoop (pole + plywood backboard + orange rim & net), facing +z. */
export function createBasketballHoop(): THREE.Group {
  const g = new THREE.Group();
  const arm = cylinderMesh(0.06, 0.07, 0.82, 0x5c646c, 8);
  arm.position.set(0, 3.82, 0.32);
  arm.rotation.x = Math.PI / 2 - 0.22;
  const boardZ = 0.68;
  const boardY = 3.88;
  g.add(
    at(texBox(0.72, 0.34, 0.72, 'hollowblock', 0xb6afa3), 0, 0.17, 0),
    at(cylinderMesh(0.085, 0.11, 3.95, 0x5c646c, 10), 0, 2.0, 0),
    arm,
    at(texBox(1.68, 1.12, 0.08, 'wood', 0xf0ebe0, { roughness: 0.82 }), 0, boardY, boardZ),
    // Red outer border & inner shooter's square.
    at(boxMesh(1.6, 0.06, 0.025, 0xd63c3c), 0, boardY + 0.5, boardZ + 0.045),
    at(boxMesh(1.6, 0.06, 0.025, 0xd63c3c), 0, boardY - 0.5, boardZ + 0.045),
    at(boxMesh(0.06, 1.04, 0.025, 0xd63c3c), -0.77, boardY, boardZ + 0.045),
    at(boxMesh(0.06, 1.04, 0.025, 0xd63c3c), 0.77, boardY, boardZ + 0.045),
    at(boxMesh(0.56, 0.05, 0.025, 0xd63c3c), 0, boardY + 0.08, boardZ + 0.045),
    at(boxMesh(0.56, 0.05, 0.025, 0xd63c3c), 0, boardY - 0.3, boardZ + 0.045),
    at(boxMesh(0.05, 0.44, 0.025, 0xd63c3c), -0.255, boardY - 0.11, boardZ + 0.045),
    at(boxMesh(0.05, 0.44, 0.025, 0xd63c3c), 0.255, boardY - 0.11, boardZ + 0.045),
  );

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.028, 8, 16),
    flatMaterial(0xf26419, { metalness: 0.35, roughness: 0.45 }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, boardY - 0.3, boardZ + 0.36);
  rim.castShadow = true;
  const net = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.15, 0.48, 10, 1, true),
    flatMaterial(0xf5f3ec, { side: THREE.DoubleSide, roughness: 0.95 }),
  );
  g.add(rim, at(net, 0, boardY - 0.55, boardZ + 0.36));
  return g;
}

/** Barangay clothesline stretched between a and b with colorful hanging shirts & shorts. */
export function createLaundryLine(a: Vec2, b: Vec2, height = 2.9): THREE.Group {
  const g = new THREE.Group();
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.max(0.5, Math.hypot(dx, dz));
  const angle = Math.atan2(dx, dz);

  for (const p of [a, b]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, height + 0.14, 7), surfaceMaterial('wood', 0x8b6239));
    pole.castShadow = true;
    pole.receiveShadow = true;
    g.add(at(pole, p.x, (height + 0.14) / 2, p.z));
  }

  const segments = Math.max(5, Math.min(9, Math.round(len * 1.4)));
  const sag = Math.min(0.32, len * 0.06);
  const colors = [0xe63946, 0xffca3a, 0x2a9d8f, 0xf8f5ee, 0x3b82f6, 0xf472b6, 0xff924c];
  const pointAt = (t: number) => new THREE.Vector3(a.x + dx * t, height - 4 * sag * t * (1 - t), a.z + dz * t);

  for (let i = 0; i < segments; i++) {
    const p0 = pointAt(i / segments);
    const p1 = pointAt((i + 1) / segments);
    const rope = cylinderMesh(0.015, 0.015, p0.distanceTo(p1), 0xd8cfc0, 5);
    rope.position.copy(p0).add(p1).multiplyScalar(0.5);
    rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    g.add(rope);
  }

  const clothesCount = Math.max(3, Math.min(7, Math.floor(len / 0.72)));
  for (let i = 0; i < clothesCount; i++) {
    const col = colors[i % colors.length];
    const garment = new THREE.Group();
    garment.position.copy(pointAt((i + 0.7) / (clothesCount + 0.4)));
    garment.rotation.y = angle + Math.PI / 2;
    if (i % 3 === 1) {
      garment.add(
        at(boxMesh(0.4, 0.19, 0.06, col), 0, -0.12, 0),
        at(boxMesh(0.17, 0.26, 0.06, col), -0.11, -0.31, 0),
        at(boxMesh(0.17, 0.26, 0.06, col), 0.11, -0.31, 0),
      );
    } else {
      garment.add(at(boxMesh(0.43, 0.54, 0.06, col), 0, -0.29, 0), at(boxMesh(0.66, 0.19, 0.06, col), 0, -0.13, 0));
    }
    garment.add(at(boxMesh(0.03, 0.07, 0.035, 0xd4a373), -0.14, 0.01, 0), at(boxMesh(0.03, 0.07, 0.035, 0xd4a373), 0.14, 0.01, 0));
    g.add(garment);
  }
  return g;
}

/** Slatted wooden crates with corner frames and a stacked soda crate. */
export function createCrates(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const h1 = 1.0;
  g.add(at(texBox(w - 0.08, h1 - 0.06, d - 0.08, 'wood', 0x734a26), 0, h1 / 2, 0));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(at(texBox(0.12, h1, 0.12, 'wood', 0x8a5a30), sx * (w / 2 - 0.06), h1 / 2, sz * (d / 2 - 0.06)));
    }
  }
  for (const sy of [0.2, 0.5, 0.8]) {
    g.add(
      at(texBox(w, 0.17, d + 0.02, 'wood', 0xa67342), 0, sy, 0),
      at(texBox(w + 0.02, 0.17, d, 'wood', 0x9c6b3c), 0, sy, 0),
    );
  }
  const top = new THREE.Group();
  const tw = w * 0.56;
  const td = d * 0.56;
  top.add(
    at(texBox(tw, 0.74, td, 'wood', 0xb57f4a), 0, 0.37, 0),
    at(texBox(tw + 0.03, 0.12, td + 0.03, 'wood', 0x8a5a30), 0, 0.1, 0),
    at(texBox(tw + 0.03, 0.12, td + 0.03, 'wood', 0x8a5a30), 0, 0.64, 0),
  );
  top.position.set(w * 0.12, h1, -d * 0.1);
  top.rotation.y = 0.22;
  g.add(top);

  const sodaX = -w * 0.22;
  const sodaZ = d * 0.16;
  g.add(at(boxMesh(Math.min(0.5, w * 0.42), 0.42, Math.min(0.42, d * 0.42), 0xd63c3c), sodaX, h1 + 0.21, sodaZ));
  for (const bx of [-0.1, 0.1]) {
    for (const bz of [-0.08, 0.08]) {
      g.add(at(cylinderMesh(0.04, 0.046, 0.15, 0x3b8c52, 6), sodaX + bx, h1 + 0.47, sodaZ + bz));
    }
  }
  return g;
}

/** Ribbed steel drum with chime rims, weathered stencil band, and lid bungs. */
export function createDrum(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const r = Math.min(w, d) / 2;
  const h = 1.3;
  g.add(
    at(cylinderMesh(r, r, h, 0x2f6fae, 14), 0, h / 2, 0),
    at(cylinderMesh(r + 0.006, r + 0.006, 0.3, 0xd8d2c5, 14), 0, h * 0.5, 0),
  );
  for (const y of [0.05, 0.42, 0.88, h - 0.05]) {
    g.add(at(cylinderMesh(r + 0.032, r + 0.032, 0.06, 0x245687, 14), 0, y, 0));
  }
  g.add(
    at(cylinderMesh(r - 0.03, r - 0.03, 0.035, 0x255380, 14), 0, h - 0.02, 0),
    at(cylinderMesh(0.055, 0.055, 0.045, 0x9aa2a8, 8), r * 0.42, h + 0.015, 0),
    at(cylinderMesh(0.032, 0.032, 0.045, 0x9aa2a8, 8), -r * 0.4, h + 0.015, 0.06),
  );
  return g;
}

/** Barangay street trash bin with painted band and rimmed opening. */
export function createTrashBin(): THREE.Group {
  const g = new THREE.Group();
  g.add(
    at(cylinderMesh(0.33, 0.28, 0.92, 0x3b7a57, 12), 0, 0.46, 0),
    at(cylinderMesh(0.35, 0.35, 0.07, 0x2a573e, 12), 0, 0.92, 0),
    at(cylinderMesh(0.32, 0.305, 0.18, 0xf2e9d8, 12), 0, 0.54, 0),
    at(cylinderMesh(0.26, 0.26, 0.03, 0x1e2226, 12), 0, 0.945, 0),
  );
  return g;
}

/** Painted rubber tire planter with soil and tropical santan/foliage cluster. */
export function createTirePlanter(color = 0xe85d75): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.18, 8, 14), flatMaterial(color, { roughness: 0.78 }));
  tire.rotation.x = Math.PI / 2;
  tire.scale.set(1, 1, 1.48);
  tire.position.y = 0.27;
  tire.castShadow = true;
  tire.receiveShadow = true;
  g.add(tire, at(cylinderMesh(0.38, 0.4, 0.46, 0x4a3525, 10), 0, 0.25, 0));

  for (const [lx, ly, lz, r, col] of [
    [0, 0.72, 0, 0.36, 0x3e8934],
    [-0.24, 0.62, 0.16, 0.26, 0x52a340],
    [0.24, 0.64, -0.14, 0.25, 0x4b993b],
    [0.04, 0.92, -0.06, 0.22, 0x5cb346],
  ] as [number, number, number, number, number][]) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), flatMaterial(col));
    puff.position.set(lx, ly, lz);
    puff.castShadow = true;
    g.add(puff);
  }
  g.add(
    at(boxMesh(0.11, 0.11, 0.11, 0xffca3a), -0.12, 0.94, 0.14),
    at(boxMesh(0.11, 0.11, 0.11, 0xff595e), 0.16, 0.88, 0.06),
    at(boxMesh(0.11, 0.11, 0.11, 0xffca3a), 0.03, 1.08, -0.12),
  );
  return g;
}

/** Barangay plaza octagonal covered gazebo / bandstand centerpiece. */
export function createGazebo(radius = 2.6): THREE.Group {
  const g = new THREE.Group();
  const baseH = 0.42;

  const lowerBase = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.28, radius + 0.34, 0.2, 8),
    surfaceMaterial('hollowblock', 0xc9c0b2, { roughness: 0.92 }),
  );
  lowerBase.receiveShadow = true;
  lowerBase.castShadow = true;
  const upperBase = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius + 0.05, 0.22, 8),
    surfaceMaterial('stucco', 0xe2d8c5, { roughness: 0.9 }),
  );
  upperBase.receiveShadow = true;
  upperBase.castShadow = true;
  g.add(at(lowerBase, 0, 0.1, 0), at(upperBase, 0, 0.31, 0));

  const colH = 2.68;
  const colR = radius - 0.22;
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const cx = Math.cos(angle) * colR;
    const cz = Math.sin(angle) * colR;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, colH, 8), surfaceMaterial('stucco', 0xf4ece0));
    col.castShadow = true;
    col.receiveShadow = true;
    g.add(
      at(col, cx, baseH + colH / 2, cz),
      at(boxMesh(0.28, 0.16, 0.28, 0xd2c8b8), cx, baseH + 0.08, cz),
      at(boxMesh(0.28, 0.12, 0.28, 0xb5523b), cx, baseH + colH - 0.05, cz),
    );
    if (i !== 1 && i !== 5) {
      const nextAngle = ((i + 1) * Math.PI) / 4 + Math.PI / 8;
      const nx = Math.cos(nextAngle) * colR;
      const nz = Math.sin(nextAngle) * colR;
      const segLen = Math.hypot(nx - cx, nz - cz);
      const yaw = Math.atan2(nx - cx, nz - cz);
      const rail = texBox(0.1, 0.72, segLen - 0.14, 'stucco', 0xe8dfd0);
      rail.position.set((cx + nx) / 2, baseH + 0.36, (cz + nz) / 2);
      rail.rotation.y = yaw;
      const cap = boxMesh(0.16, 0.08, segLen - 0.1, 0xb5523b);
      cap.position.set((cx + nx) / 2, baseH + 0.74, (cz + nz) / 2);
      cap.rotation.y = yaw;
      g.add(rail, cap);
    }
  }

  const eaveY = baseH + colH;
  const frieze = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.08, radius + 0.08, 0.24, 8), flatMaterial(0xf2e8d5));
  frieze.castShadow = true;
  const lowerRoof = new THREE.Mesh(
    new THREE.ConeGeometry(radius + 0.48, 1.22, 8),
    surfaceMaterial('corrugated', 0xb54b36, { roughness: 0.62, metalness: 0.18 }),
  );
  lowerRoof.castShadow = true;
  lowerRoof.receiveShadow = true;
  const cupolaRoof = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 0.36, 0.48, 8),
    surfaceMaterial('corrugated', 0x993d2b, { roughness: 0.62, metalness: 0.2 }),
  );
  cupolaRoof.castShadow = true;
  const lantern = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0),
    flatMaterial(0xffe799, { emissive: 0xffc845, emissiveIntensity: 1.15, roughness: 0.3 }),
  );
  g.add(
    at(frieze, 0, eaveY + 0.08, 0),
    at(lowerRoof, 0, eaveY + 0.72, 0),
    at(new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.26, radius * 0.28, 0.28, 8), flatMaterial(0xf5eedf)), 0, eaveY + 1.28, 0),
    at(cupolaRoof, 0, eaveY + 1.64, 0),
    at(cylinderMesh(0.035, 0.065, 0.26, 0xe8b931, 8), 0, eaveY + 1.96, 0),
    at(cylinderMesh(0.018, 0.018, 0.42, 0x3a3a3a, 6), 0, eaveY - 0.18, 0),
    at(lantern, 0, eaveY - 0.42, 0),
  );
  return g;
}
