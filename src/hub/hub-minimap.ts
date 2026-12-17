import type { GameId, Vec2 } from '../core/types';
import { GAME_CATALOG } from '../games/catalog';
import {
  BARANGAY_HALL_BOX,
  CHAPEL_BOX,
  COURT_CENTER,
  COURT_SIZE,
  GAZEBO_CENTER,
  HUB_BOUNDS,
  HUB_GAMES,
  HUB_ZONES,
} from './hub-layout';

const MAP_SIZE = 168;
const INV_SQRT2 = Math.SQRT1_2;
const INV_SQRT6 = 1 / Math.sqrt(6);

function hexCss(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** Projects a world (x, z) coordinate into 45°-rotated minimap pixels so screen-up is map-up. */
function worldToMap(x: number, z: number): { mx: number; my: number } {
  const sx = (x - z) * INV_SQRT2;
  const sy = (x + z) * INV_SQRT2;
  // Max diagonal half-extent of a square [-B, B]^2 is B * sqrt(2).
  const span = HUB_BOUNDS * Math.SQRT2 * 1.06;
  const scale = (MAP_SIZE / 2) / span;
  return {
    mx: MAP_SIZE / 2 + sx * scale,
    my: MAP_SIZE / 2 + sy * scale,
  };
}

function drawWorldRect(
  ctx: CanvasRenderingContext2D,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  fill: string,
  stroke?: string,
): void {
  const corners = [
    worldToMap(minX, minZ),
    worldToMap(maxX, minZ),
    worldToMap(maxX, maxZ),
    worldToMap(minX, maxZ),
  ];
  ctx.beginPath();
  ctx.moveTo(corners[0].mx, corners[0].my);
  for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].mx, corners[i].my);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

interface EdgeMarker {
  id: GameId;
  pos: Vec2;
  el: HTMLElement;
  arrow: HTMLElement;
}

/** Hub-only 45°-aligned minimap and off-screen edge markers for the 8 game groups. */
export class HubMinimap {
  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly markersRoot: HTMLElement;
  private readonly markers: EdgeMarker[] = [];
  private collapsed = false;

  constructor() {
    const hud = typeof document !== 'undefined' ? document.getElementById('hud') : null;

    this.container = document.createElement('div');
    this.container.className = 'hub-minimap';

    const header = document.createElement('div');
    header.className = 'hub-minimap-header';
    const title = document.createElement('span');
    title.textContent = 'Barangay Map';
    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className = 'hub-minimap-toggle';
    this.toggleBtn.textContent = 'Hide';
    this.toggleBtn.title = 'Toggle map (N)';
    this.toggleBtn.addEventListener('click', () => this.toggle());
    header.append(title, this.toggleBtn);

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'hub-minimap-canvas';
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    this.canvas.width = MAP_SIZE * dpr;
    this.canvas.height = MAP_SIZE * dpr;
    this.canvas.style.width = `${MAP_SIZE}px`;
    this.canvas.style.height = `${MAP_SIZE}px`;
    this.ctx = this.canvas.getContext('2d');
    if (this.ctx) this.ctx.scale(dpr, dpr);

    this.container.append(header, this.canvas);

    this.markersRoot = document.createElement('div');
    this.markersRoot.className = 'hub-edge-markers';

    for (const group of HUB_GAMES) {
      const info = GAME_CATALOG[group.id];
      const pill = document.createElement('div');
      pill.className = 'hub-edge-marker';

      const dot = document.createElement('span');
      dot.className = 'hub-edge-dot';
      dot.style.background = hexCss(info.color);

      const label = document.createElement('span');
      label.textContent = info.title;

      const arrow = document.createElement('span');
      arrow.className = 'hub-edge-arrow';
      arrow.textContent = '▸';

      pill.append(dot, label, arrow);
      this.markersRoot.appendChild(pill);
      this.markers.push({ id: group.id, pos: group.pos, el: pill, arrow });
    }

    if (hud) {
      hud.append(this.markersRoot, this.container);
    }
  }

  toggle(): void {
    this.collapsed = !this.collapsed;
    this.container.classList.toggle('collapsed', this.collapsed);
    this.toggleBtn.textContent = this.collapsed ? 'Map' : 'Hide';
  }

  update(playerPos: Vec2, playerHeading: number, npcPositions: Vec2[], viewSize: number): void {
    if (!this.collapsed) {
      this.drawMap(playerPos, playerHeading, npcPositions);
    }
    this.updateEdgeMarkers(playerPos, viewSize);
  }

