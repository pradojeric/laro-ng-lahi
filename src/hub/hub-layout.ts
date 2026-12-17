import type { GameId, Vec2 } from '../core/types';
import type { Aabb } from '../entities/collision';
import type { CharacterLook } from '../entities/character';

/** Half-extent of the walkable barangay hub (72 x 72 units, ready for multiplayer gatherings). */
export const HUB_BOUNDS = 36;

export const HUB_SPAWN: Vec2 = { x: 0, z: 5.5 };

export const GAZEBO_CENTER: Vec2 = { x: 0, z: -1 };
export const GAZEBO_BOX: Aabb = { minX: -2.25, maxX: 2.25, minZ: -3.25, maxZ: 1.25 };

export interface HubGame {
  id: GameId;
  pos: Vec2;
  halfWidth: number;
  halfDepth: number;
}

/** The 8 game groups spread across themed barangay zones. */
export const HUB_GAMES: HubGame[] = [
  { id: 'sipa', pos: { x: 5, z: 2.5 }, halfWidth: 1.65, halfDepth: 1.5 },
  { id: 'sipa-ball', pos: { x: 14, z: -14 }, halfWidth: 3, halfDepth: 1.8 },
  { id: 'agawan-base', pos: { x: -21, z: -13 }, halfWidth: 3.4, halfDepth: 1.7 },
  { id: 'tumbang-preso', pos: { x: -22.5, z: 2 }, halfWidth: 2.6, halfDepth: 1.7 },
  { id: 'patintero', pos: { x: -4, z: 14 }, halfWidth: 3, halfDepth: 1.9 },
  { id: 'taguan', pos: { x: 22, z: 6 }, halfWidth: 3, halfDepth: 2 },
  { id: 'dodge-ball', pos: { x: 0, z: 22 }, halfWidth: 3, halfDepth: 2 },
  { id: 'street-boxing', pos: { x: -15, z: -17.5 }, halfWidth: 1.1, halfDepth: 1.1 },
];

export interface HubHouseSpec {
  box: Aabb;
  rotY?: number;
  kind: 'house' | 'sari-sari';
  wall?: number;
  roof?: number;
  stories?: 1 | 2;
  awningColor?: number;
}

/** Perimeter and neighborhood houses plus sari-sari stores. */
export const HUB_HOUSES: HubHouseSpec[] = [
  // West Residential Eskinita
  { box: { minX: -34, maxX: -27, minZ: -24, maxZ: -18 }, kind: 'house', wall: 0xefe0c0, roof: 0xb5523b, stories: 2, awningColor: 0x2a9d8f },
  { box: { minX: -34, maxX: -27, minZ: -10, maxZ: -4 }, kind: 'house', wall: 0xbcd8e6, roof: 0x3f6f8f, stories: 1, awningColor: 0xf4a261 },
  { box: { minX: -34, maxX: -28, minZ: 1, maxZ: 7 }, rotY: Math.PI / 2, kind: 'house', wall: 0xf4dc9c, roof: 0xa84c35, stories: 2, awningColor: 0x3b82f6 },
  { box: { minX: -19, maxX: -13.5, minZ: -9.5, maxZ: -4.5 }, rotY: -Math.PI / 2, kind: 'house', wall: 0xf2c6a0, roof: 0x8f3b2b, stories: 1, awningColor: 0xe07a5f },
  { box: { minX: -19, maxX: -13.5, minZ: 5.5, maxZ: 10.2 }, kind: 'sari-sari', awningColor: 0xe04f4f },
  // South neighborhood & main corner sari-sari
  { box: { minX: -33.5, maxX: -27.5, minZ: 21.5, maxZ: 27 }, rotY: Math.PI, kind: 'house', wall: 0xead8b5, roof: 0x8f3b2b, stories: 1, awningColor: 0x2a9d8f },
  { box: { minX: 6.5, maxX: 13.5, minZ: 20.5, maxZ: 25.5 }, rotY: Math.PI, kind: 'sari-sari', awningColor: 0xe63946 },
  { box: { minX: 18, maxX: 24.5, minZ: 21, maxZ: 26 }, rotY: Math.PI, kind: 'house', wall: 0xc7dcd0, roof: 0x3b6d8c, stories: 2, awningColor: 0xffbe0b },
  { box: { minX: 27.5, maxX: 33.5, minZ: 21, maxZ: 26.5 }, rotY: Math.PI, kind: 'house', wall: 0xf4dc9c, roof: 0xa84c35, stories: 1, awningColor: 0xe07a5f },
  { box: { minX: -2, maxX: 4.5, minZ: 28.5, maxZ: 33.5 }, rotY: Math.PI, kind: 'house', wall: 0xefe0c0, roof: 0xb5523b, stories: 2, awningColor: 0x2ec4b6 },
  // Northeast corner framing behind court/chapel
  { box: { minX: 28, maxX: 34, minZ: -26, maxZ: -20 }, rotY: -Math.PI / 2, kind: 'house', wall: 0xf2c6a0, roof: 0x8f3b2b, stories: 1, awningColor: 0x3b82f6 },
];

