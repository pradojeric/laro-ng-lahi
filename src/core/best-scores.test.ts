import { describe, expect, it } from 'vitest';
import { BestScores, countTotalStars } from './best-scores';
import type { GameId } from './types';

class MemoryStore {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const BESTS_KEY = 'laro-ng-lahi.bests.v1';

describe('BestScores Agawan 5v5 reset', () => {
  it('clears the old Agawan Defender best once and keeps everything else', () => {
    const store = new MemoryStore();
    store.setItem(BESTS_KEY, JSON.stringify({
      'agawan-base': { score: 9, stars: 2 },
      'agawan-base:it': { score: 11, stars: 2 },
      'sipa:it': { score: 5, stars: 1 },
    }));

    const bests = new BestScores(store);

    expect(bests.get('agawan-base', 'it')).toBeNull();
    expect(bests.get('agawan-base')).toEqual({ score: 9, stars: 2 });
    expect(bests.get('sipa', 'it')).toEqual({ score: 5, stars: 1 });
    expect(JSON.parse(store.getItem(BESTS_KEY)!)).not.toHaveProperty('agawan-base:it');
  });

  it('keeps a 5v5 best recorded after the reset', () => {
    const store = new MemoryStore();
    store.setItem(BESTS_KEY, JSON.stringify({ 'agawan-base:it': { score: 11, stars: 2 } }));
    new BestScores(store).record('agawan-base', 'it', 7, 1);

    const reloaded = new BestScores(store);

    expect(reloaded.get('agawan-base', 'it')).toEqual({ score: 7, stars: 1 });
  });
});

describe('BestScores reset and star counting', () => {
  it('resets in-memory and stored scores cleanly', () => {
    const store = new MemoryStore();
    const bests = new BestScores(store);
    bests.record('patintero', 'standard', 12, 3);
    bests.record('sipa', 'it', 8, 2);

    bests.reset();

    expect(bests.get('patintero', 'standard')).toBeNull();
    expect(bests.get('sipa', 'it')).toBeNull();
    expect(store.getItem(BESTS_KEY)).toBeNull();

    const reloaded = new BestScores(store);
    expect(reloaded.get('patintero', 'standard')).toBeNull();
    expect(reloaded.get('sipa', 'it')).toBeNull();
  });

  it('falls back to writing empty JSON when store has no removeItem', () => {
    const data = new Map<string, string>();
    const minimalStore = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
    };
    const bests = new BestScores(minimalStore);
    bests.record('taguan', 'standard', 10, 2);
    bests.reset();

    expect(new BestScores(minimalStore).get('taguan', 'standard')).toBeNull();
  });

  it('counts earned and max stars across all games and roles', () => {
    const bests = new BestScores(new MemoryStore());
    bests.record('patintero', 'standard', 10, 2);
    bests.record('patintero', 'it', 15, 3);
    bests.record('sipa', 'rumble', 20, 1);

    const catalog: Record<GameId, { roles: { standard: unknown; it: unknown; rumble?: unknown } }> = {
      patintero: { roles: { standard: {}, it: {} } },
      'tumbang-preso': { roles: { standard: {}, it: {} } },
      taguan: { roles: { standard: {}, it: {} } },
      'agawan-base': { roles: { standard: {}, it: {} } },
      sipa: { roles: { standard: {}, it: {}, rumble: {} } },
      'sipa-ball': { roles: { standard: {}, it: {} } },
      'dodge-ball': { roles: { standard: {}, it: {} } },
      'street-boxing': { roles: { standard: {}, it: {} } },
    };

    expect(countTotalStars(bests, catalog)).toEqual({ earned: 6, max: 51 });
  });
});
