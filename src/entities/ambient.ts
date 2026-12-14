import * as THREE from 'three';
import type { Vec2 } from '../core/types';
import { getSurfaceTexture } from '../core/textures';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AmbientMotesHandle {
  group: THREE.Points;
  update(dt: number): void;
}

interface SwayFlagRef {
  mesh: THREE.Mesh;
  phase: number;
}

const FIESTA_COLORS = [0xe63946, 0xffbe0b, 0x2a6fdb, 0x2a9d8f, 0xf77f00, 0xe04f8a];

let sharedPennantGeo: THREE.BufferGeometry | null = null;
let sharedMoteTexture: THREE.CanvasTexture | null = null;

function getPennantGeometry(): THREE.BufferGeometry {
  if (sharedPennantGeo) return sharedPennantGeo;
  const geo = new THREE.BufferGeometry();
  // Triangle hanging down from top edge along X, tip at -Y
  const verts = new Float32Array([
    -0.18, 0, 0,
    0.18, 0, 0,
    0, -0.4, 0,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  sharedPennantGeo = geo;
  return geo;
}

function getMoteTexture(): THREE.CanvasTexture {
  if (sharedMoteTexture) return sharedMoteTexture;
  if (typeof document === 'undefined') {
    sharedMoteTexture = new THREE.CanvasTexture(null as unknown as HTMLCanvasElement);
    return sharedMoteTexture;
  }
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.38, 'rgba(255,252,230,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedMoteTexture = tex;
  return tex;
}

function stdMat(color: number, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...extra });
}

/** Colorful Filipino fiesta pennant string between two ground points. */
export function createBanderitas(a: Vec2, b: Vec2, height = 5.2, sag = 0.75): THREE.Group {
  const group = new THREE.Group();
  const start = new THREE.Vector3(a.x, height, a.z);
  const end = new THREE.Vector3(b.x, height, b.z);
  const mid = start.clone().lerp(end, 0.5);
  mid.y -= sag * 2; // Quadratic Bezier midpoint drops by half the control-point offset

  const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
  const rope = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 16, 0.022, 4, false),
    stdMat(0xebe3d0, { roughness: 0.95 }),
  );
  group.add(rope);

  const span = Math.hypot(b.x - a.x, b.z - a.z);
  const count = Math.max(6, Math.min(28, Math.floor(span / 0.55)));
  const flagGeo = getPennantGeometry();
  const flagMats = FIESTA_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72, side: THREE.DoubleSide }),
  );

  const yaw = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
  const swayFlags: SwayFlagRef[] = [];

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const pos = curve.getPoint(t);
    const flag = new THREE.Mesh(flagGeo, flagMats[i % flagMats.length]);
    flag.position.copy(pos);
    flag.rotation.y = yaw;
    flag.castShadow = false;
    group.add(flag);
    swayFlags.push({ mesh: flag, phase: i * 0.55 + t * 2.1 });
  }

  group.userData.swayFlags = swayFlags;
  group.userData.update = (time: number) => updateBanderitas(group, time);
  return group;
}

/** Gently sways a banderitas string created by createBanderitas. */
export function updateBanderitas(group: THREE.Group, time: number): void {
  const flags = group.userData.swayFlags as SwayFlagRef[] | undefined;
  if (!flags) return;
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    f.mesh.rotation.x = Math.sin(time * 2.4 + f.phase) * 0.22;
  }
}

