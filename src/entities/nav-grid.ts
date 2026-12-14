import type { Vec2 } from '../core/types';
import { inflate, pointInAabb, type Aabb } from './collision';

const NEIGHBORS: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** Walkability grid with A* pathfinding for AI agents. */
export class NavGrid {
  private readonly cols: number;
  private readonly rows: number;
  private readonly blocked: Uint8Array;

  constructor(
    private readonly minX: number,
    private readonly minZ: number,
    maxX: number,
    maxZ: number,
    private readonly cell: number,
    obstacles: readonly Aabb[],
    agentRadius: number,
  ) {
    this.cols = Math.ceil((maxX - minX) / cell);
    this.rows = Math.ceil((maxZ - minZ) / cell);
    this.blocked = new Uint8Array(this.cols * this.rows);
    const grown = obstacles.map((o) => inflate(o, agentRadius));
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const center = this.centerOf(c, r);
        if (grown.some((o) => pointInAabb(center, o))) this.blocked[r * this.cols + c] = 1;
      }
    }
  }

  /** Waypoints from (not including) the start cell to the goal; empty if unreachable. */
  findPath(from: Vec2, to: Vec2): Vec2[] {
    const start = this.nearestFree(this.indexOf(from));
    const goal = this.nearestFree(this.indexOf(to));
    if (start < 0 || goal < 0) return [];
    if (start === goal) return [{ ...to }];

    const n = this.cols * this.rows;
    const g = new Float64Array(n).fill(Infinity);
    const f = new Float64Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const inOpen = new Uint8Array(n);
    const closed = new Uint8Array(n);
    const open: number[] = [start];
    g[start] = 0;
    f[start] = this.heuristic(start, goal);
    inOpen[start] = 1;

    while (open.length > 0) {
      let best = 0;
      for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[best]]) best = i;
      const current = open[best];
      open[best] = open[open.length - 1];
      open.pop();
      inOpen[current] = 0;
      if (current === goal) break;
      closed[current] = 1;

      const cc = current % this.cols;
      const cr = Math.floor(current / this.cols);
      for (const [dc, dr] of NEIGHBORS) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (!this.free(nc, nr)) continue;
        // No corner cutting around obstacles.
        if (dc !== 0 && dr !== 0 && (!this.free(cc + dc, cr) || !this.free(cc, cr + dr))) continue;
        const next = nr * this.cols + nc;
        if (closed[next]) continue;
        const tentative = g[current] + (dc !== 0 && dr !== 0 ? Math.SQRT2 : 1);
        if (tentative >= g[next]) continue;
        g[next] = tentative;
        f[next] = tentative + this.heuristic(next, goal);
        came[next] = current;
        if (!inOpen[next]) {
          inOpen[next] = 1;
          open.push(next);
        }
      }
    }

    if (came[goal] < 0) return [];
    const cells: number[] = [];
    for (let at = goal; at !== start; at = came[at]) cells.push(at);
    cells.reverse();
    const path = cells.map((i) => this.centerOf(i % this.cols, Math.floor(i / this.cols)));
    if (this.indexOf(to) === goal) path[path.length - 1] = { ...to };
    return path;
  }

  private free(c: number, r: number): boolean {
    return c >= 0 && r >= 0 && c < this.cols && r < this.rows && !this.blocked[r * this.cols + c];
  }

  private indexOf(p: Vec2): number {
    const c = Math.min(this.cols - 1, Math.max(0, Math.floor((p.x - this.minX) / this.cell)));
    const r = Math.min(this.rows - 1, Math.max(0, Math.floor((p.z - this.minZ) / this.cell)));
    return r * this.cols + c;
  }

  private centerOf(c: number, r: number): Vec2 {
    return { x: this.minX + (c + 0.5) * this.cell, z: this.minZ + (r + 0.5) * this.cell };
  }

  private heuristic(a: number, b: number): number {
    const dc = Math.abs((a % this.cols) - (b % this.cols));
    const dr = Math.abs(Math.floor(a / this.cols) - Math.floor(b / this.cols));
    return Math.max(dc, dr) + (Math.SQRT2 - 1) * Math.min(dc, dr);
  }

  /** The index itself if free, else the closest free cell (by rings), or -1. */
  private nearestFree(index: number): number {
    if (!this.blocked[index]) return index;
    const c0 = index % this.cols;
    const r0 = Math.floor(index / this.cols);
    const maxRing = Math.max(this.cols, this.rows);
    for (let ring = 1; ring < maxRing; ring++) {
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== ring) continue;
          if (this.free(c0 + dc, r0 + dr)) return (r0 + dr) * this.cols + (c0 + dc);
        }
      }
    }
    return -1;
  }
}
