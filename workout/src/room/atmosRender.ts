// The atmosphere renderer: DOM-free, so it can run inside a Web Worker on an OffscreenCanvas (the main thread never
// waits for a GL frame) or, where that is unsupported, on the page. See atmos.ts for what it draws and why.
import type { Cue } from './cue';

const VERT = `attribute vec2 p; varying vec2 vUv; void main(){ vUv = vec2(p.x*0.5+0.5, 0.5-p.y*0.5); gl_Position = vec4(p,0.,1.); }`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uA, uDA, uB, uDB;
uniform float uMix, uT, uSeed, uAspect, uZoom, uRot, uDof, uCone, uDust, uGrain, uBreath, uHalo;
uniform vec2 uRes, uImg, uDrift, uPar;
uniform vec4 uLA[6], uLB[6];
uniform float uFA[6], uFB[6];
uniform vec3 uLamp, uLampHot, uInk, uSoot, uAmb1, uAmb2, uAmb3;
uniform vec4 uScrim; // alpha at 0, .38, .75, 1
uniform vec3 uAmbA;   // alpha of the three ambient gradient stops
uniform float uSway;

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<2;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v*1.33; }

vec2 coverUv(vec2 s){
  float sc = max(uRes.x/uImg.x, uRes.y/uImg.y);
  vec2 k = uRes/(uImg*sc);
  vec2 c = s-0.5;
  float cr = cos(uRot), sr = sin(uRot);
  c = vec2(c.x*cr - c.y*sr*(uRes.y/uRes.x), c.x*sr*(uRes.x/uRes.y) + c.y*cr);
  return 0.5 + c*k/uZoom + uDrift;
}
vec3 grade(vec3 c){
  c *= 0.74;
  float l = dot(c, vec3(0.2126,0.7152,0.0722)); c = mix(vec3(l), c, 1.02);
  c = (c-0.5)*1.04+0.5;
  vec3 sp = vec3(dot(c,vec3(.393,.769,.189)), dot(c,vec3(.349,.686,.168)), dot(c,vec3(.272,.534,.131)));
  return clamp(mix(c, sp, 0.08), 0., 1.);
}
vec3 photo(sampler2D img, sampler2D dep, vec2 uv, out float d){
  d = texture2D(dep, uv).r;
  vec2 puv = uv + uPar*(d-0.35)*0.034;
  float r = uDof*pow(1.-d, 1.4)/uRes.y;
  vec3 c = texture2D(img, puv).rgb*0.28;
  vec2 o[6]; o[0]=vec2(1.,0.); o[1]=vec2(-.5,.87); o[2]=vec2(-.5,-.87); o[3]=vec2(.5,.87); o[4]=vec2(-1.,0.); o[5]=vec2(.5,-.87);
  if (uDof < 1.2) return grade(texture2D(img, puv).rgb);
  for(int i=0;i<6;i++) c += texture2D(img, puv + o[i]*r*vec2(uRes.y/uRes.x,1.)*(i<3?1.:2.)).rgb*0.12;
  return grade(c);
}
// light from one source at screen position L (xy), brightness b (z), window flag (w)
float lightAt(vec2 s, vec4 L, float f, float haze){
  if (L.z <= 0.) return 0.;
  vec2 v = (s - L.xy)*vec2(uAspect, 1.);
  float glow;
  if (L.w < .5) {
    vec2 ax = normalize(vec2((0.5-L.x)*0.18 + uSway, 1.));
    float along = dot(v, ax);
    float across = abs(v.x*ax.y - v.y*ax.x);
    float w = along*0.42*uCone + 0.01;
    float cone = smoothstep(w, w*0.2, across) * smoothstep(0., 0.04, along) * exp(-along*1.9) * step(0., along);
    glow = cone*(0.5+0.9*haze)*0.8;
  } else {
    vec2 ax = normalize(vec2(0.5, 1.25) - L.xy);
    float along = dot(v, ax);
    float across = abs(v.x*ax.y - v.y*ax.x);
    float ang = atan(across, max(along, 1e-3));
    float rays = 0.55 + 0.45*noise(vec2(ang*38., uT*0.08));
    float shaft = smoothstep(0.3*uCone, 0.04, ang) * smoothstep(0., 0.06, along) * exp(-along*1.5) * step(0., along);
    glow = shaft*rays*(0.6+0.7*haze)*0.2;
  }
  return glow*L.z*f;
}
float haloAt(vec2 s, vec4 L, float f){
  if (L.z <= 0.) return 0.;
  vec2 v = (s - L.xy)*vec2(uAspect, 1.);
  float r2 = dot(v, v);
  if (L.w > .5) return exp(-r2/0.02)*0.08*L.z*f*uHalo;
  return (exp(-r2/0.00045)*0.85 + exp(-r2/0.006)*0.28) * L.z * f * uHalo;
}
vec3 over(vec3 c, vec3 col, float a){ return mix(c, col, clamp(a,0.,1.)); }

