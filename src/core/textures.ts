import * as THREE from 'three';

export type GroundTextureKind = 'asphalt' | 'concrete' | 'plaza' | 'earth' | 'grass' | 'court';

export type SurfaceTextureKind =
  | 'stucco'
  | 'corrugated'
  | 'wood'
  | 'hollowblock'
  | 'capiz'
  | 'bark'
  | 'awning-stripe';

export interface GroundTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface SurfaceTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
}

interface CanvasPair {
  mapCanvas: HTMLCanvasElement;
  bumpCanvas: HTMLCanvasElement;
}

const groundCanvasCache = new Map<GroundTextureKind, CanvasPair>();
const groundTextureCache = new Map<string, GroundTextureSet>();
const surfaceTextureCache = new Map<string, SurfaceTextureSet>();
const ANISOTROPY = 8;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  if (typeof document === 'undefined') {
    return [null as unknown as HTMLCanvasElement, null];
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return [canvas, canvas.getContext('2d')];
}

function toTexture(canvas: HTMLCanvasElement, isColor: boolean, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = ANISOTROPY;
  tex.needsUpdate = true;
  return tex;
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a < 1 ? `rgba(${cr},${cg},${cb},${a})` : `rgb(${cr},${cg},${cb})`;
}

function shadeHex(hex: number, factor: number, alpha = 1): string {
  return rgbStr(((hex >> 16) & 255) * factor, ((hex >> 8) & 255) * factor, (hex & 255) * factor, alpha);
}

function addMottle(
  ctx: CanvasRenderingContext2D,
  size: number,
  rand: () => number,
  count: number,
  darkRgba: string,
  lightRgba: string,
  minR = 14,
  maxR = 34,
): void {
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = minR + rand() * (maxR - minR);
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, rand() > 0.5 ? lightRgba : darkRgba);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

function addSpeckle(
  ctx: CanvasRenderingContext2D,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
  rand: () => number,
  count: number,
  spread: number,
  maxRadius = 1.6,
): void {
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * maxRadius;
    const light = rand() > 0.5;
    const alpha = (0.04 + rand() * 0.08) * spread;
    ctx.fillStyle = light ? `rgba(255,252,244,${alpha})` : `rgba(24,20,16,${alpha})`;
    ctx.fillRect(x, y, r, r);
    if (bCtx) {
      bCtx.fillStyle = light ? `rgba(255,255,255,${alpha * 1.4})` : `rgba(0,0,0,${alpha * 1.4})`;
      bCtx.fillRect(x, y, r, r);
    }
  }
}

