// app/world.ts — the world seed for this session and world initialisation for the main thread.
// The seed comes from the save being opened (see app/storage.ts) or from #seed=N in the URL.
import {initWorld} from '../world/generator';
import {startWorkers} from '../world/stream';
import type {Shape} from '../game/save';

export let SEED=0;
/** seeds the generator on this thread (with the world's shape) and starts the generation workers; call once, before
 *  anything reads the world */
export function startWorld(seed:number,shape:Shape='plane'){SEED=seed>>>0;initWorld(SEED,shape);startWorkers(SEED);}
export const urlSeed=():number|null=>{const m=/seed=(\d+)/.exec(location.hash);return m?+m[1]:null;};
/** #globe with a #seed=N visit: the round world on that seed (a seed alone opens the endless one) */
export const urlShape=():Shape=>/(^|[#&])globe\b/.test(location.hash)?'globe':'plane';
