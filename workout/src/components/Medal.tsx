// THE MEDAL (DESIGN.md section 5; taste board rows 7 and 9). One silhouette for the whole system: a rendered
// object lit by the lamp, in iron, brass or blood wax. Only the material and the figure stamped into its plain
// centre field change.
//
//   <Medal kind="brass" figure={40} size={272} spin sweep />
//
//   figure   struck into the field in Bodoni, sized to the field: raised relief in the medal's own metal, its upper
//            bevels lit by the lamp and its lower bevels in shadow (pressed in, on the wax seal)
//   spin     one turn on the 24-frame turntable sheet (the `cinematic` token along the weight curve), settling on
//            the front. It starts after `delay` ms. Reduced motion, Save-Data or a sheet that is not decoded in
//            time show the still: the medal is never blank.
//   sweep    one specular pass across the face, clipped to the object, after `sweepDelay` ms
//   earned   false draws the same silhouette as a 1 px bone outline at 30%: the outer rim and its bevel, the rim's
//            inner step and the field's edge, in the render's proportions. Never a padlock.
//
// Layout and the engraving live in src/screens/moments.css. Only transform and opacity move.
import { type CSSProperties, useEffect, useId, useRef } from 'react';
import { bezier } from '../motion/Odometer';
import { ease, ms, reducedMotion } from '../motion/tokens';
import '../screens/moments.css';

export type MedalKind = 'iron' | 'brass' | 'seal';

const DIR = `${import.meta.env.BASE_URL}assets/objects/renders/`;
const FILE: Record<MedalKind, string> = { iron: 'medal-iron', brass: 'medal-brass', seal: 'seal' };
/** The still, the half-size still and the turntable sheet of a medal. */
export const medalArt = (kind: MedalKind) => ({ full: `${DIR}${FILE[kind]}.webp`, half: `${DIR}${FILE[kind]}@512.webp`, spin: `${DIR}${FILE[kind]}-spin.webp` });

/** the turntable: 6 columns by 4 rows, one full turn */
const COLS = 6, ROWS = 4, FRAMES = COLS * ROWS;
/** past this angle the sheet hands over to the still, which turns the last of the way face on */
const HANDOVER = 315;
const weight = bezier(ease.weight);

const sheets = new Map<string, { ready: boolean; done: Promise<boolean> }>();
/** Fetch and decode a medal's turntable ahead of its moment. Safe to call often. */
export function preloadMedal(kind: MedalKind): Promise<boolean> {
  const url = medalArt(kind).spin;
  let s = sheets.get(url);
  if (!s && typeof Image !== 'undefined') {
    const img = new Image();
    const entry = { ready: false, done: Promise.resolve(false) };
    img.src = url;
    entry.done = (img.decode ? img.decode() : new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; }))
      .then(() => { entry.ready = true; return true; }, () => false);
    sheets.set(url, s = entry);
  }
  return s ? s.done : Promise.resolve(false);
}

const figureText = (f: string | number) => (typeof f === 'number' ? String(+f.toFixed(1)) : f);

/** The rings of the render, as a share of the box (measured from the 1024 px stills): the outer edge of the rim and
 *  the foot of its bevel, the rim's inner step and the edge of the field. */
const RINGS = [40.5, 38.2, 31, 28.9];
/** A medal not earned yet: the same silhouette, drawn as 1 px lines, with the coin's edge showing at the lower right
 *  where the render shows its thickness. */
function Ghost() {
  const id = `mg${useId().replace(/:/g, '')}`;
  return (
    <svg className="medal-ghost" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
        <rect width="100" height="100" fill="#fff" stroke="none" />
        <circle cx="50" cy="50" r={RINGS[0]} fill="#000" stroke="none" />
      </mask>
      <circle cx="50.7" cy="51.2" r={RINGS[0]} mask={`url(#${id})`} />
      {RINGS.map((r) => <circle key={r} cx="50" cy="50" r={r} />)}
    </svg>
  );
}

