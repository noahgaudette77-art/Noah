// The atmosphere layer: one full-screen WebGL pass that renders the room photo as a lit, breathing space.
//  - the photo, graded exactly like the CSS `.room-photo` filter, with 2.5D parallax from its depth map
//    (gyro, touch drag and scroll) and depth-of-field that deepens as content scrolls over it
//  - the `.ambient` scrim, rebuilt from the colours read off the live CSS
//  - volumetric cones under each lamp, light shafts from the windows, dust drifting through the light,
//    noise-driven flicker, halation around the bulbs, 24 fps film grain, a handheld drift and a breathing vignette
// Every light colour is read from the existing CSS tokens at runtime; nothing here introduces a new colour.
// Clean mode never starts this layer. Reduced motion / battery saver render it still (no drift, dust or flicker).
import { onGyro, requestGyro } from './gyro';
import { LAMPS } from './lamps.gen';
import { type Cue, onCue } from './cue';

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

type Zone = { photo: string; depth: string; lamps: [number, number, number, number][] };
type Tex = { img: WebGLTexture; dep: WebGLTexture; w: number; h: number; lamps: Zone['lamps'] };

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function rgb(c: string): [number, number, number, number] {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) { const p = m[1].split(',').map((x) => parseFloat(x)); return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] ?? 1]; }
  const h = c.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255, 1];
}

export class Atmos {
  private gl: WebGLRenderingContext;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private cache = new Map<string, Promise<Tex>>();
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
  private off: (() => void)[] = [];
  onFirstFrame: () => void = () => {};
  private drawn = false;