export const BARANGAY_HALL_BOX: Aabb = { minX: -20, maxX: -8, minZ: -32, maxZ: -24 };
export const FLAGPOLE_POS: Vec2 = { x: -14, z: -20.5 };

export const COURT_CENTER: Vec2 = { x: 14, z: -23.5 };
export const COURT_SIZE = { w: 18, d: 12 };
export const COURT_PILLARS: Vec2[] = [
  { x: 4.3, z: -30.2 },
  { x: 4.3, z: -23.5 },
  { x: 4.3, z: -16.8 },
  { x: 23.7, z: -30.2 },
  { x: 23.7, z: -23.5 },
  { x: 23.7, z: -16.8 },
];

export const CHAPEL_BOX: Aabb = { minX: 22, maxX: 32, minZ: -9.5, maxZ: -1.5 };

export interface MarketStallSpec {
  box: Aabb;
  rotY: number;
  canopyColor: number;
  kind: 'ihaw' | 'kakanin' | 'produce' | 'drinks';
}

export const MARKET_STALLS: MarketStallSpec[] = [
  { box: { minX: -25, maxX: -20.5, minZ: 21.5, maxZ: 24.5 }, rotY: Math.PI, canopyColor: 0xe63946, kind: 'ihaw' },
  { box: { minX: -18.5, maxX: -14, minZ: 21.5, maxZ: 24.5 }, rotY: Math.PI, canopyColor: 0xffbe0b, kind: 'kakanin' },
  { box: { minX: -12, maxX: -7.5, minZ: 21.5, maxZ: 24.5 }, rotY: Math.PI, canopyColor: 0x2ec4b6, kind: 'produce' },
  { box: { minX: -19.5, maxX: -15, minZ: 28.5, maxZ: 31.5 }, rotY: 0, canopyColor: 0x3d8bff, kind: 'drinks' },
];

export interface VehicleSpec {
  kind: 'jeepney' | 'tricycle';
  box: Aabb;
  rotY: number;
  color?: number;
}

export const HUB_VEHICLES: VehicleSpec[] = [
  { kind: 'jeepney', box: { minX: 4.5, maxX: 10.5, minZ: 12.6, maxZ: 15.0 }, rotY: 0 },
  { kind: 'jeepney', box: { minX: -31, maxX: -25, minZ: 12.6, maxZ: 15.0 }, rotY: Math.PI },
  { kind: 'tricycle', box: { minX: -16.5, maxX: -13.5, minZ: 12.8, maxZ: 15.0 }, rotY: -0.05, color: 0xe63946 },
  { kind: 'tricycle', box: { minX: 22.5, maxX: 25.5, minZ: 12.8, maxZ: 15.0 }, rotY: Math.PI + 0.06, color: 0x2a7de1 },
];

export const HUB_TREES: Vec2[] = [
  // Central plaza fringe
  { x: -11.5, z: 3.2 },
  { x: 11.2, z: -7.5 },
  { x: -6.5, z: -12.5 },
  { x: 2.2, z: -13.5 },
  // Mango grove & chapel park (East)
  { x: 16.5, z: 3.5 },
  { x: 28.5, z: 2.5 },
  { x: 31, z: 8.2 },
  { x: 16, z: 9.2 },
  { x: 26, z: 9.6 },
  { x: 28, z: -13.5 },
  // North civic park fringe
  { x: -24.5, z: -29 },
  { x: -4.5, z: -29.5 },
  { x: -29, z: -14.5 },
  // South neighborhood shade
  { x: -27, z: 29.5 },
  { x: 15.5, z: 29 },
  { x: 31.5, z: 29.5 },
];

export const HUB_PALMS: Vec2[] = [
  { x: -11.8, z: 9.2 },
  { x: 12.5, z: 9.2 },
  { x: -32.5, z: 9.5 },
  { x: 33, z: 1.5 },
  { x: 33, z: -12 },
  { x: -33, z: -28 },
  { x: 26.5, z: -31.5 },
  { x: -6, z: 29.5 },
  { x: 24.5, z: 29.5 },
];