/** Curved galvanized neighborhood street lamp with optional warm dusk glow. */
export function createStreetLamp(options: { lit?: boolean; height?: number } = {}): THREE.Group {
  const { lit = false, height = 5.6 } = options;
  const group = new THREE.Group();
  const metalMat = stdMat(0x7c8791, { roughness: 0.45, metalness: 0.5 });

  // Concrete base plinth
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.28, 0.48, 8), stdMat(0x9a968e, { roughness: 0.95 }));
  base.position.y = 0.24;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // Main pole
  const poleH = height - 0.62;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, poleH, 8), metalMat);
  pole.position.y = 0.48 + poleH / 2;
  pole.castShadow = true;
  group.add(pole);

  // Curved gooseneck arm extending toward +z
  const armCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, height - 0.4, 0),
    new THREE.Vector3(0, height + 0.36, 0.42),
    new THREE.Vector3(0, height + 0.1, 1.08),
  );
  const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 10, 0.05, 6, false), metalMat);
  arm.castShadow = true;
  group.add(arm);

  // Lamp hood
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.24, 8), stdMat(0x45505a, { roughness: 0.5, metalness: 0.4 }));
  hood.position.set(0, height + 0.08, 1.12);
  hood.castShadow = true;
  group.add(hood);

  // Bulb
  const bulbMat = lit
    ? new THREE.MeshStandardMaterial({
        color: 0xfff3cc,
        emissive: 0xffc85c,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      })
    : new THREE.MeshStandardMaterial({ color: 0xe6eef2, roughness: 0.4 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), bulbMat);
  bulb.position.set(0, height - 0.05, 1.12);
  group.add(bulb);

  if (lit) {
    const light = new THREE.PointLight(0xffcb74, 6.0, 15, 1.5);
    light.position.set(0, height - 0.28, 1.12);
    group.add(light);
  }

  return group;
}

/** Concrete/wood Meralco-style utility pole with crossarms, insulators, and transformer drum. */
export function createUtilityPole(height = 7.6): THREE.Group {
  const group = new THREE.Group();
  const { map: woodMap, bumpMap: woodBump } = getSurfaceTexture('wood', 0x6f543b);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x9c968b,
    roughness: 0.92,
    flatShading: true,
  });
  const armMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: woodMap,
    bumpMap: woodBump,
    bumpScale: 0.02,
    roughness: 0.85,
  });
  const insulatorMat = stdMat(0x52889c, { roughness: 0.3, metalness: 0.1 });

  // Tapered main pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.21, height, 8), poleMat);
  pole.position.y = height / 2;
  pole.castShadow = true;
  pole.receiveShadow = true;
  group.add(pole);

  // Base concrete collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.42, 8), stdMat(0x88837b));
  collar.position.y = 0.21;
  collar.receiveShadow = true;
  group.add(collar);

  const insulators: Vec3[] = [];
  const arms = [
    { y: height - 0.4, width: 2.0, offsets: [-0.85, 0, 0.85] },
    { y: height - 0.8, width: 1.6, offsets: [-0.65, 0.65] },
  ];

  for (const cfg of arms) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(cfg.width, 0.13, 0.13), armMat);
    cross.position.set(0, cfg.y, 0.1);
    cross.castShadow = true;
    group.add(cross);

    for (const ox of cfg.offsets) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.16, 6), insulatorMat);
      ins.position.set(ox, cfg.y + 0.14, 0.1);
      group.add(ins);
      insulators.push({ x: ox, y: cfg.y + 0.22, z: 0.1 });
    }
  }

  // Pole-mounted transformer drum
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.74, 10), stdMat(0x5f6b75, { roughness: 0.55, metalness: 0.35 }));
  drum.position.set(-0.34, height - 1.85, 0);
  drum.castShadow = true;
  group.add(drum);

  group.userData.insulators = insulators;
  return group;
}

/** Sagged overhead utility cable between two 3D points. */
export function createUtilityWire(a: Vec3, b: Vec3, sag = 0.45): THREE.Mesh {
  const start = new THREE.Vector3(a.x, a.y, a.z);
  const end = new THREE.Vector3(b.x, b.y, b.z);
  const mid = start.clone().lerp(end, 0.5);
  mid.y -= sag * 2;
  const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
  return new THREE.Mesh(
    new THREE.TubeGeometry(curve, 14, 0.018, 4, false),
    stdMat(0x23262e, { roughness: 0.8 }),
  );
}

