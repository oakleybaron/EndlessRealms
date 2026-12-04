// render/artrules.ts — a switch for trying the pixel-art rules from codixel and pixel-vfx-codex on the world
// (docs/DESIGN.md, art rules), first on running water (the GL water shader, render/gl/glsl.ts; the spray at the
// foot of falls, render/fx.ts). Off by default; the showcase has a button to flip it, to compare.
export const art = { rules: false };
/** the ramp for falling and churned water, hue-shifted (the darks bluer and stronger, the lights warmer): dark edge,
 *  main, light, white core */
export const FALL_RAMP = [0x4a7a93, 0x82b3c3, 0xc3e1e5, 0xf8fbf3];
