// app/world.ts — the world seed for this session and world initialisation for the main thread.
// The seed comes from the save being opened (see app/storage.ts) or from #seed=N in the URL.
import {initWorld} from '../world/generator';
import {startWorkers} from '../world/stream';

export let SEED=0;
/** seeds the generator on this thread and starts the generation workers; call once, before anything reads the world */
export function startWorld(seed:number){SEED=seed>>>0;initWorld(SEED);startWorkers(SEED);}
export const urlSeed=():number|null=>{const m=/seed=(\d+)/.exec(location.hash);return m?+m[1]:null;};
