import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsStore, type AppSettings } from './settings';

class MemoryStore {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

const SETTINGS_KEY = 'laro-ng-lahi.settings.v1';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SettingsStore', () => {
  it('uses sensible defaults when storage is empty or null', () => {
    const store = new SettingsStore(null);
    expect(store.get()).toEqual({
      musicVolume: 0.7,
      sfxVolume: 0.85,
      reducedMotion: false,
    });
  });

  it('reads prefers-reduced-motion default when matchMedia is available', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    const store = new SettingsStore(new MemoryStore());
    expect(store.get().reducedMotion).toBe(true);
  });

  it('persists and reloads settings across instances', () => {
    const mem = new MemoryStore();
    const first = new SettingsStore(mem);
    expect(first.setMusicVolume(0.4)).toBe(0.4);
    expect(first.setSfxVolume(0.25)).toBe(0.25);
    expect(first.setReducedMotion(true)).toBe(true);

    const reloaded = new SettingsStore(mem);
    expect(reloaded.get()).toEqual({
      musicVolume: 0.4,
      sfxVolume: 0.25,
      reducedMotion: true,
    });
  });

  it('clamps music and sfx volumes to 0..1 on set and load', () => {
    const mem = new MemoryStore();
    mem.setItem(SETTINGS_KEY, JSON.stringify({ musicVolume: 2.5, sfxVolume: -0.4, reducedMotion: false }));

    const store = new SettingsStore(mem);
    expect(store.get()).toEqual({ musicVolume: 1, sfxVolume: 0, reducedMotion: false });
    expect(store.setMusicVolume(-1)).toBe(0);
    expect(store.setSfxVolume(5)).toBe(1);
    expect(store.setMusicVolume(Number.NaN)).toBe(0);
  });

  it('handles corrupted JSON and throwing storage gracefully', () => {
    const badJson = new MemoryStore();
    badJson.setItem(SETTINGS_KEY, '{not valid json');
    expect(new SettingsStore(badJson).get()).toEqual({
      musicVolume: 0.7,
      sfxVolume: 0.85,
      reducedMotion: false,
    });

    const throwingStore = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('quota'); },
    };
    const store = new SettingsStore(throwingStore);
    expect(store.setMusicVolume(0.5)).toBe(0.5);
    expect(store.get().musicVolume).toBe(0.5);
  });

  it('notifies subscribers and supports unsubscribing', () => {
    const store = new SettingsStore(new MemoryStore());
    const seen: AppSettings[] = [];
    const unsubscribe = store.subscribe((s) => seen.push(s));

    store.setMusicVolume(0.3);
    store.setSfxVolume(0.6);
    unsubscribe();
    store.setReducedMotion(true);

    expect(seen).toHaveLength(2);
    expect(seen[0].musicVolume).toBe(0.3);
    expect(seen[1].sfxVolume).toBe(0.6);
  });

  it('applies dataset.reducedMotion on documentElement when document is defined', () => {
    const dataset: Record<string, string> = {};
    vi.stubGlobal('document', { documentElement: { dataset } });

    const store = new SettingsStore(new MemoryStore());
    expect(dataset.reducedMotion).toBe('false');

    store.setReducedMotion(true);
    expect(dataset.reducedMotion).toBe('true');

    store.setReducedMotion(false);
    expect(dataset.reducedMotion).toBe('false');
  });
});
