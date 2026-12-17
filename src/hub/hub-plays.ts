import type { GameId, Vec2 } from '../core/types';

export interface Performer extends Vec2 {
  face?: number;
  kick?: number;
  punch?: number;
  guard?: boolean;
  count?: boolean;
  crouch?: boolean;
  throw?: number;
}

interface Play {
  actors: Performer[];
  prop?: Vec2 & { y: number };
  tilt?: number;
  spin?: number;
  spareSlippers?: (Vec2 & { y: number })[];
}

const PI = Math.PI;
const right = PI / 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (t: number) => Math.min(1, Math.max(0, t));
const pulse = (t: number, width: number) => Math.max(0, 1 - Math.abs(t) / width);

function flight(a: Vec2, b: Vec2, t: number, start: number, end: number, height: number) {
  return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), y: mix(start, end, t) + 4 * height * t * (1 - t) };
}

function sipa(t: number): Play {
  const pass = (t / 1.2) % 3;
  const from = Math.floor(pass);
  const u = pass - from;
  const actors = [-PI / 2, PI / 6, 5 * PI / 6].map((angle, i) => ({
    x: 1.55 * Math.cos(angle), z: 1.45 * Math.sin(angle), face: -right - angle,
    kick: i === from ? pulse(u, 0.2) : i === (from + 1) % 3 ? pulse(1 - u, 0.15) : 0,
  }));
  const foot = ({ x, z }: Vec2) => ({ x: x * 0.8, z: z * 0.8 });
  return { actors, prop: flight(foot(actors[from]), foot(actors[(from + 1) % 3]), u, 0.25, 0.25, 2.1) };
}

function kickball(t: number): Play {
  const actors: Performer[] = [
    { x: 0, z: 0, face: -right, crouch: t < 0.45 || t > 5.65 },
    { x: -2.8, z: 0, face: right, kick: pulse(t - 1.3, 0.23) },
    { x: 2.6, z: -1.5 + 0.7 * pulse(t - 3, 1), face: -right, crouch: Math.abs(t - 3) < 0.3 },
    { x: 2.5 - pulse(t - 4.5, 1.3), z: 1.4, face: -right, throw: pulse(t - 4.6, 0.3) },
  ];
  const mound = { x: -0.35, z: 0 };
  const plate = { x: -2.5, z: 0 };
  const field = { x: 2.3, z: -0.8 };
  const relay = { x: 1.25, z: 1.4 };
  const prop = t < 1.3 ? flight(mound, plate, t / 1.3, 0.19, 0.19, 0)
    : t < 3 ? flight(plate, field, (t - 1.3) / 1.7, 0.19, 0.25, 2.4)
    : t < 4.5 ? flight(field, relay, (t - 3) / 1.5, 0.25, 0.8, 1.25)
    : flight(relay, mound, (t - 4.5) / 1.5, 0.8, 0.19, 0.75);
  return { actors, prop };
}

function tumbang(t: number): Play {
  const run = ramp((t - 1.6) / 1.9) - ramp((t - 4) / 2);
  const actors: Performer[] = [
    { x: -2.2 + 4.35 * run, z: 0.8 * run, face: t < 1.6 ? right : undefined,
      throw: pulse(t - 0.65, 0.35), crouch: t > 3.4 && t < 4.1 },
    { x: 1.55, z: -1.55 + 1.1 * pulse(t - 3, 1.5), face: 0, crouch: Math.abs(t - 3) < 0.55 },
    { x: -2.4 + 1.3 * run, z: -1.2, crouch: run === 1, face: right },
    { x: -2.4 + 2 * run, z: 1.45, crouch: run === 1, face: right },
  ];
  const hand = { x: actors[0].x + 0.28, z: actors[0].z + 0.18 };
  const tin = { x: 1.55, z: 0 };
  const landing = { x: 2.43, z: 0.98 };
  const prop = t < 0.65 ? { ...hand, y: 0.65 }
    : t < 1.5 ? flight(hand, tin, (t - 0.65) / 0.85, 0.65, 0.25, 0.55)
    : t < 2 ? flight(tin, landing, (t - 1.5) * 2, 0.25, 0.08, 0.3)
    : t < 3.8 ? { ...landing, y: 0.08 } : { ...hand, y: mix(0.08, 0.65, ramp((t - 3.8) * 3)) };
  const spareSlippers = actors.slice(2).map((actor, i) => {
    const start = { x: -2.12, z: actor.z + 0.18 };
    const drop = { x: start.x + (i === 0 ? 1.3 : 2), z: start.z };
    if (t < 1.6) return flight(start, drop, t / 1.6, 0.65, 0.08, 0.55);
    if (t < 3.8) return { ...drop, y: 0.08 };
    return { x: actor.x + 0.28, z: start.z, y: mix(0.08, 0.65, ramp((t - 3.8) * 3)) };
  });
  return {
    actors, prop, spareSlippers,
    tilt: right * (ramp((t - 1.5) * 4) - ramp((t - 2.9) * 2)),
    spin: PI * 4 * ramp((t - 0.65) / 1.35),
  };
}

