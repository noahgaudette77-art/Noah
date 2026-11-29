// The atmosphere layer: one full-screen WebGL pass that renders the room photo as a lit, breathing space.
//  - the photo, graded exactly like the CSS `.room-photo` filter, with 2.5D parallax from its depth map
//    (gyro, touch drag and scroll) and depth-of-field that deepens as content scrolls over it
//  - the `.ambient` scrim, rebuilt from the colours read off the live CSS
//  - volumetric cones under each lamp, light shafts from the windows, dust drifting through the light,
//    noise-driven flicker, halation around the bulbs, 24 fps film grain, a handheld drift and a breathing vignette
// Every light colour is read from the existing CSS tokens at runtime; nothing here introduces a new colour.
// Rendering runs in a Web Worker on an OffscreenCanvas where supported, so GL frames never block a tap; otherwise
// on the page. Clean mode never starts this layer. Reduced motion / battery saver render it still.
import { onGyro, requestGyro } from './gyro';
import { LAMPS } from './lamps.gen';
import { onCue } from './cue';
import { type Colours, type Msg, Renderer } from './atmosRender';

type Zone = { photo: string; depth: string; lamps: [number, number, number, number][] };

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function rgb(c: string): [number, number, number, number] {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) { const p = m[1].split(',').map((x) => parseFloat(x)); return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] ?? 1]; }
  const h = c.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255, 1];
}
/** Every colour comes from the live CSS: lamp tokens and the `.ambient` scrim's own gradient stops. */
function readColours(): Colours {
  const probe = document.createElement('div'); probe.className = 'ambient'; probe.style.visibility = 'hidden';
  document.body.appendChild(probe);
  // `transparent` stops compute to fully transparent black: drop them, keep the real colours in CSS order
  const stops = (getComputedStyle(probe).backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(rgb).filter((x) => x[3] > 0);
  probe.remove();
  // order in the CSS: radial 1 (two stops), radial 2 (one stop), linear (four stops)
  const [a1, a2, a3, s0, s1, s2, s3] = stops;
  return {
    lamp: rgb(css('--amber')), hot: rgb(css('--amber-core')), ink: rgb(css('--amber-ink')), soot: rgb(css('--soot')),
    amb: a1 && a2 && a3 ? [a1, a2, a3] : [], ambA: a1 && a2 && a3 ? [a1[3], a2[3], a3[3]] : [0, 0, 0],
    scrim: [s0?.[3] ?? 0.05, s1?.[3] ?? 0.55, s2?.[3] ?? 0.92, s3?.[3] ?? 1],
  };
}
async function bitmap(src: string) {
  const b = await (await fetch(src)).blob();
  return createImageBitmap(b);
}

export class Atmos {
  private post: (m: Msg, transfer?: Transferable[]) => void;
  private worker: Worker | null = null;
  private local: Renderer | null = null;
  private sent = new Map<string, Promise<void>>();
  private off: (() => void)[] = [];
  onFirstFrame: () => void = () => {};

  constructor(canvas: HTMLCanvasElement, private still: () => boolean, scale: number) {
    const colours = readColours();
    const init = { colours, w: innerWidth, h: innerHeight, scale, still: still() };
    if ('transferControlToOffscreen' in canvas && typeof Worker !== 'undefined') {
      const off = canvas.transferControlToOffscreen();
      const w = new Worker(new URL('./atmos.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { if (e.data === 'first') this.onFirstFrame(); };
      w.postMessage({ t: 'init', canvas: off, ...init }, [off]);
      this.worker = w;
      this.post = (m, tr) => w.postMessage(m, tr ?? []);
    } else {
      this.local = new Renderer(canvas, colours, init.w, init.h, scale, init.still, () => this.onFirstFrame());
      this.post = (m) => this.local!.handle(m);
    }
    const ro = () => this.post({ t: 'resize', w: innerWidth, h: innerHeight });
    addEventListener('resize', ro); this.off.push(() => removeEventListener('resize', ro));
    const sc = () => this.post({ t: 'scroll', y: scrollY });
    addEventListener('scroll', sc, { passive: true }); this.off.push(() => removeEventListener('scroll', sc));
    // touch drag nudges the room; iOS needs a tap before the gyro may be asked for
    let last: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { last = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => { if (!last || !e.buttons) return; this.post({ t: 'drag', dx: (e.clientX - last.x) / innerWidth * 1.6, dy: (e.clientY - last.y) / innerHeight * 0.8 }); last = { x: e.clientX, y: e.clientY }; };
    const up = () => { last = null; void requestGyro(); };
    addEventListener('pointerdown', down, { passive: true }); addEventListener('pointermove', move, { passive: true }); addEventListener('pointerup', up, { passive: true });
    this.off.push(() => { removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); });
    this.off.push(onGyro((y, p) => this.post({ t: 'gyro', x: Math.max(-1, Math.min(1, y / 14)), y: Math.max(-1, Math.min(1, p / 14)) })));
    this.off.push(onCue((c) => this.post({ t: 'cue', c })));
    const vis = () => this.post({ t: 'visible', v: !document.hidden });
    document.addEventListener('visibilitychange', vis); this.off.push(() => document.removeEventListener('visibilitychange', vis));
  }

  /** Decode a zone's photo and depth map (off the main thread where the browser can) and hand them to the renderer. */
  load(z: Zone): Promise<void> {
    let p = this.sent.get(z.photo);
    if (!p) {
      p = Promise.all([bitmap(z.photo), bitmap(z.depth)]).then(([img, dep]) => this.post({ t: 'zone', key: z.photo, img, dep, lamps: z.lamps }, [img, dep]));
      this.sent.set(z.photo, p);
    }
    return p;
  }
  /** Show a zone: the first one appears at once; later ones crossfade in (held until a dolly peaks). */
  async show(z: Zone) { await this.load(z); this.post({ t: 'show', key: z.photo }); }
  kick() { this.post({ t: 'still', v: this.still() }); }
  dispose() {
    this.off.forEach((f) => f());
    this.post({ t: 'dispose' });
    this.worker?.terminate();
  }
}

export const zoneFiles = (photo: string): Zone => {
  const id = photo.split('/').pop()!.replace(/\.\w+$/, '');
  return { photo, depth: `assets/art/depth/${id}.webp`, lamps: LAMPS[id] ?? [] };
};