export interface SignpostSpec {
  pos: Vec2;
  /** Direction arrow blades: angle in radians (0 = +X, PI/2 = +Z) and short label. */
  blades: { label: string; angle: number }[];
}

export const HUB_SIGNPOSTS: SignpostSpec[] = [
  {
    pos: { x: -4.2, z: 5.4 },
    blades: [
      { label: 'Court · Sipa Ball', angle: -Math.PI * 0.3 },
      { label: 'Hall · Agawan Base', angle: -Math.PI * 0.72 },
      { label: 'Eskinita · Tumbang Preso', angle: Math.PI * 0.96 },
      { label: 'Grove · Taguan', angle: 0.04 },
    ],
  },
  {
    pos: { x: -12.5, z: -14.5 },
    blades: [
      { label: 'Hall · Street Boxing', angle: -Math.PI * 0.65 },
      { label: 'Agawan Base', angle: Math.PI },
      { label: 'Covered Court', angle: -0.18 },
    ],
  },
  {
    pos: { x: 12.5, z: 10.2 },
    blades: [
      { label: 'Chapel & Taguan', angle: -0.35 },
      { label: 'Patintero', angle: Math.PI * 0.85 },
      { label: 'Dodge Ball', angle: Math.PI * 0.72 },
      { label: 'Talipapa', angle: Math.PI * 0.65 },
    ],
  },
];

export interface HubNpcSpec {
  look: CharacterLook;
  behavior: 'stroll' | 'chat' | 'play';
  /** Waypoints for strollers, or single home spot for chat/play NPCs. */
  points: Vec2[];
  /** Facing angle (radians) for stationary NPCs. */
  facing?: number;
}

export const HUB_NPCS: HubNpcSpec[] = [
  // Strollers along plaza, street sidewalks, and park
  {
    look: { shirt: 0xe63946, shorts: 0x34495e, hairStyle: 'bob' },
    behavior: 'stroll',
    points: [
      { x: -7.5, z: 7.5 },
      { x: 7.5, z: 7.5 },
      { x: 8.5, z: -7.5 },
      { x: -7.5, z: -7.5 },
    ],
  },
  {
    look: { shirt: 0x2ec4b6, shorts: 0x5c4738, hairStyle: 'parted', accessory: 'headband', accent: 0xffd23f },
    behavior: 'stroll',
    points: [
      { x: -24, z: 10.6 },
      { x: 24, z: 10.6 },
      { x: 24, z: 17.5 },
      { x: -24, z: 17.5 },
    ],
  },
  {
    look: { shirt: 0xff9f1c, shorts: 0x2c3e50, hairStyle: 'spiky' },
    behavior: 'stroll',
    points: [
      { x: -12, z: -18 },
      { x: 2, z: -18 },
      { x: 2, z: -10 },
      { x: -12, z: -10 },
    ],
  },
  {
    look: { shirt: 0x9b5de5, shorts: 0x3b4252, hairStyle: 'bob' },
    behavior: 'stroll',
    points: [
      { x: 14, z: -2 },
      { x: 18.8, z: -2 },
      { x: 18.8, z: 10 },
      { x: 14, z: 10 },
    ],
  },
  // Chatting pair by the big south Sari-Sari Store
  {
    look: { shirt: 0xf4a261, shorts: 0x4a3f35, hairStyle: 'parted' },
    behavior: 'chat',
    points: [{ x: 9.2, z: 19.2 }],
    facing: 0.4,
  },
  {
    look: { shirt: 0x52b788, shorts: 0x2f3e46, hairStyle: 'bob' },
    behavior: 'chat',
    points: [{ x: 10.6, z: 19.3 }],
    facing: -2.7,
  },
  // Chatting pair at the Talipapa food stalls
  {
    look: { shirt: 0xe76f51, shorts: 0x264653, hairStyle: 'parted' },
    behavior: 'chat',
    points: [{ x: -16.8, z: 20.1 }],
    facing: 0.25,
  },
  {
    look: { shirt: 0x457b9d, shorts: 0x3d342f, hairStyle: 'spiky' },
    behavior: 'chat',
    points: [{ x: -15.4, z: 20.2 }],
    facing: -2.9,
  },
  // Neighbors chatting on the Chapel patio
  {
    look: { shirt: 0xf2cc8f, shorts: 0x4f5d75, hairStyle: 'bob' },
    behavior: 'chat',
    points: [{ x: 20.4, z: -5.8 }],
    facing: 1.5,
  },
  {
    look: { shirt: 0x81b29a, shorts: 0x3d405b, hairStyle: 'parted' },
    behavior: 'chat',
    points: [{ x: 20.4, z: -4.4 }],
    facing: -1.5,
  },
  // Barangay official / neighbor outside Barangay Hall
  {
    look: { shirt: 0x3d8bff, shorts: 0x2b2d42, hairStyle: 'parted' },
    behavior: 'chat',
    points: [{ x: -11.5, z: -22.5 }],
    facing: 0.1,
  },
  // Kids hanging out / hopping near the covered basketball court
  {
    look: { shirt: 0xffbe0b, shorts: 0x1d3557, hairStyle: 'spiky', accessory: 'headband', accent: 0xe63946 },
    behavior: 'play',
    points: [{ x: 11.5, z: -22.5 }],
    facing: 1.2,
  },
  {
    look: { shirt: 0xe63946, shorts: 0x2a9d8f, hairStyle: 'spiky' },
    behavior: 'play',
    points: [{ x: 16.5, z: -24.5 }],
    facing: -2.0,
  },
  // Kid playing near the Eskinita sari-sari corner
  {
    look: { shirt: 0x06d6a0, shorts: 0x2b2d42, hairStyle: 'bob' },
    behavior: 'play',
    points: [{ x: -20.5, z: 7.2 }],
    facing: -0.6,
  },
];

