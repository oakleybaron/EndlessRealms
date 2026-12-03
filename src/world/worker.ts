// world/worker.ts — generation worker. The first message carries the seed and the world's shape; later ones carry player edits, water
// regions to work out ({region:[rx,ry]}, answered with the region) or to keep ({install}), or ask for a chunk.
import {initWorld,genChunk} from './generator';
import {setEdits,edits} from './edits';
import {computeRegion} from './hydro';
import {installRegion,dropRegions,stats} from './water';

self.onmessage=(e:MessageEvent)=>{
  const d=e.data;
  if(d.seed!==undefined){initWorld(d.seed,d.shape);return;}
  if(d.edits){setEdits(d.edits);return;}
  if(d.install){installRegion(d.install);return;}
  if(d.drop){dropRegions(d.drop[0],d.drop[1],d.drop[2]);return;}
  if(d.region){const r=computeRegion(d.region[0],d.region[1]);installRegion(r);(self as unknown as Worker).postMessage({region:r,selfComputed:stats.computed});return;}
  const c=genChunk(d.cx,d.cy);c.v=edits().version;
  (self as unknown as Worker).postMessage(c,[c.top.buffer,c.col.buffer,c.side.buffer,c.wn.buffer,c.wf.buffer,c.wh.buffer,c.gnd.buffer,c.gcol.buffer,c.trees.buffer,c.bld.buffer,c.hedge.buffer,c.plants.buffer]);
};
