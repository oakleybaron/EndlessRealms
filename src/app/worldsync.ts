// app/worldsync.ts — keeps the world's edit list in step with the game state: whenever buildings or roads
// change, the edits are rebuilt and the affected chunks regenerate (world/stream.ts).
import {game,onChange} from '../game/state';
import {buildings,editOf} from '../game/build';
import {setWorldEdits} from '../world/stream';
import type {Edits} from '../world/edits';

let version=0;
export function syncEdits(){
  const e:Edits={version:++version,buildings:buildings().map(editOf),roads:[...(game.roads as number[])]};
  setWorldEdits(e);
}
const STRUCTURAL=new Set(['buildings','building-done','roads','loaded']);
onChange(w=>{if(STRUCTURAL.has(w))syncEdits();});
