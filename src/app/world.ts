// app/world.ts — the world seed (from the page URL: #seed=1234) and world initialisation for the main thread.
import {initWorld} from '../world/generator';
import {startWorkers} from '../world/stream';

export const SEED=(()=>{const m=/seed=(\d+)/.exec(location.hash);return m?+m[1]:7331;})();
initWorld(SEED);
startWorkers(SEED);