function dodge(t: number): Play {
  const turn = Math.floor(t / 1.5);
  const u = t / 1.5 - turn;
  const order = [0, 5, 1, 3, 2, 4];
  const from = order[turn];
  const to = order[(turn + 1) % 6];
  const actors = order.map((_, i) => {
    const side = i < 3 ? -1 : 1;
    const duck = i === to ? pulse(u - 0.7, 0.28) : 0;
    return { x: side * (2.45 + 0.35 * Math.sin(t * PI * 2 / 3 + i)),
      z: (i % 3 - 1) * 1.45 + 0.48 * duck, face: -side * right,
      crouch: duck > 0.25, throw: i === from ? pulse(u - 0.12, 0.15) : 0 };
  });
  const hand = (p: Performer) => ({ x: p.x - Math.sign(p.x) * 0.32, z: p.z });
  return { actors, prop: flight(hand(actors[from]), hand(actors[to]), ramp((u - 0.12) / 0.85), 0.7, 0.7, 0.75) };
}

function patintero(t: number): Play {
  const phase = t * PI / 3;
  const runners = [-1, 0, 1].map(lane => ({
    x: -2.95 * Math.cos(phase + lane * 0.22),
    z: lane * 1.65 + 0.1 * Math.sin(phase * 4),
  }));
  const guards = [-1, 0, 1].map(lane => {
    const x = lane * 2.4;
    // Slide between lanes while the pack is clear, reaching into a gap as it passes.
    const clear = Math.min(...runners.map(runner => Math.abs(runner.x - x)));
    const slide = ramp((clear - 0.7) / 0.85);
    const home = lane === 0 ? -0.825 : 0.825;
    return { x, z: mix(home, 1.65 * Math.sin(phase * 2 + lane), slide), guard: true,
      face: runners[1].x > x ? right : -right };
  });
  return { actors: [...guards, ...runners] };
}

function agawan(t: number): Play {
  const actors: Performer[] = [];
  for (const side of [-1, 1]) {
    const phase = (t + (side > 0 ? 4 : 0)) % 8;
    const raid = pulse(phase - 2, 2);
    const chase = pulse(phase - 6.6, 1.35);
    actors.push(
      { x: side * (2.7 - 4.3 * raid), z: side * 1.25, face: raid ? undefined : -side * right },
      { x: side * (2.7 - 2.6 * chase), z: -side * (1.25 - 1.55 * chase), face: chase ? undefined : -side * right },
      { x: side * 3.15, z: 0.25 * Math.sin(phase * PI), guard: true, face: -side * right },
    );
  }
  return { actors };
}

function taguan(t: number): Play {
  const seek = pulse(t - 5, 2);
  const actors: Performer[] = [{ x: 0.55 * seek, z: 1.9 - seek, count: t < 3,
    face: t < 3 ? 0 : PI + Math.sin((t - 3) * PI / 2) }];
  for (const side of [-1, 1]) {
    const hide = ramp(t / 2) - ramp((t - (side > 0 ? 5 : 6)) / 2);
    actors.push({ x: side * (1.4 + ramp((hide - 0.7) / 0.3)), z: 1.55 - 2.55 * ramp(hide / 0.7), crouch: hide === 1 });
  }
  const hide = ramp(t / 2.5) - ramp((t - 5.5) / 2.5);
  actors.push({ x: -0.64, z: 0.45 - 2.4 * hide, crouch: hide === 1 });
  return { actors };
}

function boxing(t: number): Play {
  const angle = 0.65 * Math.sin(t * PI / 2);
  const actors = [-1, 1].map((side) => {
    const punch = pulse(t - (side < 0 ? 1 : 3), 0.32);
    const radius = side * (0.83 - punch * 0.2);
    return { x: radius * Math.cos(angle), z: radius * Math.sin(angle), face: -side * right - angle, punch };
  });
  return { actors };
}

const plays: Record<GameId, [number, (time: number) => Play]> = {
  sipa: [3.6, sipa], 'sipa-ball': [6, kickball], 'tumbang-preso': [6, tumbang],
  'dodge-ball': [9, dodge], patintero: [6, patintero], 'agawan-base': [8, agawan],
  taguan: [8, taguan], 'street-boxing': [4, boxing],
};

export function samplePlay(id: GameId, seconds: number): Play {
  const [duration, sample] = plays[id];
  return sample(seconds % duration);
}
