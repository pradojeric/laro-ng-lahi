export interface AppSettings {
  musicVolume: number;
  sfxVolume: number;
  reducedMotion: boolean;
}

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;
type SettingsListener = (settings: AppSettings) => void;

const KEY = 'laro-ng-lahi.settings.v1';
const DEFAULT_MUSIC_VOLUME = 0.7;
const DEFAULT_SFX_VOLUME = 0.85;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

function defaultReducedMotion(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    const g = globalThis as { matchMedia?: (query: string) => { matches: boolean } };
    if (typeof g.matchMedia === 'function') {
      return g.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  } catch {
    // Ignore environments where matchMedia is unavailable or throws.
  }
  return false;
}

function applyReducedMotion(enabled: boolean): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.reducedMotion = enabled ? 'true' : 'false';
  }
}

/** Persists user audio and accessibility preferences in localStorage (or any key-value store). */
export class SettingsStore {
  private settings: AppSettings;
  private readonly listeners = new Set<SettingsListener>();

  constructor(private readonly store: KeyValueStore | null) {
    this.settings = {
      musicVolume: DEFAULT_MUSIC_VOLUME,
      sfxVolume: DEFAULT_SFX_VOLUME,
      reducedMotion: defaultReducedMotion(),
    };
    try {
      const raw = store?.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        if (typeof parsed.musicVolume === 'number') {
          this.settings.musicVolume = clamp01(parsed.musicVolume);
        }
        if (typeof parsed.sfxVolume === 'number') {
          this.settings.sfxVolume = clamp01(parsed.sfxVolume);
        }
        if (typeof parsed.reducedMotion === 'boolean') {
          this.settings.reducedMotion = parsed.reducedMotion;
        }
      }
    } catch {
      // Malformed JSON or blocked storage: keep defaults.
    }
    applyReducedMotion(this.settings.reducedMotion);
  }

  get(): AppSettings {
    return { ...this.settings };
  }

  setMusicVolume(v: number): number {
    const clamped = clamp01(v);
    this.settings.musicVolume = clamped;
    this.persist();
    this.notify();
    return clamped;
  }

  setSfxVolume(v: number): number {
    const clamped = clamp01(v);
    this.settings.sfxVolume = clamped;
    this.persist();
    this.notify();
    return clamped;
  }

  setReducedMotion(enabled: boolean): boolean {
    const value = Boolean(enabled);
    this.settings.reducedMotion = value;
    applyReducedMotion(value);
    this.persist();
    this.notify();
    return value;
  }

  subscribe(fn: SettingsListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private persist(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // Storage full or blocked: keep settings for this session only.
    }
  }

  private notify(): void {
    const snapshot = this.get();
    for (const fn of this.listeners) fn(snapshot);
  }
}
