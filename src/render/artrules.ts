// render/artrules.ts — a switch for trying the pixel-art rules from codixel and pixel-vfx-codex on the world
// (docs/DESIGN.md, art rules), first on water in first person (GL renderer): falls and foam (render/gl/glsl.ts),
// wavelets breaking up the reflections (render/gl/fpvgl.ts), spray at the foot of falls (render/spray.ts). On in the
// showcase, with a button there to switch it off to compare; off in the game for now.
declare const __SHOWCASE__: boolean;
export const art = { rules: __SHOWCASE__ };
/** the ramp for falling and churned water, hue-shifted (the darks bluer and stronger, the lights warmer): dark edge,
 *  main, light, white core */
export const FALL_RAMP = [0x4a7a93, 0x82b3c3, 0xc3e1e5, 0xf8fbf3];