  constructor(private canvas: HTMLCanvasElement, private still: () => boolean, private scale: number) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, powerPreference: 'default' });
    if (!gl) throw new Error('no webgl');
    this.gl = gl;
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
    this.colours();
    this.resize();
    const ro = () => this.resize();
    addEventListener('resize', ro); this.off.push(() => removeEventListener('resize', ro));
    const sc = () => { this.scroll = scrollY; if (!this.slow) this.kick(); };
    addEventListener('scroll', sc, { passive: true }); this.off.push(() => removeEventListener('scroll', sc));
    // touch drag nudges the room; iOS needs a tap before the gyro may be asked for
    let last: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { last = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => { if (!last || !e.buttons || this.slow) return; this.drag.x += (e.clientX - last.x) / innerWidth * 1.6; this.drag.y += (e.clientY - last.y) / innerHeight * 0.8; last = { x: e.clientX, y: e.clientY }; this.kick(); };
    const up = () => { last = null; void requestGyro(); };
    addEventListener('pointerdown', down, { passive: true }); addEventListener('pointermove', move, { passive: true }); addEventListener('pointerup', up, { passive: true });
    this.off.push(() => { removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); });
    this.off.push(onGyro((y, p2) => { this.gyro.x = Math.max(-1, Math.min(1, y / 14)); this.gyro.y = Math.max(-1, Math.min(1, p2 / 14)); this.kick(); }));
    this.off.push(onCue((c) => this.cue(c)));
    const vis = () => { if (!document.hidden) this.kick(); };
    document.addEventListener('visibilitychange', vis); this.off.push(() => document.removeEventListener('visibilitychange', vis));
  }

  /** Every colour comes from the live CSS: lamp tokens and the `.ambient` scrim's own gradient stops. */
  private colours() {
    const gl = this.gl;
    const lamp = rgb(css('--amber')), hot = rgb(css('--amber-core')), ink = rgb(css('--amber-ink')), soot = rgb(css('--soot'));
    gl.uniform3f(this.u.uLamp, lamp[0], lamp[1], lamp[2]);
    gl.uniform3f(this.u.uLampHot, hot[0], hot[1], hot[2]);
    gl.uniform3f(this.u.uInk, ink[0], ink[1], ink[2]);
    gl.uniform3f(this.u.uSoot, soot[0], soot[1], soot[2]);
    const probe = document.createElement('div'); probe.className = 'ambient'; probe.style.visibility = 'hidden';
    document.body.appendChild(probe);
    // `transparent` stops compute to fully transparent black: drop them, keep the real colours in CSS order
    const stops = (getComputedStyle(probe).backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(rgb).filter((c) => c[3] > 0);
    probe.remove();
    // order in the CSS: radial 1 (two stops), radial 2 (one stop), linear (four stops)
    const [a1, a2, a3, s0, s1, s2, s3] = stops;
    if (a1 && a2 && a3) {
      gl.uniform3f(this.u.uAmb1, a1[0], a1[1], a1[2]); gl.uniform3f(this.u.uAmb2, a2[0], a2[1], a2[2]); gl.uniform3f(this.u.uAmb3, a3[0], a3[1], a3[2]);
      gl.uniform3f(this.u.uAmbA, a1[3], a2[3], a3[3]);
    }
    gl.uniform4f(this.u.uScrim, s0?.[3] ?? 0.05, s1?.[3] ?? 0.55, s2?.[3] ?? 0.92, s3?.[3] ?? 1);
  }

  private resize() {
    const w = innerWidth, h = innerHeight, s = this.scale;
    this.canvas.width = Math.round(w * s); this.canvas.height = Math.round(h * s);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.kick();
  }

  private texture(src: string, mono = false): Promise<{ tex: WebGLTexture; w: number; h: number }> {
    return new Promise((res, rej) => {
      const img = new Image(); img.decoding = 'async'; img.src = src;
      img.onerror = rej;
      img.onload = () => img.decode().catch(() => undefined).then(() => {
        const gl = this.gl, t = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, mono ? gl.LUMINANCE : gl.RGB, mono ? gl.LUMINANCE : gl.RGB, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        res({ tex: t, w: img.naturalWidth, h: img.naturalHeight });
      });
    });
  }
  load(z: Zone): Promise<Tex> {
    let p = this.cache.get(z.photo);
    if (!p) {
      p = Promise.all([this.texture(z.photo), this.texture(z.depth, true)]).then(([a, d]) => ({ img: a.tex, dep: d.tex, w: a.w, h: a.h, lamps: z.lamps }));
      this.cache.set(z.photo, p);
    }
    return p;
  }

  /** Show a zone: the first one appears at once; later ones crossfade in (held until a dolly peaks). */
  async show(z: Zone) {
    const t = await this.load(z);
    if (!this.A) { this.A = t; this.kick(); return; }
    if (this.A === t && !this.B) return;
    this.pendingB = t;
    this.kick();
  }

  private cue(c: Cue) {
    const now = performance.now();
    const still = this.still();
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

  kick() { if (!this.raf) this.raf = requestAnimationFrame(this.frame); }
  private lastDraw = 0;
  // frame-time guard: if this device cannot hold the ambient layer smoothly, it goes still (camera moves still run)
  private samples: number[] = [];
  private prevRaf = 0;
  private slow = false;
  private moving = false;

  private frame = (nowMs: number) => {
    this.raf = 0;
    if (!this.A || document.hidden) return;
    if (this.prevRaf && !this.slow && this.samples.length < 20) {
      this.samples.push(nowMs - this.prevRaf);
      if (this.samples.length === 20) { const m = [...this.samples].sort((a, b) => a - b)[10]; if (m > 34) { this.slow = true; this.par.tx = this.par.x; this.par.ty = this.par.y; } }
    }
    this.prevRaf = nowMs;
    // ambient life (grain, dust, flicker, drift) runs at 24 fps like film; camera moves and parallax get every frame
    if (!this.moving && this.drawn && nowMs - this.lastDraw < 1000 / 24 - 2) { this.kick(); return; }
    this.lastDraw = nowMs;
    const gl = this.gl, u = this.u, still = this.still() || this.slow;
    const t = still ? 4.2 : (nowMs - this.t0) / 1000;
    let animating = !still;

    // camera: zoom curves (cold open push, dolly through the room), handheld drift, tiny roll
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
    gl.uniform1f(u.uDof, this.dof * (W / innerWidth));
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
    if (!this.drawn) { this.drawn = true; this.onFirstFrame(); }
    this.moving = zk < 1 || ck < 1 || !!this.dolly || !!this.B || Math.abs(this.par.tx - this.par.x) > 0.002 || Math.abs(this.par.ty - this.par.y) > 0.002 || Math.abs(this.sway.v) > 0.002;
    if (animating || this.moving) this.kick();
  };

  dispose() {
    cancelAnimationFrame(this.raf); this.raf = 0;
    this.off.forEach((f) => f());
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

export const zoneFiles = (photo: string): Zone => {
  const id = photo.split('/').pop()!.replace(/\.\w+$/, '');
  return { photo, depth: `assets/art/depth/${id}.webp`, lamps: LAMPS[id] ?? [] };
};