/** Terracotta potted tropical plant for porches, stoops, and plaza edges. */
export function createPottedPlant(variant: 'bougainvillea' | 'gumamela' | 'fern' = 'bougainvillea'): THREE.Group {
  const group = new THREE.Group();
  const potMat = stdMat(0xc4633e, { roughness: 0.85 });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.44, 9), potMat);
  pot.position.y = 0.22;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.29, 0.08, 9), potMat);
  rim.position.y = 0.44;
  rim.castShadow = true;
  group.add(rim);

  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.035, 8), stdMat(0x4a3525));
  soil.position.y = 0.43;
  group.add(soil);

  if (variant === 'fern') {
    const darkGreen = stdMat(0x367d3b);
    const brightGreen = stdMat(0x52a84a);
    const frondGeo = new THREE.BoxGeometry(0.14, 0.03, 0.6);
    const count = 9;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const tier = i % 2;
      const pivot = new THREE.Group();
      pivot.position.y = 0.48 + tier * 0.1;
      pivot.rotation.y = angle;
      const leaf = new THREE.Mesh(frondGeo, tier === 0 ? darkGreen : brightGreen);
      leaf.position.set(0, 0.16, 0.28);
      leaf.rotation.x = tier === 0 ? -0.32 : -0.68;
      leaf.castShadow = true;
      pivot.add(leaf);
      group.add(pivot);
    }
  } else {
    const leafMat = stdMat(variant === 'bougainvillea' ? 0x3b7a37 : 0x458b3d);
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.37, 0), leafMat);
    bush.position.set(0, 0.7, 0);
    bush.scale.set(1.05, 0.92, 1.05);
    bush.castShadow = true;
    group.add(bush);

    const upper = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), stdMat(0x4d9944));
    upper.position.set(0.07, 0.96, -0.05);
    upper.castShadow = true;
    group.add(upper);

    const bloomColors = variant === 'bougainvillea' ? [0xd92b7a, 0xf25c9b] : [0xe63946, 0xff6b57];
    const bloomMats = bloomColors.map((c) => stdMat(c, { roughness: 0.7 }));
    const bloomGeo = new THREE.IcosahedronGeometry(variant === 'bougainvillea' ? 0.088 : 0.098, 0);
    const offsets: [number, number, number][] = [
      [0.28, 0.82, 0.16],
      [-0.26, 0.77, 0.18],
      [0.06, 1.1, 0.12],
      [-0.16, 0.98, -0.17],
      [0.23, 0.64, -0.2],
      [-0.02, 0.86, 0.3],
      [0.18, 1.04, -0.09],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const [ox, oy, oz] = offsets[i];
      const blossom = new THREE.Mesh(bloomGeo, bloomMats[i % bloomMats.length]);
      blossom.position.set(ox, oy, oz);
      group.add(blossom);
    }
  }

  return group;
}

/** Curved ringed tropical coconut palm tree with arched fronds. */
export function createPalmTree(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const { map: barkMap, bumpMap: barkBump } = getSurfaceTexture('bark', 0x826245);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: barkMap,
    bumpMap: barkBump,
    bumpScale: 0.04,
    roughness: 0.92,
    flatShading: true,
  });

  // Ringed gently curving trunk (8 stacked tapered segments, ~5.6 tall)
  const segments = 8;
  const segH = 0.72;
  let curX = 0;
  let curY = 0;
  let tilt = 0.05;

  for (let i = 0; i < segments; i++) {
    const rBot = 0.28 - i * 0.019;
    const rTop = 0.26 - i * 0.019;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segH + 0.05, 7), trunkMat);
    seg.position.set(curX + Math.sin(tilt) * segH * 0.5, curY + Math.cos(tilt) * segH * 0.5, 0);
    seg.rotation.z = -tilt;
    seg.castShadow = true;
    seg.receiveShadow = true;
    group.add(seg);

    curX += Math.sin(tilt) * segH;
    curY += Math.cos(tilt) * segH;
    tilt += 0.026;
  }

  // Crown cluster
  const crown = new THREE.Group();
  crown.position.set(curX, curY, 0);
  group.add(crown);

  // 3 coconuts tucked under the fronds
  const coconutMat = stdMat(0x6b4423, { roughness: 0.8 });
  const coconutGeo = new THREE.DodecahedronGeometry(0.17, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const nut = new THREE.Mesh(coconutGeo, coconutMat);
    nut.position.set(Math.cos(a) * 0.2, -0.18, Math.sin(a) * 0.2);
    nut.castShadow = true;
    crown.add(nut);
  }

  // Arched tropical fronds (8 radiating leaves, each 3 angled segments)
  const frondMats = [stdMat(0x3f8a36, { roughness: 0.78 }), stdMat(0x52a341, { roughness: 0.78 })];
  const seg1Geo = new THREE.BoxGeometry(0.38, 0.06, 1.05);
  const seg2Geo = new THREE.BoxGeometry(0.5, 0.055, 1.15);
  const seg3Geo = new THREE.BoxGeometry(0.28, 0.045, 0.95);

  const frondCount = 8;
  for (let i = 0; i < frondCount; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.12;
    pivot.rotation.x = i % 2 === 0 ? -0.22 : -0.42;

    const mat = frondMats[i % frondMats.length];

    const s1 = new THREE.Mesh(seg1Geo, mat);
    s1.position.set(0, 0.1, 0.52);
    s1.rotation.x = -0.18;
    s1.castShadow = true;
    pivot.add(s1);

    const s2 = new THREE.Mesh(seg2Geo, mat);
    s2.position.set(0, 0.07, 1.48);
    s2.rotation.x = 0.28;
    s2.castShadow = true;
    pivot.add(s2);

    const s3 = new THREE.Mesh(seg3Geo, mat);
    s3.position.set(0, -0.33, 2.36);
    s3.rotation.x = 0.68;
    s3.castShadow = true;
    pivot.add(s3);

    crown.add(pivot);
  }

  group.scale.setScalar(scale);
  return group;
}

