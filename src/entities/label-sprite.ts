import * as THREE from 'three';

export interface LabelOptions {
  background?: string;
  color?: string;
  /** World-unit height of the label. */
  height?: number;
}

/** A camera-facing text label drawn onto a canvas texture. */
export function createLabelSprite(text: string, opts: LabelOptions = {}): THREE.Sprite {
  const { background = '#fff8e8', color = '#2b1d0e', height = 0.9 } = opts;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');

  const font = 'bold 64px system-ui, -apple-system, sans-serif';
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(text).width) + 64;
  canvas.width = width;
  canvas.height = 112;

  ctx.font = font;
  ctx.fillStyle = background;
  ctx.strokeStyle = '#2b1d0e';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(4, 4, width - 8, 104, 28);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, 60);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
  sprite.scale.set((height * width) / 112, height, 1);
  return sprite;
}
