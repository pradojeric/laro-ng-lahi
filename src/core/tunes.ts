/** Looping background tunes as 16th-note step patterns. Notes are MIDI numbers; 0 is a rest. */
export interface Tune {
  bpm: number;
  lead: readonly number[];
  bass: readonly number[];
  /** One char per step: k kick, s snare, h hi-hat, . rest. */
  drums: string;
  leadWave: OscillatorType;
}

export type TuneName = 'hub' | 'game' | 'sneak';

/** One bar of tresillo-style bass: root, root, fifth (a light street-band feel). */
const bassBar = (root: number): number[] => [root, 0, 0, root, 0, 0, root + 7, 0, root, 0, 0, root, 0, 0, root + 7, 0];
/** One sparse bar: root on the downbeat, fifth on beat 4. */
const sparseBar = (root: number): number[] => [root, 0, 0, 0, 0, 0, 0, 0, root, 0, 0, 0, root + 7, 0, 0, 0];

export const TUNES: Record<TuneName, Tune> = {
  // Relaxed afternoon in the barangay. C major pentatonic over C, Am, F, G.
  hub: {
    bpm: 100,
    leadWave: 'triangle',
    lead: [
      76, 0, 79, 0, 81, 0, 79, 0, 76, 0, 74, 0, 72, 0, 0, 0,
      74, 0, 76, 0, 79, 0, 76, 0, 74, 0, 0, 0, 0, 0, 0, 0,
      76, 0, 79, 0, 81, 0, 84, 0, 81, 0, 79, 0, 76, 0, 74, 0,
      72, 0, 74, 0, 76, 0, 74, 0, 72, 0, 0, 0, 0, 0, 0, 0,
    ],
    bass: [...bassBar(48), ...bassBar(45), ...bassBar(41), ...bassBar(43)],
    drums: 'k..h..h.k..h..h.',
  },
  // Upbeat and driving for the action games.
  game: {
    bpm: 132,
    leadWave: 'square',
    lead: [
      79, 0, 79, 76, 0, 79, 81, 0, 79, 0, 76, 0, 74, 0, 72, 0,
      74, 0, 74, 76, 0, 74, 72, 0, 69, 0, 72, 0, 74, 0, 0, 0,
      79, 0, 79, 76, 0, 79, 84, 0, 81, 0, 79, 0, 76, 0, 74, 0,
      72, 0, 74, 0, 76, 0, 79, 0, 76, 0, 74, 0, 72, 0, 0, 0,
    ],
    bass: [...bassBar(48), ...bassBar(45), ...bassBar(41), ...bassBar(43)],
    drums: 'k.h.s.h.k.hks.h.',
  },
  // Sparse and tense for hiding. A minor pentatonic over Am, Am, F, E.
  sneak: {
    bpm: 96,
    leadWave: 'triangle',
    lead: [
      69, 0, 0, 0, 72, 0, 0, 0, 74, 0, 0, 72, 0, 0, 0, 0,
      76, 0, 0, 0, 74, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0,
      69, 0, 0, 0, 72, 0, 0, 0, 76, 0, 0, 79, 0, 0, 76, 0,
      74, 0, 0, 0, 72, 0, 0, 0, 69, 0, 0, 0, 0, 0, 0, 0,
    ],
    bass: [...sparseBar(45), ...sparseBar(45), ...sparseBar(41), ...sparseBar(40)],
    drums: 'k.......h.....h.',
  },
};