void main(){
  vec2 s = vUv;
  vec2 uv = coverUv(s);
  float dA, dB;
  vec3 c = photo(uA, uDA, uv, dA);
  if (uMix > 0.001) { vec3 cb = photo(uB, uDB, uv, dB); c = mix(c, cb, uMix); }

  // the .ambient scrim (linear soot gradient, then two lamp-warm radial washes)
  float y = s.y;
  float a = y < .38 ? mix(uScrim.x, uScrim.y, y/.38) : y < .75 ? mix(uScrim.y, uScrim.z, (y-.38)/.37) : mix(uScrim.z, uScrim.w, (y-.75)/.25);
  c = over(c, uSoot, a);
  float r2 = length((s-vec2(.5,0.))/vec2(1.2,.7));
  c = over(c, uAmb3, uAmbA.z*clamp(1.-r2/.6,0.,1.)*uBreath);
  float r1 = length((s-vec2(.5,0.))/vec2(1.2,.55));
  vec3 a1 = r1 < .45 ? mix(uAmb1, uAmb2, r1/.45) : uAmb2;
  float a1a = r1 < .45 ? mix(uAmbA.x, uAmbA.y, r1/.45) : mix(uAmbA.y, 0., clamp((r1-.45)/.25,0.,1.));
  c = over(c, a1, a1a);

  // volumetric light, dust in the light, halation
  float haze = fbm(s*vec2(3.,5.) + vec2(uT*0.015, -uT*0.03));
  float lit = 0., halo = 0.;
  for (int i=0;i<6;i++){
    lit += lightAt(s, uLA[i], uFA[i], haze)*(1.-uMix) + lightAt(s, uLB[i], uFB[i], haze)*uMix;
    halo += haloAt(s, uLA[i], uFA[i])*(1.-uMix) + haloAt(s, uLB[i], uFB[i])*uMix;
  }
  float dust = 0.;
  vec2 q = s*vec2(uAspect,1.);
  for (int l=0;l<3;l++){
    float fl = float(l);
    vec2 g = q*(14.+fl*9.) + vec2(uT*(0.05+fl*0.03), uT*(0.11+fl*0.05)) + vec2(sin(uT*0.3+fl)*0.4, 0.);
    vec2 id = floor(g); vec2 f = fract(g)-0.5;
    float h = hash(id+fl*17.);
    vec2 off = (vec2(hash(id+3.1), hash(id+9.7))-0.5)*0.7;
    float sz = 0.045 + 0.05*h;
    float sp = smoothstep(sz, 0., length(f-off)) * step(0.62, h);
    dust += sp*(0.35+0.65*hash(id+floor(uT*0.5+h*4.)));
  }
  float field = lit*1.6 + 0.05;
  vec3 light = uLamp*lit*uCone + uLampHot*halo + uInk*dust*field*uDust*0.55;
  c = 1. - (1.-c)*(1.-clamp(light, 0., 1.));

  // breathing vignette, then 24 fps grain
  float vg = smoothstep(1.02 + 0.05*uBreath, 0.32, length((s-vec2(.5,.45))*vec2(1.,.92)));
  c *= mix(0.74, 1., vg);
  float n = hash(s*uRes + uSeed) - 0.5;
  c += n*uGrain*(1.-dot(c, vec3(.33))*0.6);
  gl_FragColor = vec4(c, 1.);
}`;


type Tex = { img: WebGLTexture; dep: WebGLTexture; w: number; h: number; lamps: [number, number, number, number][] };
export type Colours = { lamp: number[]; hot: number[]; ink: number[]; soot: number[]; amb: number[][]; ambA: number[]; scrim: number[] };
export type Msg =
  | { t: 'init'; canvas?: OffscreenCanvas; colours: Colours; w: number; h: number; scale: number; still: boolean }
  | { t: 'resize'; w: number; h: number }
  | { t: 'zone'; key: string; img: ImageBitmap; dep: ImageBitmap; lamps: Tex['lamps'] }
  | { t: 'show'; key: string }
  | { t: 'scroll'; y: number } | { t: 'gyro'; x: number; y: number } | { t: 'drag'; dx: number; dy: number }
  | { t: 'still'; v: boolean } | { t: 'visible'; v: boolean } | { t: 'cue'; c: Cue } | { t: 'dispose' };

const raf: (cb: (t: number) => void) => number = (globalThis as unknown as { requestAnimationFrame?: (cb: (t: number) => void) => number }).requestAnimationFrame?.bind(globalThis)
  ?? ((cb) => setTimeout(() => cb(performance.now()), 16) as unknown as number);
const caf: (id: number) => void = (globalThis as unknown as { cancelAnimationFrame?: (id: number) => void }).cancelAnimationFrame?.bind(globalThis) ?? ((id) => clearTimeout(id));

export class Renderer {
  private gl: WebGLRenderingContext;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private texs = new Map<string, Tex>();
  private A: Tex | null = null;
  private B: Tex | null = null;
  private mix = 0;
  private mixStart = 0;
  private pendingB: Tex | null = null;
  private raf = 0;
  private t0 = performance.now();
  private par = { x: 0, y: 0, tx: 0, ty: 0 };
  private gyro = { x: 0, y: 0 };
  private drag = { x: 0, y: 0 };
  private scroll = 0;
  private dof = 0;
  private zoom = { v: 1, from: 1, to: 1, start: 0, dur: 1, ease: (k: number) => k };
  private dolly = 0;
  private cone = { v: 1, from: 1, to: 1, start: 0, dur: 1 };
  private strike = 0;
  private sway = { a: 0, v: 0 };
  private flare = 0;
  private drawn = false;
  private still: boolean;
  private visible = true;
  private cssW: number;
  private lastDraw = 0;
  // frame-time guard: a device that cannot hold the layer smoothly gets a still, lit room
  private samples: number[] = [];
  private prevRaf = 0;
  private slow = false;
  private moving = false;

  constructor(private canvas: HTMLCanvasElement | OffscreenCanvas, colours: Colours, w: number, h: number, private scale: number, still: boolean, private onFirst: () => void) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'default' }) as WebGLRenderingContext | null;
    if (!gl) throw new Error('no webgl');
    this.gl = gl;
    this.still = still;
    this.cssW = w;
    const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) ?? 'shader'); return o; };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    gl.useProgram(p);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uA', 'uDA', 'uB', 'uDB', 'uMix', 'uT', 'uSeed', 'uAspect', 'uZoom', 'uRot', 'uDof', 'uCone', 'uDust', 'uGrain', 'uBreath', 'uHalo', 'uRes', 'uImg', 'uDrift', 'uPar', 'uLA', 'uLB', 'uFA', 'uFB', 'uLamp', 'uLampHot', 'uInk', 'uSoot', 'uAmb1', 'uAmb2', 'uAmb3', 'uScrim', 'uAmbA', 'uSway'])
      this.u[n] = gl.getUniformLocation(p, n);
    gl.uniform1i(this.u.uA, 0); gl.uniform1i(this.u.uDA, 1); gl.uniform1i(this.u.uB, 2); gl.uniform1i(this.u.uDB, 3);
    const c = colours, v3 = (k: string, a: number[]) => gl.uniform3f(this.u[k], a[0], a[1], a[2]);
    v3('uLamp', c.lamp); v3('uLampHot', c.hot); v3('uInk', c.ink); v3('uSoot', c.soot);
    if (c.amb.length === 3) { v3('uAmb1', c.amb[0]); v3('uAmb2', c.amb[1]); v3('uAmb3', c.amb[2]); v3('uAmbA', c.ambA); }
    gl.uniform4f(this.u.uScrim, c.scrim[0], c.scrim[1], c.scrim[2], c.scrim[3]);
    this.resize(w, h);
  }

  handle(m: Msg) {
    switch (m.t) {
      case 'resize': this.resize(m.w, m.h); break;
      case 'zone': this.texs.set(m.key, this.upload(m)); break;
      case 'show': { const t = this.texs.get(m.key); if (!t) return; if (!this.A) this.A = t; else if (this.A !== t || this.B) this.pendingB = t; break; }
      case 'scroll': this.scroll = m.y; if (this.slow) return; break;
      case 'gyro': this.gyro = { x: m.x, y: m.y }; break;
      case 'drag': if (this.slow) return; this.drag.x += m.dx; this.drag.y += m.dy; break;
      case 'still': this.still = m.v; break;
      case 'visible': this.visible = m.v; break;
      case 'cue': this.cue(m.c); break;
      case 'dispose': caf(this.raf); this.raf = 0; this.gl.getExtension('WEBGL_lose_context')?.loseContext(); return;
      default: break;
    }
    this.kick();
  }

  private resize(w: number, h: number) {
    this.cssW = w;
    this.canvas.width = Math.round(w * this.scale); this.canvas.height = Math.round(h * this.scale);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  private upload(m: { img: ImageBitmap; dep: ImageBitmap; lamps: Tex['lamps'] }): Tex {
    const gl = this.gl;
    const mk = (src: ImageBitmap, mono: boolean) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, mono ? gl.LUMINANCE : gl.RGB, mono ? gl.LUMINANCE : gl.RGB, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const t = { img: mk(m.img, false), dep: mk(m.dep, true), w: m.img.width, h: m.img.height, lamps: m.lamps };
    m.img.close?.(); m.dep.close?.();
    return t;
  }
  private cue(c: Cue) {
    const now = performance.now();
    const still = this.still;
    if (c === 'coldopen' && !still) {
      this.zoom = { v: 1.1, from: 1.1, to: 1, start: now, dur: 2600, ease: (k) => 1 - Math.pow(1 - k, 3) };
      this.cone = { v: 0, from: 0, to: 1, start: now + 650, dur: 1100 };
      this.strike = now;
    }
    if (c === 'dolly' && !still) {
      this.dolly = now;
      this.zoom = { v: this.zoom.v, from: 1, to: 1.24, start: now, dur: 430, ease: (k) => k * k * k };
    }
    if (c === 'settle' && !still) this.zoom = { v: 0.96, from: 0.96, to: 1, start: now, dur: 900, ease: (k) => 1 - Math.pow(1 - k, 3) };
    if (c === 'impact' && !still) { this.sway.v += 0.9; this.strike = now - 1500; }
    if (c === 'pr' && !still) { this.sway.v += 2.2; this.flare = now; }
    this.kick();
  }

  private flick(i: number, t: number) {
    const n = (x: number) => Math.sin(x) * 0.5 + Math.sin(x * 2.31 + 1.7) * 0.3 + Math.sin(x * 5.13 + 0.4) * 0.2;
    let f = 1 + n(t * 1.7 + i * 11) * 0.05 + n(t * 9 + i * 3) * 0.018;
    // rare stutter: a filament catching, ~once every 9 s per lamp
    const cyc = (t + i * 3.7) % 9.3;
    if (cyc < 0.22) f *= cyc < 0.07 || (cyc > 0.13 && cyc < 0.17) ? 0.55 : 0.92;
    return f;
  }

  kick() { if (!this.raf) this.raf = raf(this.frame); }

  private frame = (nowMs: number) => {
    this.raf = 0;
    if (!this.A || !this.visible) return;
    if (this.prevRaf && !this.slow && this.samples.length < 8) {
      this.samples.push(nowMs - this.prevRaf);
      if (this.samples.length === 8) { const m = [...this.samples].sort((a, b) => a - b)[4]; if (m > 34) { this.slow = true; this.par.tx = this.par.x; this.par.ty = this.par.y; } }
    }
    this.prevRaf = nowMs;
    // ambient life (grain, dust, flicker, drift) runs at 24 fps like film; camera moves and parallax get every frame
    if (!this.moving && this.drawn && nowMs - this.lastDraw < 1000 / 24 - 2) { this.kick(); return; }
    this.lastDraw = nowMs;
    const gl = this.gl, u = this.u, still = this.still || this.slow;
    const t = still ? 4.2 : (nowMs - this.t0) / 1000;
    let animating = !still;

    // camera: zoom curves (cold open push, dolly through the room), handheld drift, tiny roll
    if (this.slow) { this.zoom.start = -1e9; this.cone.start = -1e9; this.strike = 0; this.flare = 0; this.sway = { a: 0, v: 0 }; if (this.dolly) this.dolly = 1; }
    const z = this.zoom; const zk = Math.min(1, Math.max(0, (nowMs - z.start) / z.dur));
    this.zoom.v = z.from + (z.to - z.from) * z.ease(zk);
    if (this.dolly && zk >= 1 && z.to > 1.1) {
      // the dolly peaked: the next room takes over and lands from a slight push
      if (this.pendingB) { this.B = this.pendingB; this.pendingB = null; this.mix = 0; this.mixStart = nowMs; }
      this.zoom = { v: 1.1, from: 1.1, to: 1, start: nowMs, dur: 760, ease: (k) => 1 - Math.pow(1 - k, 3) };
      this.dolly = 0;
    }
    if (this.pendingB && !this.dolly) { this.B = this.pendingB; this.pendingB = null; this.mix = 0; this.mixStart = nowMs; }
    if (this.B) {
      this.mix = Math.min(1, (nowMs - this.mixStart) / (still ? 1 : 560));
      if (this.slow) this.mix = 1;
      if (this.mix >= 1) { this.A = this.B; this.B = null; this.mix = 0; }
      animating = true;
    }
    const drift = still ? [0, 0, 0] : [Math.sin(t * 0.31) * 0.0035 + Math.sin(t * 0.83 + 1) * 0.0015, Math.sin(t * 0.27 + 2) * 0.003 + Math.sin(t * 0.71) * 0.0012, Math.sin(t * 0.19 + 0.5) * 0.0028];

    // parallax: gyro + drag (springs back) + scroll
    this.drag.x *= 0.93; this.drag.y *= 0.93;
    if (!this.slow) this.par.tx = (still ? 0 : this.gyro.x) + this.drag.x;
    if (!this.slow) this.par.ty = (still ? 0 : this.gyro.y) + this.drag.y - Math.min(1.2, this.scroll / 700);
    this.par.x += (this.par.tx - this.par.x) * 0.12; this.par.y += (this.par.ty - this.par.y) * 0.12;
    if (Math.abs(this.par.tx - this.par.x) > 0.001 || Math.abs(this.par.ty - this.par.y) > 0.001) animating = true;
    const dofT = 0.8 + Math.min(1, this.scroll / 500) * 3.2;
    this.dof += (dofT - this.dof) * 0.15;

    // lamps: a damped sway after impacts, the cones' sweep-in, cold-open strike, PR flare
    this.sway.v += -this.sway.a * 0.06; this.sway.v *= 0.9; this.sway.a += this.sway.v * 0.016;
    if (Math.abs(this.sway.a) > 0.0005 || Math.abs(this.sway.v) > 0.0005) animating = true;
    const ck = Math.min(1, Math.max(0, (nowMs - this.cone.start) / this.cone.dur));
    const coneV = this.cone.from + (this.cone.to - this.cone.from) * (1 - Math.pow(1 - ck, 3));
    const sk = (nowMs - this.strike) / 1000;
    const strikeF = this.strike && sk < 1.4 ? (sk < 0.08 ? 0 : sk < 0.14 ? 1.3 : sk < 0.3 ? 0.15 : sk < 0.38 ? 1 : sk < 0.5 ? 0.4 : sk < 1.4 ? 0.7 + 0.3 * Math.min(1, (sk - 0.5) / 0.9) : 1) : 1;
    const fk = (nowMs - this.flare) / 1000;
    const flareF = this.flare && fk < 1.6 ? 1 + 0.9 * Math.exp(-fk * 2.6) * (fk < 0.05 ? fk / 0.05 : 1) : 1;

    const W = this.canvas.width, H = this.canvas.height;
    const lampsTo = (tex: Tex | null, base: number) => {
      const v = new Float32Array(24), f = new Float32Array(6);
      if (!tex) return { v, f };
      const sc = Math.max(W / tex.w, H / tex.h); const kx = W / (tex.w * sc), ky = H / (tex.h * sc);
      tex.lamps.slice(0, 6).forEach((l, i) => {
        const sx = 0.5 + (l[0] - 0.5 - drift[0]) * this.zoom.v / kx, sy = 0.5 + (l[1] - 0.5 - drift[1]) * this.zoom.v / ky;
        v.set([sx, sy, l[2] * (l[3] ? 0.9 : 1), l[3]], i * 4);
        f[i] = (still ? 1 : this.flick(i + base, t)) * strikeF * flareF;
      });
      return { v, f };
    };
    const la = lampsTo(this.A, 0), lb = lampsTo(this.B, 6);

    gl.uniform2f(u.uRes, W, H);
    gl.uniform2f(u.uImg, this.A.w, this.A.h);
    gl.uniform1f(u.uAspect, W / H);
    gl.uniform1f(u.uT, t);
    gl.uniform1f(u.uSeed, still ? 1 : Math.floor(t * 24) * 7.13);
    gl.uniform1f(u.uZoom, this.zoom.v * (1 + drift[2]));
    gl.uniform1f(u.uRot, still ? 0 : Math.sin(t * 0.23) * 0.0035);
    gl.uniform2f(u.uDrift, drift[0], drift[1]);
    gl.uniform2f(u.uPar, this.par.x, this.par.y);
    gl.uniform1f(u.uDof, this.dof * (W / this.cssW));
    gl.uniform1f(u.uCone, coneV * (0.9 + (flareF - 1) * 0.4));
    gl.uniform1f(u.uDust, 1);
    gl.uniform1f(u.uGrain, 0.055);
    gl.uniform1f(u.uHalo, 1);
    gl.uniform1f(u.uBreath, 1 + Math.sin(t * 0.42) * 0.35);
    gl.uniform1f(u.uSway, this.sway.a * 0.35);
    gl.uniform1f(u.uMix, this.mix);
    gl.uniform4fv(u.uLA, la.v); gl.uniform4fv(u.uLB, lb.v); gl.uniform1fv(u.uFA, la.f); gl.uniform1fv(u.uFB, lb.f);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.A.img);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.A.dep);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, (this.B ?? this.A).img);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, (this.B ?? this.A).dep);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!this.drawn) { this.drawn = true; this.onFirst(); }
    this.moving = zk < 1 || ck < 1 || !!this.dolly || !!this.B || Math.abs(this.par.tx - this.par.x) > 0.002 || Math.abs(this.par.ty - this.par.y) > 0.002 || Math.abs(this.sway.v) > 0.002;
    if (animating || this.moving) this.kick();
  };

}
