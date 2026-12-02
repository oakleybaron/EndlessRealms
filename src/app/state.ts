// app/state.ts — App-wide mutable state shared by the modules below (mode switch and the animation clock).

/** mode: which view is active; renderer: 'cpu' (software) or 'gl' (WebGL2) */
export const app={mode:'map',renderer:'cpu'},clock={time:0};