function boxAt(center: Vec2, half: number): Aabb {
  return { minX: center.x - half, maxX: center.x + half, minZ: center.z - half, maxZ: center.z + half };
}

const grove = HUB_GAMES.find((game) => game.id === 'taguan')!.pos;
export const HIDING_SPOTS = [
  { x: grove.x - 2.4, z: grove.z },
  { x: grove.x + 2.4, z: grove.z },
  { x: grove.x + 0.32, z: grove.z - 1.85 },
];

/** All solid AABB colliders in the hub. */
export const HUB_COLLIDERS: Aabb[] = [
  GAZEBO_BOX,
  ...HIDING_SPOTS.map((p) => boxAt(p, 0.5)),
  BARANGAY_HALL_BOX,
  boxAt(FLAGPOLE_POS, 0.35),
  CHAPEL_BOX,
  ...HUB_HOUSES.map((h) => h.box),
  ...MARKET_STALLS.map((s) => s.box),
  ...HUB_VEHICLES.map((v) => v.box),
  ...COURT_PILLARS.map((p) => boxAt(p, 0.38)),
  // Basketball hoop footings at east & west ends of the covered court.
  { minX: 4.9, maxX: 5.7, minZ: -24, maxZ: -23 },
  { minX: 22.3, maxX: 23.1, minZ: -24, maxZ: -23 },
  ...HUB_TREES.map((t) => boxAt(t, 0.38)),
  ...HUB_PALMS.map((p) => boxAt(p, 0.32)),
  ...HUB_SIGNPOSTS.map((s) => boxAt(s.pos, 0.32)),
];

export interface HubZoneRect {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  color: string;
}

/** Named zone footprints used for HUD location readout and the hub minimap. */
export const HUB_ZONES: HubZoneRect[] = [
  { name: 'Barangay Hall', minX: -26, maxX: -4, minZ: -35, maxZ: -17, color: '#d4a373' },
  { name: 'Covered Court', minX: 3, maxX: 26, minZ: -34, maxZ: -12, color: '#c4a47c' },
  { name: 'Residential Eskinita', minX: -36, maxX: -12, minZ: -16, maxZ: 11, color: '#e2cfb0' },
  { name: 'Chapel & Mango Grove', minX: 12, maxX: 36, minZ: -12, maxZ: 11, color: '#9ec482' },
  { name: 'Main Kalye', minX: -36, maxX: 36, minZ: 11, maxZ: 17.2, color: '#6b6d73' },
  { name: 'Fiesta Talipapa', minX: -28, maxX: -3, minZ: 17.2, maxZ: 35, color: '#e6b89c' },
  { name: 'South Barangay', minX: -3, maxX: 36, minZ: 17.2, maxZ: 35, color: '#d9c6a3' },
  { name: 'Fiesta Plaza', minX: -12, maxX: 12, minZ: -12, maxZ: 11, color: '#d8b98a' },
];

/** Returns the friendly neighborhood zone name for a world position. */
export function zoneAt(pos: Vec2): string {
  for (const z of HUB_ZONES) {
    if (pos.x >= z.minX && pos.x <= z.maxX && pos.z >= z.minZ && pos.z <= z.maxZ) {
      return z.name;
    }
  }
  return 'Barangay';
}
