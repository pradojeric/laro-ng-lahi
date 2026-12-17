import type { GameId, Role, Vec2 } from '../core/types';
import { GAME_CATALOG } from '../games/catalog';
import { HUB_GAMES, type HubGame } from './hub-layout';

const JOIN_DISTANCE = 1.6;

export function sidelineDistance(game: HubGame, pos: Vec2): number {
  return Math.hypot(
    Math.max(0, Math.abs(pos.x - game.pos.x) - game.halfWidth),
    Math.max(0, Math.abs(pos.z - game.pos.z) - game.halfDepth),
  );
}

export function modesFor(id: GameId): Role[] {
  return GAME_CATALOG[id].roles.rumble ? ['standard', 'it', 'rumble'] : ['standard', 'it'];
}

export class HubInvitation {
  nearby: HubGame | null = null;
  open = false;
  private entering = false;

  constructor(private readonly enter: (id: GameId, role: Role) => void) {}

  approach(pos: Vec2): void {
    if (this.nearby && this.open && sidelineDistance(this.nearby, pos) <= JOIN_DISTANCE) return;
    this.open = false;
    this.nearby = null;
    let closest = JOIN_DISTANCE;
    for (const game of HUB_GAMES) {
      const gap = sidelineDistance(game, pos);
      if (gap <= closest) {
        closest = gap;
        this.nearby = game;
      }
    }
  }

  interact(): void {
    if (!this.nearby) return;
    if (this.open) this.choose('standard');
    else this.open = true;
  }

  choose(role: Role): void {
    if (!this.open || !this.nearby || this.entering || !modesFor(this.nearby.id).includes(role)) return;
    this.entering = true;
    this.enter(this.nearby.id, role);
  }
}

export class Greeting {
  private visiting = false;
  private last = -Infinity;
  private until = 0;

  visible(gap: number, time: number): boolean {
    if (gap > 4) {
      this.visiting = false;
      this.until = 0;
    }
    if (gap < 2.6 && !this.visiting) {
      this.visiting = true;
      if (time - this.last >= 12) {
        this.last = time;
        this.until = time + 1.6;
      }
    }
    return time < this.until;
  }
}
