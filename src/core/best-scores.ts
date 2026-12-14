import type { GameId, Role } from './types';
import type { Stars } from './scoring';

export interface Best {
  score: number;
  stars: Stars;
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

const KEY = 'laro-ng-lahi.bests.v1';
/** Set once the old Agawan Base Defender bests are cleared: that slot now holds 5v5. */
const AGAWAN_5V5_RESET_KEY = 'laro-ng-lahi.bests.agawan-5v5-reset';

/** Standard-role bests keep the plain game id, so saves from before roles existed still load. */
const entryKey = (id: GameId, role: Role): string => (role === 'standard' ? id : `${id}:${role}`);

/** Best score and stars per game and role, kept in localStorage (or any key-value store). */
export class BestScores {
  private bests: Record<string, Best> = {};

  constructor(private readonly store: KeyValueStore | null) {
    try {
      const raw = store?.getItem(KEY);
      if (raw) this.bests = JSON.parse(raw) as Record<string, Best>;
    } catch {
      this.bests = {};
    }
    this.clearOldAgawanDefenderBest();
  }

  /** Runs once per store, so 5v5 bests saved afterwards are never removed. */
  private clearOldAgawanDefenderBest(): void {
    try {
      if (!this.store || this.store.getItem(AGAWAN_5V5_RESET_KEY)) return;
      if (entryKey('agawan-base', 'it') in this.bests) {
        delete this.bests[entryKey('agawan-base', 'it')];
        this.store.setItem(KEY, JSON.stringify(this.bests));
      }
      this.store.setItem(AGAWAN_5V5_RESET_KEY, '1');
    } catch {
      // Storage blocked: the old best stays for this session and the clear is retried next load.
    }
  }

  get(id: GameId, role: Role = 'standard'): Best | null {
    return this.bests[entryKey(id, role)] ?? null;
  }

  /** Stores the result if it beats the previous best; returns whether it did. */
  record(id: GameId, role: Role, score: number, stars: Stars): boolean {
    const key = entryKey(id, role);
    const prev = this.bests[key];
    if (score <= (prev?.score ?? 0)) return false;
    this.bests[key] = { score, stars: Math.max(stars, prev?.stars ?? 0) as Stars };
    try {
      this.store?.setItem(KEY, JSON.stringify(this.bests));
    } catch {
      // Storage full or blocked (private mode): keep the best for this session only.
    }
    return true;
  }

  /** Clears all saved best scores from memory and storage. */
  reset(): void {
    this.bests = {};
    try {
      if (this.store?.removeItem) this.store.removeItem(KEY);
      else this.store?.setItem(KEY, '{}');
    } catch {
      // Storage blocked: in-memory bests are still cleared for this session.
    }
  }
}

/** Counts earned and maximum possible stars across every game and role in the catalog. */
export function countTotalStars(
  bests: BestScores,
  catalog: Record<GameId, { roles: { standard: unknown; it: unknown; rumble?: unknown } }>,
): { earned: number; max: number } {
  let earned = 0;
  let max = 0;
  for (const [id, entry] of Object.entries(catalog) as [GameId, { roles: { standard: unknown; it: unknown; rumble?: unknown } }][]) {
    const roles: Role[] = entry.roles.rumble ? ['standard', 'it', 'rumble'] : ['standard', 'it'];
    for (const role of roles) {
      max += 3;
      earned += bests.get(id, role)?.stars ?? 0;
    }
  }
  return { earned, max };
}