/** Gentle drifting golden dust motes or glowing twilight fireflies. */
export function createAmbientMotes(
  bounds: number,
  mode: 'dust' | 'fireflies',
  count = mode === 'fireflies' ? 42 : 55,
): AmbientMotesHandle {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);

  const minY = mode === 'fireflies' ? 0.5 : 0.4;
  const maxY = mode === 'fireflies' ? 4.5 : 6.2;

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() * 2 - 1) * bounds;
    positions[i * 3 + 1] = minY + Math.random() * (maxY - minY);
    positions[i * 3 + 2] = (Math.random() * 2 - 1) * bounds;
    phases[i] = Math.random() * Math.PI * 2;
    speeds[i] = 0.6 + Math.random() * 0.9;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const baseOpacity = mode === 'fireflies' ? 0.85 : 0.48;
  // Orthographic camera: sizeAttenuation false uses screen pixels.
  const mat = new THREE.PointsMaterial({
    color: mode === 'fireflies' ? 0xdcff6e : 0xfff0c2,
    size: mode === 'fireflies' ? 11 : 7,
    map: getMoteTexture(),
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: false,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  let elapsed = 0;

  return {
    group: points,
    update(dt: number): void {
      elapsed += dt;
      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const driftX = mode === 'dust' ? 0.22 : 0.0;
      const driftY = mode === 'dust' ? 0.1 : 0.0;

      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        const p = phases[i];
        const s = speeds[i];

        if (mode === 'fireflies') {
          arr[idx] += Math.sin(elapsed * 0.9 * s + p) * dt * 0.45;
          arr[idx + 1] += Math.cos(elapsed * 1.3 * s + p * 1.7) * dt * 0.28;
          arr[idx + 2] += Math.cos(elapsed * 0.8 * s + p * 0.6) * dt * 0.45;
        } else {
          arr[idx] += (driftX + Math.sin(elapsed * 0.5 * s + p) * 0.14) * dt;
          arr[idx + 1] += (driftY + Math.cos(elapsed * 0.7 * s + p) * 0.08) * dt;
          arr[idx + 2] += Math.cos(elapsed * 0.45 * s + p) * 0.12 * dt;
        }

        if (arr[idx] > bounds) arr[idx] = -bounds;
        if (arr[idx] < -bounds) arr[idx] = bounds;
        if (arr[idx + 2] > bounds) arr[idx + 2] = -bounds;
        if (arr[idx + 2] < -bounds) arr[idx + 2] = bounds;
        if (arr[idx + 1] > maxY) arr[idx + 1] = minY;
        if (arr[idx + 1] < minY) arr[idx + 1] = maxY;
      }

      if (mode === 'fireflies') {
        mat.opacity = 0.62 + Math.sin(elapsed * 2.8) * 0.26;
      }
      posAttr.needsUpdate = true;
    },
  };
}