function drawGroundCanvases(kind: GroundTextureKind): CanvasPair {
  const size = 256;
  const [mapCanvas, ctx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);
  if (!ctx || !bCtx) return { mapCanvas, bumpCanvas };

  const rand = mulberry32(hashString(`ground:${kind}`));
  // High-luminance neutral base so material.color (groundColor) tints cleanly.
  ctx.fillStyle = '#e8e6e0';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  if (kind === 'asphalt') {
    ctx.fillStyle = '#dad8d4';
    ctx.fillRect(0, 0, size, size);
    addMottle(ctx, size, rand, 14, 'rgba(30,30,36,0.12)', 'rgba(255,250,240,0.09)', 18, 52);
    addSpeckle(ctx, bCtx, size, rand, 1800, 1.35, 1.8);
    // Hairline cracks
    ctx.strokeStyle = 'rgba(28,28,32,0.28)';
    ctx.lineWidth = 1.1;
    bCtx.strokeStyle = 'rgba(20,20,20,0.6)';
    bCtx.lineWidth = 1.4;
    for (let c = 0; c < 3; c++) {
      let x = rand() * size;
      let y = rand() * size;
      ctx.beginPath();
      bCtx.beginPath();
      ctx.moveTo(x, y);
      bCtx.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (rand() - 0.5) * 34;
        y += (rand() - 0.5) * 34;
        ctx.lineTo(x, y);
        bCtx.lineTo(x, y);
      }
      ctx.stroke();
      bCtx.stroke();
    }
  } else if (kind === 'concrete' || kind === 'court') {
    ctx.fillStyle = kind === 'court' ? '#ecebe6' : '#e6e3dc';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,253,248,0.08)' : 'rgba(60,55,48,0.06)';
      ctx.fillRect(rand() * size, rand() * size, 36 + rand() * 64, 14 + rand() * 28);
    }
    addSpeckle(ctx, bCtx, size, rand, kind === 'court' ? 750 : 1200, kind === 'court' ? 0.7 : 1.0, 1.4);
    const step = size / 2;
    ctx.strokeStyle = kind === 'court' ? 'rgba(40,44,50,0.16)' : 'rgba(48,44,38,0.26)';
    ctx.lineWidth = kind === 'court' ? 1.5 : 2;
    bCtx.strokeStyle = 'rgba(28,28,28,0.65)';
    bCtx.lineWidth = 2.5;
    for (let p = 0; p < size; p += step) {
      for (const target of [ctx, bCtx]) {
        target.beginPath();
        target.moveTo(p + 1, 0);
        target.lineTo(p + 1, size);
        target.moveTo(0, p + 1);
        target.lineTo(size, p + 1);
        target.stroke();
      }
    }
  } else if (kind === 'plaza') {
    const cols = 4;
    const tile = size / cols;
    ctx.fillStyle = '#b9b2a6';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, 0, size, size);
    for (let row = 0; row < cols; row++) {
      const offset = (row % 2) * (tile * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * tile + offset;
        const y = row * tile;
        const v = 220 + Math.floor((rand() - 0.5) * 26);
        const warm = Math.floor((rand() - 0.3) * 10);
        ctx.fillStyle = rgbStr(v + warm, v, v - warm * 0.6);
        ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
        ctx.fillStyle = 'rgba(255,252,245,0.22)';
        ctx.fillRect(x + 2, y + 2, tile - 4, 2);
        ctx.fillRect(x + 2, y + 2, 2, tile - 4);
        bCtx.fillStyle = '#bdbdbd';
        bCtx.fillRect(x + 2.5, y + 2.5, tile - 5, tile - 5);
      }
    }
    addSpeckle(ctx, bCtx, size, rand, 650, 0.75, 1.3);
  } else if (kind === 'earth') {
    ctx.fillStyle = '#ded6c8';
    ctx.fillRect(0, 0, size, size);
    addMottle(ctx, size, rand, 24, 'rgba(92,68,46,0.16)', 'rgba(255,244,224,0.14)', 14, 48);
    addSpeckle(ctx, bCtx, size, rand, 1400, 1.2, 2.2);
    for (let p = 0; p < 36; p++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.4 + rand() * 2.2;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(240,234,220,0.45)' : 'rgba(90,74,56,0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = 'rgba(225,225,225,0.55)';
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();
    }
  } else if (kind === 'grass') {
    ctx.fillStyle = '#e0ead8';
    ctx.fillRect(0, 0, size, size);
    addMottle(ctx, size, rand, 18, 'rgba(42,88,36,0.14)', 'rgba(248,255,210,0.18)', 20, 56);
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 4 + rand() * 7;
      const lean = (rand() - 0.5) * 4;
      const light = rand() > 0.45;
      ctx.strokeStyle = light ? 'rgba(245,255,225,0.28)' : 'rgba(38,80,32,0.24)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean, y - len);
      ctx.stroke();
      bCtx.strokeStyle = light ? 'rgba(220,220,220,0.35)' : 'rgba(70,70,70,0.3)';
      bCtx.lineWidth = 1;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + lean, y - len);
      bCtx.stroke();
    }
  }

  return { mapCanvas, bumpCanvas };
}

export function getGroundTexture(kind: GroundTextureKind, repeat = 12): GroundTextureSet {
  const key = `${kind}:${repeat}`;
  const cached = groundTextureCache.get(key);
  if (cached) return cached;

  let pair = groundCanvasCache.get(kind);
  if (!pair) {
    pair = drawGroundCanvases(kind);
    groundCanvasCache.set(kind, pair);
  }

  const result: GroundTextureSet = {
    map: toTexture(pair.mapCanvas, true, repeat),
    bumpMap: toTexture(pair.bumpCanvas, false, repeat),
  };
  groundTextureCache.set(key, result);
  return result;
}