export interface MedalProps {
  kind?: MedalKind;
  /** what is stamped in the field: a weight, a count */
  figure?: string | number;
  /** the box, in px. The object fills about four fifths of it; the rest is its own shadow. */
  size?: number;
  spin?: boolean;
  /** ms before the turn starts */
  delay?: number;
  sweep?: boolean;
  /** ms before the specular pass */
  sweepDelay?: number;
  earned?: boolean;
  /** read to assistive tech; without it the medal is decoration */
  label?: string;
  className?: string;
}

export function Medal({ kind = 'iron', figure, size = 96, spin = false, delay = 0, sweep = false, sweepDelay = 0, earned = true, label, className = '' }: MedalProps) {
  const art = medalArt(kind);
  const root = useRef<HTMLSpanElement>(null);
  const face = useRef<HTMLSpanElement>(null);
  const sheet = useRef<HTMLSpanElement>(null);
  const text = figure == null ? '' : figureText(figure);

  useEffect(() => {
    const el = root.current, f = face.current, sh = sheet.current;
    if (!spin || !earned || !el || !f || !sh || reducedMotion()) return;
    let raf = 0, t0 = 0, dead = false;
    void preloadMedal(kind);
    const rest = () => { delete el.dataset.turn; f.style.transform = ''; f.style.opacity = ''; };
    const frame = (t: number) => {
      if (dead) return;
      if (!t0) t0 = t;
      const deg = weight((t - t0) / ms.cinematic) * 360;
      if (deg >= 359.9) { rest(); return; }
      const c = Math.cos((deg * Math.PI) / 180);
      if (deg < HANDOVER) {
        // the sheet carries the turn; the face (and its figure) shows only while the front is towards us
        const n = Math.min(FRAMES - 1, Math.round(deg / (360 / FRAMES)));
        sh.style.transform = `translate(${(-(n % COLS) * 100) / COLS}%, ${(-Math.floor(n / COLS) * 100) / ROWS}%)`;
        el.dataset.turn = 'sheet';
        f.style.opacity = c > 0.08 ? '1' : '0';
      } else {
        el.dataset.turn = 'face';
        f.style.opacity = '1';
      }
      f.style.transform = `scaleX(${Math.max(0.02, c).toFixed(4)})`;
      raf = requestAnimationFrame(frame);
    };
    const timer = window.setTimeout(() => {
      // a sheet that is not decoded by now is skipped: the still is already there
      if (!sheets.get(art.spin)?.ready) return;
      raf = requestAnimationFrame(frame);
    }, delay);
    return () => { dead = true; clearTimeout(timer); cancelAnimationFrame(raf); rest(); };
  }, [spin, earned, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const style = { ['--medal' as string]: `${size}px`, ['--medal-sweep-at' as string]: `${sweepDelay}ms` } as CSSProperties;
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  const len = Math.min(5, Math.max(1, text.length));

  if (!earned) {
    return (
      <span className={`medal is-ghost ${className}`} data-kind={kind} style={style} {...a11y}>
        <Ghost />
        {text && <span className="medal-fig" data-len={len}>{text}</span>}
      </span>
    );
  }
  return (
    <span ref={root} className={`medal ${className}`} data-kind={kind} style={style} {...a11y}>
      {spin && <span className="medal-reel"><span ref={sheet} className="medal-sheet" style={{ backgroundImage: `url(${art.spin})` }} /></span>}
      <span ref={face} className="medal-face">
        <img className="medal-still" src={size > 256 ? art.full : art.half} srcSet={`${art.half} 512w, ${art.full} 1024w`} sizes={`${size}px`} alt="" width={size} height={size} decoding="async" draggable={false} />
        {text && <span className="medal-fig" data-len={len}>{text}</span>}
        {sweep && <span className="medal-sweep"><i /></span>}
      </span>
    </span>
  );
}
