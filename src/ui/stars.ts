import type { Stars } from '../core/scoring';

/** "★★☆" style text for a star count out of 3. */
export const starLine = (stars: Stars): string => '★'.repeat(stars) + '☆'.repeat(3 - stars);
