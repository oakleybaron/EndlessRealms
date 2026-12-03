// world/worker.ts — generation worker. The first message carries the seed and the world's shape; later ones carry player edits, water
// regions to work out ({region:[rx,ry]}, answered with the region) or to keep ({install}), rows of a round world's
// atlas ({atlas:[j0,j1]}) or its kingdoms ({realms}), or ask for a chunk. A region a chunk needed that wasn't held
// (a rare way round water reading further out: stream.ts GEN_REACH) is worked out here and passed on ({shared}).
import {initWorld,genChunk} from './generator';
import {setEdits,edits} from './edits';
import {computeRegion} from './hydro';
import {installRegion,dropRegions,stats,selfMade} from './water';
import {atlasRows} from './atlasmap';
import {worldRealms} from './kingdoms';

self.onmessage=(e:MessageEvent)=>{
  const d=e.data;
  if(d.seed!==undefined){initWorld(d.seed,d.shape);return;}
  if(d.edits){setEdits(d.edits);return;}
  if(d.install){installRegion(d.install);return;}
  if(d.drop){dropRegions(d.drop[0],d.drop[1],d.drop[2]);return;}
  // the atlas of a round world (ui/atlas.ts): rows of its picture, or its kingdoms
  if(d.atlas){const pix=atlasRows(d.atlas[0],d.atlas[1]);(self as unknown as Worker).postMessage({atlas:d.atlas,pix},[pix.buffer]);return;}
  if(d.realms){const{cost:_c,...r}=worldRealms();(self as unknown as Worker).postMessage({realms:r},[r.owner.buffer]);return;}
  if(d.region){const r=computeRegion(d.region[0],d.region[1]);installRegion(r);(self as unknown as Worker).postMessage({region:r,selfComputed:stats.computed});return;}
  const c=genChunk(d.cx,d.cy);c.v=edits().version;
  for(const r of selfMade.splice(0))(self as unknown as Worker).postMessage({shared:r});
  (self as unknown as Worker).postMessage(c,[c.top.buffer,c.col.buffer,c.side.buffer,c.wn.buffer,c.wf.buffer,c.wh.buffer,c.gnd.buffer,c.gcol.buffer,c.trees.buffer,c.bld.buffer,c.hedge.buffer,c.plants.buffer]);
};
