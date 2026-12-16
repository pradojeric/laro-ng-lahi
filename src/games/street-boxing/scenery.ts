import * as THREE from 'three';
import { getGroundTexture } from '../../core/textures';
import { CharacterRig, type CharacterLook } from '../../entities/character';
import {
  createAmbientMotes,
  createBanderitas,
  createPalmTree,
  createStreetLamp,
  createUtilityPole,
  createUtilityWire,
  updateBanderitas,
  type AmbientMotesHandle,
} from '../../entities/ambient';
import {
  createHouse,
  createJeepney,
  createSariSariStore,
  createTree,
  createWoodenBench,
} from '../../entities/props';
import { buildRing } from './ring';

export interface StreetBoxingScenery {
  frame(camera: THREE.Camera, player: THREE.Vector3, opponent: THREE.Vector3): void;
  cheer(intensity?: number): void;
  update(dt: number, elapsed: number): void;
}

interface Spectator {
  rig: CharacterRig;
  baseY: number;
  phase: number;
  x: number;
  z: number;
  facing: number;
}

const SPECTATOR_LOOKS: CharacterLook[] = [
  { shirt: 0xe63946, shorts: 0x2c3e50, hairStyle: 'spiky' },
  { shirt: 0x2ec4b6, shorts: 0x4a3f35, hairStyle: 'bob' },
  { shirt: 0xffbe0b, shorts: 0x1d3557, hairStyle: 'parted', accessory: 'headband', accent: 0xe63946 },
  { shirt: 0x3d8bff, shorts: 0x34495e, hairStyle: 'spiky' },
  { shirt: 0x9b5de5, shorts: 0x2b2d42, hairStyle: 'bob' },
  { shirt: 0xf4a261, shorts: 0x264653, hairStyle: 'parted' },
  { shirt: 0x52b788, shorts: 0x3d342f, hairStyle: 'spiky' },
  { shirt: 0xe76f51, shorts: 0x2f3e46, hairStyle: 'bob' },
];