const DEFAULT_SURFACE_COLORS: Record<SurfaceTextureKind, number> = {
  stucco: 0xeadbc0,
  corrugated: 0xb85a42,
  wood: 0x8f5f38,
  hollowblock: 0xcbc6bc,
  capiz: 0xf4ecd8,
  bark: 0x6e4a2e,
  'awning-stripe': 0xd94b43,
};

function buildSurfaceTexture(kind: SurfaceTextureKind, colorHex: number): SurfaceTextureSet {
  const size = 256;
  const [mapCanvas, ctx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);
  if (!ctx || !bCtx) {
    return { map: toTexture(mapCanvas, true, 1), bumpMap: toTexture(bumpCanvas, false, 1) };
  }

  const rand = mulberry32(hashString(`surface:${kind}:${colorHex}`));
  ctx.fillStyle = shadeHex(colorHex, 1);
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  if (kind === 'stucco') {
    addMottle(ctx, size, rand, 28, 'rgba(60,48,36,0.08)', 'rgba(255,252,244,0.1)', 16, 48);
    const weather = ctx.createLinearGradient(0, size * 0.72, 0, size);
    weather.addColorStop(0, 'rgba(40,32,24,0)');
    weather.addColorStop(1, 'rgba(40,32,24,0.14)');
    ctx.fillStyle = weather;
    ctx.fillRect(0, size * 0.72, size, size * 0.28);
    addSpeckle(ctx, bCtx, size, rand, 1300, 0.9, 1.5);
  } else if (kind === 'corrugated') {
    const ribs = 16;
    for (let x = 0; x < size; x++) {
      const wave = Math.sin((x / size) * ribs * Math.PI * 2);
      ctx.fillStyle = shadeHex(colorHex, 0.84 + (wave + 1) * 0.16);
      ctx.fillRect(x, 0, 1, size);
      const bv = Math.round(128 + wave * 92);
      bCtx.fillStyle = rgbStr(bv, bv, bv);
      bCtx.fillRect(x, 0, 1, size);
    }
    ctx.fillStyle = 'rgba(20,16,14,0.22)';
    ctx.fillRect(0, size / 2, size, 3);
    bCtx.fillStyle = '#303030';
    bCtx.fillRect(0, size / 2, size, 3);
    addSpeckle(ctx, bCtx, size, rand, 360, 0.55, 1.6);
  } else if (kind === 'wood') {
    const planks = 6;
    const plankH = size / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * plankH;
      ctx.fillStyle = shadeHex(colorHex, 0.9 + rand() * 0.2);
      ctx.fillRect(0, y, size, plankH);
      for (let f = 0; f < 16; f++) {
        const fy = y + rand() * plankH;
        ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,240,210,0.12)' : 'rgba(36,20,10,0.16)';
        ctx.lineWidth = 1 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(0, fy);
        ctx.bezierCurveTo(size * 0.33, fy + (rand() - 0.5) * 4, size * 0.66, fy + (rand() - 0.5) * 4, size, fy);
        ctx.stroke();
        bCtx.strokeStyle = 'rgba(100,100,100,0.35)';
        bCtx.lineWidth = 1;
        bCtx.beginPath();
        bCtx.moveTo(0, fy);
        bCtx.lineTo(size, fy);
        bCtx.stroke();
      }
      ctx.fillStyle = 'rgba(28,16,8,0.45)';
      ctx.fillRect(0, y, size, 2);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(0, y, size, 2.5);
    }
  } else if (kind === 'hollowblock') {
    const rows = 8;
    const cols = 4;
    const rowH = size / rows;
    const colW = size / cols;
    ctx.fillStyle = shadeHex(colorHex, 0.72);
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#363636';
    bCtx.fillRect(0, 0, size, size);
    for (let row = 0; row < rows; row++) {
      const offset = (row % 2) * (colW * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * colW + offset;
        const y = row * rowH;
        ctx.fillStyle = shadeHex(colorHex, 0.92 + rand() * 0.16);
        ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
        bCtx.fillStyle = '#c4c4c4';
        bCtx.fillRect(x + 2.5, y + 2.5, colW - 5, rowH - 5);
      }
    }
    addSpeckle(ctx, bCtx, size, rand, 1200, 1.1, 1.5);
  } else if (kind === 'capiz') {
    const cells = 4;
    const cell = size / cells;
    ctx.fillStyle = '#5c3c22';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#e0e0e0';
    bCtx.fillRect(0, 0, size, size);
    for (let row = 0; row < cells; row++) {
      for (let col = 0; col < cells; col++) {
        const x = col * cell + 4;
        const y = row * cell + 4;
        const w = cell - 8;
        const grad = ctx.createLinearGradient(x, y, x + w, y + w);
        grad.addColorStop(0, shadeHex(colorHex, 1.04));
        grad.addColorStop(0.55, shadeHex(colorHex, 0.94));
        grad.addColorStop(1, shadeHex(colorHex, 0.86));
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, w, w);
        ctx.fillStyle = 'rgba(255,255,250,0.26)';
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 2);
        ctx.lineTo(x + w * 0.65, y + 2);
        ctx.lineTo(x + 2, y + w * 0.65);
        ctx.closePath();
        ctx.fill();
        bCtx.fillStyle = '#6c6c6c';
        bCtx.fillRect(x, y, w, w);
      }
    }
  } else if (kind === 'bark') {
    for (let i = 0; i < 42; i++) {
      const x = rand() * size;
      const w = 3 + rand() * 7;
      const light = rand() > 0.5;
      ctx.fillStyle = light ? shadeHex(colorHex, 1.15, 0.45) : shadeHex(colorHex, 0.65, 0.55);
      ctx.fillRect(x, 0, w, size);
      bCtx.fillStyle = light ? 'rgba(215,215,215,0.5)' : 'rgba(35,35,35,0.6)';
      bCtx.fillRect(x, 0, w, size);
    }
    ctx.strokeStyle = 'rgba(24,14,8,0.45)';
    bCtx.strokeStyle = 'rgba(20,20,20,0.75)';
    bCtx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      let x = rand() * size;
      ctx.lineWidth = 1.5 + rand() * 1.5;
      ctx.beginPath();
      bCtx.beginPath();
      ctx.moveTo(x, 0);
      bCtx.moveTo(x, 0);
      for (let y = 32; y <= size; y += 32) {
        x += (rand() - 0.5) * 10;
        ctx.lineTo(x, y);
        bCtx.lineTo(x, y);
      }
      ctx.stroke();
      bCtx.stroke();
    }
  } else if (kind === 'awning-stripe') {
    const stripes = 8;
    const sw = size / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? shadeHex(colorHex, 1) : '#fbf5e6';
      ctx.fillRect(i * sw, 0, sw, size);
    }
    ctx.strokeStyle = 'rgba(40,30,20,0.06)';
    ctx.lineWidth = 1;
    bCtx.strokeStyle = 'rgba(180,180,180,0.28)';
    bCtx.lineWidth = 1;
    for (let y = 0; y < size; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(0, y);
      bCtx.lineTo(size, y);
      bCtx.stroke();
    }
  }

  return { map: toTexture(mapCanvas, true, 1), bumpMap: toTexture(bumpCanvas, false, 1) };
}

export function getSurfaceTexture(kind: SurfaceTextureKind, colorHex?: number): SurfaceTextureSet {
  const resolvedColor = colorHex ?? DEFAULT_SURFACE_COLORS[kind];
  const key = `${kind}:${resolvedColor}`;
  const cached = surfaceTextureCache.get(key);
  if (cached) return cached;

  const result = buildSurfaceTexture(kind, resolvedColor);
  surfaceTextureCache.set(key, result);
  return result;
}
