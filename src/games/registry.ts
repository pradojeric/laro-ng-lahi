import type { GameId } from '../core/types';
import type { SceneFactory } from '../core/scene-manager';
import { createPatintero } from './patintero';
import { createTumbangPreso } from './tumbang-preso';
import { createTaguan } from './taguan';
import { createAgawanBase } from './agawan-base';
import { createSipa } from './sipa';
import { createSipaBall } from './sipa-ball';
import { createDodgeBall } from './dodge-ball';
import { createStreetBoxing } from './street-boxing';

export const GAME_FACTORIES: Record<GameId, SceneFactory> = {
  patintero: createPatintero,
  'tumbang-preso': createTumbangPreso,
  taguan: createTaguan,
  'agawan-base': createAgawanBase,
  sipa: createSipa,
  'sipa-ball': createSipaBall,
  'dodge-ball': createDodgeBall,
  'street-boxing': createStreetBoxing,
};