export function buildStreetBoxingScenery(scene: THREE.Scene): StreetBoxingScenery {
  const occluders: THREE.Object3D[] = [];
  const banderitas: THREE.Group[] = [];
  const spectators: Spectator[] = [];

  buildRing(scene, occluders);

  const place = (obj: THREE.Object3D, x: number, z: number, rotY = 0): void => {
    obj.position.set(x, 0, z);
    obj.rotation.y = rotY;
    scene.add(obj);
    occluders.push(obj);
  };

  // Raised concrete sidewalks flanking the barangay street
  const { map: concMap, bumpMap: concBump } = getGroundTexture('concrete', 5);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd8cbb6,
    map: concMap,
    bumpMap: concBump,
    bumpScale: 0.03,
    roughness: 0.92,
  });
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.14, 22), sidewalkMat);
    walk.position.set(side * 9.8, 0.07, 0);
    walk.receiveShadow = true;
    scene.add(walk);
  }

  // Barangay neighborhood backdrop
  place(createSariSariStore(5.2, 4.0, { lit: true, awningColor: 0xd62828 }), -10.8, -5.8, Math.PI / 2);
  place(createHouse(5.6, 4.4, 0xf2c6a0, 0x8f3b2b, { stories: 2, litWindows: true, awningColor: 0x2a9d8f }), -11.2, 2.2, Math.PI / 2);
  place(createHouse(5.4, 4.2, 0xe8d5b5, 0x3f6f8f, { stories: 1, litWindows: true }), -2.5, -11.2, 0);
  place(createHouse(5.2, 4.2, 0xf4dc9c, 0xa84c35, { stories: 2, litWindows: true, awningColor: 0xff9f1c }), 4.6, -11.0, 0);
  place(createJeepney(5.6, 2.2), 8.8, -6.5, -Math.PI * 0.42);

  // Trees & palms framing the street
  place(createTree(1.05), -8.6, -9.8, 0);
  place(createPalmTree(1.1), 10.2, -10.2, 0.4);
  place(createTree(0.95), -9.2, 8.8, 0);
  place(createPalmTree(1.0), 10.6, 6.2, 1.2);

  // Ringside wooden benches
  place(createWoodenBench(), -7.6, -2.0, Math.PI / 2);
  place(createWoodenBench(), -7.6, 2.0, Math.PI / 2);
  place(createWoodenBench(), 0, -7.2, 0);

  // Street lamps & utility poles with fiesta banderitas overhead
  place(createStreetLamp({ lit: true, height: 5.4 }), -7.4, -6.8, Math.PI / 4);
  place(createStreetLamp({ lit: true, height: 5.4 }), 7.4, -6.8, -Math.PI / 4);
  place(createUtilityPole(7.4), -8.2, 6.4, 0);
  place(createUtilityPole(7.4), -8.2, -9.2, 0);
  scene.add(createUtilityWire({ x: -8.2, y: 6.4, z: 6.4 }, { x: -8.2, y: 6.4, z: -9.2 }));

  const b1 = createBanderitas({ x: -7.4, z: -6.4 }, { x: 7.4, z: -6.4 }, 4.6, 0.55);
  const b2 = createBanderitas({ x: -7.8, z: 0.4 }, { x: 7.4, z: -4.2 }, 4.8, 0.65);
  scene.add(b1, b2);
  banderitas.push(b1, b2);

  place(createHouse(5.2, 4.2, 0xf3cc93, 0x385a78, { stories: 2, litWindows: true }), 10.8, 1, -Math.PI / 2);
  place(createSariSariStore(5.2, 4, { lit: true, awningColor: 0x298675 }), 2, 11, Math.PI);

  for (let i = 0; i < 20; i++) {
    const angle = Math.floor(i / 5) * Math.PI / 2;
    const offset = (i % 5 - 2) * 2.1;
    const radius = 6.15 + (i % 2) * 0.3;
    const x = Math.sin(angle) * radius + Math.cos(angle) * offset;
    const z = Math.cos(angle) * radius - Math.sin(angle) * offset;
    const facing = Math.atan2(-x, -z);
    const rig = new CharacterRig(SPECTATOR_LOOKS[i % SPECTATOR_LOOKS.length]);
    rig.group.position.set(x, 0, z);
    rig.group.rotation.y = facing;
    scene.add(rig.group);
    occluders.push(rig.group);
    spectators.push({ rig, baseY: 0, phase: i * 0.9, x, z, facing });
  }

  const motes: AmbientMotesHandle = createAmbientMotes(14, 'dust', 32);
  scene.add(motes.group);

  let cheerTimer = 0;

  // Fade only the camera-facing side. Use the actual eased camera, including replay cuts.
  const layers = occluders.map(root => {
    const materials = new Set<THREE.Material>();
    root.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(child.material) ? child.material : [child.material]) materials.add(m);
    });
    const originals = [...materials].map(m => ({ m, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite }));
    return { root, originals, last: 1 };
  });
  const direction = new THREE.Vector3();
  return {
    frame(camera, player, opponent) {
      camera.getWorldDirection(direction);
      direction.y = 0;
      direction.normalize();
      const back = Math.max(direction.dot(player), direction.dot(opponent));
      for (const layer of layers) {
        const depth = direction.dot(layer.root.position) - back;
        const alpha = THREE.MathUtils.smoothstep(depth, -0.8, 0.1);
        if (alpha === layer.last) continue;
        layer.last = alpha;
        layer.root.visible = alpha > 0;
        for (const { m, opacity, transparent, depthWrite } of layer.originals) {
          m.transparent = transparent || alpha < 1;
          m.depthWrite = depthWrite && alpha === 1;
          m.opacity = opacity * alpha;
        }
      }
    },
    cheer(intensity = 1): void {
      cheerTimer = Math.max(cheerTimer, 0.65 + intensity * 0.55);
    },
    update(dt: number, elapsed: number): void {
      cheerTimer = Math.max(0, cheerTimer - dt);
      for (const b of banderitas) updateBanderitas(b, elapsed);
      motes.update(dt);

      const excited = cheerTimer > 0;
      for (const s of spectators) {
        const speed = excited ? 11 : 3.2;
        const amp = excited ? 0.14 : 0.025;
        const hop = Math.max(0, Math.sin(elapsed * speed + s.phase)) * amp;
        s.rig.setExpression(excited ? 'joy' : 'happy');
        s.rig.place({ x: s.x, z: s.z }, dt, s.facing + Math.sin(elapsed * 1.4 + s.phase) * 0.08);
        s.rig.group.position.y = s.baseY + hop;
      }
    },
  };
}
