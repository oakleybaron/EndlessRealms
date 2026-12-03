// app/state.ts — App-wide mutable state shared by the modules below (mode switch and the animation clock).

/** mode: which view is active; close: in map mode, the close (perspective) camera is showing instead of the
 *  overview (see input/zoom.ts); renderer: 'cpu' (software) or 'gl' (WebGL2); atlas: the atlas is open over the
 *  map (ui/atlas.ts) */
export const app={mode:'map',close:false,renderer:'cpu',atlas:false},clock={time:0};