  private drawMap(playerPos: Vec2, playerHeading: number, npcPositions: Vec2[]): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);

    // Base grass diamond representing the full 72x72 hub bounds.
    drawWorldRect(ctx, -HUB_BOUNDS, HUB_BOUNDS, -HUB_BOUNDS, HUB_BOUNDS, '#9ec482', '#2b1d0e');

    // Simplified zone footprints.
    for (const z of HUB_ZONES) {
      drawWorldRect(ctx, z.minX, z.maxX, z.minZ, z.maxZ, z.color);
    }

    // Key landmarks for instant orientation.
    drawWorldRect(
      ctx,
      BARANGAY_HALL_BOX.minX,
      BARANGAY_HALL_BOX.maxX,
      BARANGAY_HALL_BOX.minZ,
      BARANGAY_HALL_BOX.maxZ,
      '#b5523b',
      '#2b1d0e',
    );
    drawWorldRect(
      ctx,
      COURT_CENTER.x - COURT_SIZE.w / 2,
      COURT_CENTER.x + COURT_SIZE.w / 2,
      COURT_CENTER.z - COURT_SIZE.d / 2,
      COURT_CENTER.z + COURT_SIZE.d / 2,
      '#5fa8d3',
      '#2b1d0e',
    );
    drawWorldRect(
      ctx,
      CHAPEL_BOX.minX,
      CHAPEL_BOX.maxX,
      CHAPEL_BOX.minZ,
      CHAPEL_BOX.maxZ,
      '#faf0dc',
      '#2b1d0e',
    );

    // Central gazebo marker.
    const gz = worldToMap(GAZEBO_CENTER.x, GAZEBO_CENTER.z);
    ctx.beginPath();
    ctx.arc(gz.mx, gz.my, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#a84c35';
    ctx.fill();

    // Subtle ambient NPC dots.
    ctx.fillStyle = 'rgba(43, 29, 14, 0.45)';
    for (const npc of npcPositions) {
      const p = worldToMap(npc.x, npc.z);
      ctx.beginPath();
      ctx.arc(p.mx, p.my, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Color-coded game groups.
    for (const group of HUB_GAMES) {
      const p = worldToMap(group.pos.x, group.pos.z);
      ctx.beginPath();
      ctx.arc(p.mx, p.my, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = hexCss(GAME_CATALOG[group.id].color);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#2b1d0e';
      ctx.stroke();
    }

    // Player dot with directional heading notch.
    const me = worldToMap(playerPos.x, playerPos.z);
    // Convert world heading (atan2(dx, dz)) into rotated minimap angle.
    const dirX = Math.sin(playerHeading);
    const dirZ = Math.cos(playerHeading);
    const msx = (dirX - dirZ) * INV_SQRT2;
    const msy = (dirX + dirZ) * INV_SQRT2;
    const angle = Math.atan2(msy, msx);

    ctx.save();
    ctx.translate(me.mx, me.my);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fillStyle = '#ffd23f';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#2b1d0e';
    ctx.stroke();
    ctx.restore();
  }

  private updateEdgeMarkers(playerPos: Vec2, viewSize: number): void {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 1 || vh < 1) return;

    const halfH = viewSize / 2;
    const halfW = halfH * (vw / vh);
    const padX = 76;
    const padTop = 76;
    const padBottom = 64;

    for (const m of this.markers) {
      const dx = m.pos.x - playerPos.x;
      const dz = m.pos.z - playerPos.z;
      const ndcX = ((dx - dz) * INV_SQRT2) / halfW;
      const ndcY = (-(dx + dz) * INV_SQRT6) / halfH;

      // Hide marker if the group is comfortably on-screen.
      if (Math.abs(ndcX) <= 0.92 && Math.abs(ndcY) <= 0.88) {
        m.el.style.display = 'none';
        continue;
      }

      // Clamp ray from screen center onto safe viewport margin.
      const screenDx = ndcX * (vw / 2);
      const screenDy = -ndcY * (vh / 2);
      const maxX = Math.max(40, vw / 2 - padX);
      const maxYTop = Math.max(40, vh / 2 - padTop);
      const maxYBottom = Math.max(40, vh / 2 - padBottom);

      const scaleX = Math.abs(screenDx) > 1e-4 ? maxX / Math.abs(screenDx) : Infinity;
      const scaleY =
        screenDy < -1e-4
          ? maxYTop / Math.abs(screenDy)
          : screenDy > 1e-4
            ? maxYBottom / Math.abs(screenDy)
            : Infinity;
      const t = Math.min(scaleX, scaleY, 1);

      const px = vw / 2 + screenDx * t;
      const py = vh / 2 + screenDy * t;
      const angleDeg = (Math.atan2(screenDy, screenDx) * 180) / Math.PI;

      m.el.style.display = 'flex';
      m.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -50%)`;
      m.arrow.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
    }
  }

  dispose(): void {
    this.container.remove();
    this.markersRoot.remove();
  }
}
