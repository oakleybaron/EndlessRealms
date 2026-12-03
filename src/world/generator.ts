// world/generator.ts — public entry point of the world generator.
// The world is a pure function of the seed: the same seed always produces the same terrain, settlements,
// roads and chunks (verified by the reference values in tests/golden). Call initWorld(seed) exactly once per
// thread (main thread and each generation worker) before using anything in world/ or core/noise.
import {initNoise} from '../core/noise';
import {height,gPM,gMM,gST,gSEA,tempAt} from './terrain';
import {world} from './shape';

/** start a world: its seed, and its shape (world/shape.ts; 'plane' unless asked) */
export function initWorld(seed: number, shape: 'plane' | 'globe' = 'plane'): void { initNoise(seed); world.shape = shape; }

/** Terrain sample with the intermediate fields height() computed (used by tools, tests and spawn search). */
export function probe(x: number, y: number) {
  const h = height(x, y);
  const sea = gSEA;
  return { h, pm: gPM, mm: gMM, st: gST, sea, t: tempAt(x, y) - h / 230 };
}

export {genChunk} from './chunkgen';
export {findSet} from './settlements';
export {height, tempAt} from './terrain';
