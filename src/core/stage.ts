import * as THREE from 'three';
import { getGroundTexture, type GroundTextureKind } from './textures';

export type StageMood = 'afternoon' | 'golden-hour' | 'dusk' | 'bright-midday';

export interface StageOptions {
  /** Half-extent of the playable area; sizes the ground and shadow camera. */
  size: number;
  groundColor: number;
  sky?: number;
  mood?: StageMood;
  groundTexture?: GroundTextureKind;
  groundRepeat?: number;
  fog?: boolean;
}

interface MoodPreset {
  defaultSky: number;
  fogColor: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  fillColor: number;
  fillIntensity: number;
  fillPos: [number, number, number];
  fogNearScale: number;
  fogFarScale: number;
}

const MOOD_PRESETS: Record<StageMood, MoodPreset> = {
  'bright-midday': {
    defaultSky: 0x9cd8f5,
    fogColor: 0xc2e6f7,
    hemiSky: 0xe6f4ff,
    hemiGround: 0x6f745c,
    hemiIntensity: 1.45,
    sunColor: 0xfffaf0,
    sunIntensity: 2.35,
    sunPos: [10, 28, 8],
    fillColor: 0xaad4ff,
    fillIntensity: 0.45,
    fillPos: [-16, 12, -14],
    fogNearScale: 1.35,
    fogFarScale: 3.8,
  },
  afternoon: {
    defaultSky: 0xbfe3f2,
    fogColor: 0xd6e8ee,
    hemiSky: 0xfff2d6,
    hemiGround: 0x7a6445,
    hemiIntensity: 1.35,
    sunColor: 0xffebc7,
    sunIntensity: 2.15,
    sunPos: [15, 22, 10],
    fillColor: 0xffd5a6,
    fillIntensity: 0.5,
    fillPos: [-16, 10, -12],
    fogNearScale: 1.25,
    fogFarScale: 3.5,
  },
  'golden-hour': {
    defaultSky: 0xf0b887,
    fogColor: 0xedc098,
    hemiSky: 0xffc694,
    hemiGround: 0x6b5270,
    hemiIntensity: 1.2,
    sunColor: 0xffa654,
    sunIntensity: 2.4,
    sunPos: [24, 12, 13],
    fillColor: 0xc494c7,
    fillIntensity: 0.55,
    fillPos: [-18, 9, -14],
    fogNearScale: 1.05,
    fogFarScale: 3.0,
  },
  dusk: {
    defaultSky: 0x26294a,
    fogColor: 0x2d2e52,
    hemiSky: 0x6c79b5,
    hemiGround: 0x2d2538,
    hemiIntensity: 0.9,
    sunColor: 0x9db8e8,
    sunIntensity: 1.15,
    sunPos: [-12, 20, 14],
    fillColor: 0xff8a5b,
    fillIntensity: 0.65,
    fillPos: [22, 7, -14],
    fogNearScale: 1.0,
    fogFarScale: 2.8,
  },
};

const GROUND_ROUGHNESS: Record<GroundTextureKind, number> = {
  asphalt: 0.9,
  concrete: 0.9,
  plaza: 0.86,
  earth: 0.96,
  grass: 0.95,
  court: 0.85,
};

/** A stylized diorama scene with mood lighting, subtle atmospheric fog, and a textured ground plane. */
export function createStage({
  size,
  groundColor,
  sky,
  mood = 'afternoon',
  groundTexture = 'concrete',
  groundRepeat,
  fog = true,
}: StageOptions): THREE.Scene {
  const preset = MOOD_PRESETS[mood];
  const scene = new THREE.Scene();
  const skyColor = sky ?? preset.defaultSky;
  scene.background = new THREE.Color(skyColor);

  if (fog) {
    const fogColor = sky !== undefined ? sky : preset.fogColor;
    // Isometric camera sits ~34.6 units from focus; keep the playfield crisp while softening far edges.
    const near = Math.max(46, 36 + size * preset.fogNearScale);
    const far = Math.max(105, 58 + size * preset.fogFarScale);
    scene.fog = new THREE.Fog(fogColor, near, far);
  }

  scene.add(new THREE.HemisphereLight(preset.hemiSky, preset.hemiGround, preset.hemiIntensity));

  const sun = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity);
  const sunScale = Math.max(1, size / 18);
  sun.position.set(preset.sunPos[0] * sunScale, preset.sunPos[1] * sunScale, preset.sunPos[2] * sunScale);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  const extent = size * 1.4;
  cam.left = -extent;
  cam.right = extent;
  cam.top = extent;
  cam.bottom = -extent;
  cam.near = 1;
  cam.far = Math.max(90, Math.hypot(sun.position.x, sun.position.y, sun.position.z) + extent * 2);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const fill = new THREE.DirectionalLight(preset.fillColor, preset.fillIntensity);
  fill.position.set(preset.fillPos[0], preset.fillPos[1], preset.fillPos[2]);
  scene.add(fill);

  const repeat = groundRepeat ?? Math.max(12, Math.round(size * 2.5));
  const { map, bumpMap } = getGroundTexture(groundTexture, repeat);

  const ground = new THREE.Mesh(
    // Large enough that the isometric view never shows past the edge.
    new THREE.PlaneGeometry(size * 10, size * 10),
    new THREE.MeshStandardMaterial({
      color: groundColor,
      map,
      bumpMap,
      bumpScale: 0.04,
      roughness: GROUND_ROUGHNESS[groundTexture],
      metalness: 0,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  return scene;
}
