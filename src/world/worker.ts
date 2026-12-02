// world/worker.ts — generation worker. The first message carries the seed; every later one asks for a chunk.
import {initWorld,genChunk} from './generator';

self.onmessage=(e:MessageEvent)=>{
  const d=e.data;
  if(d.seed!==undefined){initWorld(d.seed);return;}
  const c=genChunk(d.cx,d.cy);
  (self as unknown as Worker).postMessage(c,[c.top.buffer,c.col.buffer,c.side.buffer,c.wn.buffer,c.wf.buffer,c.wh.buffer,c.gnd.buffer,c.gcol.buffer,c.trees.buffer,c.bld.buffer,c.hedge.buffer]);
};
