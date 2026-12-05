// src/talk/talk.d.ts — script files (*.talk) are imported as their text (build.mjs: esbuild's text loader)
declare module '*.talk' { const text: string; export default text; }
