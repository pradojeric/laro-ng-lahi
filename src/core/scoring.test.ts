import { describe, expect, it } from 'vitest';
import { BestScores } from './best-scores';
import { ramp, starsFor } from './scoring';

class FakeStore {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
}

describe('starsFor', () => {
  it('counts thresholds reached', () => {
    expect(starsFor(0, [2, 4, 6])).toBe(0);
    expect(starsFor(2, [2, 4, 6])).toBe(1);
    expect(starsFor(5, [2, 4, 6])).toBe(2);
    expect(starsFor(9, [2, 4, 6])).toBe(3);
  });
});

describe('ramp', () => {
  it('interpolates and clamps', () => {
    expect(ramp(0, 4, 1, 3)).toBe(1);
    expect(ramp(2, 4, 1, 3)).toBe(2);
    expect(ramp(10, 4, 1, 3)).toBe(3);
  });
});

describe('BestScores', () => {
  it('keeps only improvements and persists them', () => {
    const store = new FakeStore();
    const bests = new BestScores(store);
    expect(bests.record('patintero', 'standard', 0, 0)).toBe(false);
    expect(bests.record('patintero', 'standard', 3, 1)).toBe(true);
    expect(bests.record('patintero', 'standard', 2, 1)).toBe(false);
    expect(new BestScores(store).get('patintero')).toEqual({ score: 3, stars: 1 });
  });

  it('keeps each role\'s best apart, and reads saves from before roles existed', () => {
    const store = new FakeStore();
    store.setItem('laro-ng-lahi.bests.v1', JSON.stringify({ taguan: { score: 4, stars: 2 } }));
    const bests = new BestScores(store);
    expect(bests.get('taguan', 'standard')).toEqual({ score: 4, stars: 2 });
    expect(bests.get('taguan', 'it')).toBeNull();
    expect(bests.record('taguan', 'it', 1, 1)).toBe(true);
    expect(bests.get('taguan', 'standard')?.score).toBe(4);
    expect(new BestScores(store).get('taguan', 'it')).toEqual({ score: 1, stars: 1 });
  });

  it('survives corrupt storage', () => {
    const store = new FakeStore();
    store.setItem('laro-ng-lahi.bests.v1', '{nope');
    expect(new BestScores(store).get('taguan')).toBeNull();
  });
});
