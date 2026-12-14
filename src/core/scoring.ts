export type Stars = 0 | 1 | 2 | 3;

/** Score needed for 1, 2 and 3 stars. */
export type StarThresholds = readonly [number, number, number];

export function starsFor(score: number, thresholds: StarThresholds): Stars {
  let stars = 0;
  for (const t of thresholds) if (score >= t) stars += 1;
  return stars as Stars;
}

/** Linear value between `easy` (level 0) and `hard` (maxLevel and above). */
export function ramp(level: number, maxLevel: number, easy: number, hard: number): number {
  const t = Math.min(1, Math.max(0, level / maxLevel));
  return easy + (hard - easy) * t;
}
