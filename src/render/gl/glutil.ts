// render/gl/glutil.ts — small WebGL2 helpers: shader programs, textures, render targets.
export type GL = WebGL2RenderingContext;

export interface Program { prog: WebGLProgram; u: Record<string, WebGLUniformLocation | null>; }

function compile(gl: GL, type: number, src: string, name: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) || '';
    const lines = src.split('\n').map((l, i) => `${String(i + 1).padStart(3)}: ${l}`).join('\n');
    throw new Error(`shader ${name} failed:\n${log}\n${lines}`);
  }
  return s;
}

/** Compiles a program and looks up every uniform it declares. */
export function program(gl: GL, vs: string, fs: string, name: string): Program {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs, name + '.vs'));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs, name + '.fs'));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program ${name}: ${gl.getProgramInfoLog(p)}`);
  const u: Program['u'] = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i)!; const nm = info.name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, info.name); }
  return { prog: p, u };
}

/** RGBA8 texture from canvas-style ABGR pixels (0 = transparent), nearest filtering. */
export function texFromABGR(gl: GL, w: number, h: number, px: Uint32Array): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, w * h * 4));
  nearest(gl);
  return t;
}
export function nearest(gl: GL) {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
export function emptyTex(gl: GL, w: number, h: number, internal: number, format: number, type: number): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  nearest(gl);
  return t;
}

/** ABGR int (canvas pixel) or 0xRRGGBB → [r,g,b] in 0..1 */
export const rgbOfABGR = (c: number): [number, number, number] => [(c & 255) / 255, ((c >> 8) & 255) / 255, ((c >> 16) & 255) / 255];
export const rgbOfHex = (c: number): [number, number, number] => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
export function flatRGB(list: [number, number, number][]): Float32Array { const a = new Float32Array(list.length * 3); list.forEach((c, i) => a.set(c, i * 3)); return a; }

/** Simple shelf packer for texture atlases. */
export class Shelf {
  x = 0; y = 0; rowH = 0;
  constructor(public w: number, public h: number) {}
  place(w: number, h: number): [number, number] | null {
    if (this.x + w > this.w) { this.x = 0; this.y += this.rowH + 1; this.rowH = 0; }
    if (this.y + h > this.h || w > this.w) return null;
    const p: [number, number] = [this.x, this.y]; this.x += w + 1; this.rowH = Math.max(this.rowH, h); return p;
  }
}
