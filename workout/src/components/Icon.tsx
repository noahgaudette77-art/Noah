// One icon family, drawn for this product (DESIGN.md section 5). The glyphs live in ./icons/glyphs.ts.
// Names stay stable across the app: every older name still resolves (see ALIASES there).
import { useId, useState, type CSSProperties, type SVGProps } from 'react';
import { resolveIcon, type IconName, type IconWeight } from './icons/glyphs';
import './icons.css';

export type { IconName, IconWeight } from './icons/glyphs';
export { ICON_NAMES } from './icons/glyphs';

type Fx = '' | 'draw' | 'stamp' | 'swap';

export type IconProps = {
  name: IconName;
  /** Pixel size; the family is tuned for 16, 20 and 24. */
  size?: number;
  /** regular 1.5 px, bold 2 px, light 1.25 px. fill is the active state: main shape filled, notch cut. */
  weight?: IconWeight;
  /** Draw the strokes in on mount, and again whenever this turns true. */
  draw?: boolean;
  /** Set the glyph down like a stamp on mount (check marks). */
  stamp?: boolean;
  /** Accepted for older call sites; the weight decides the stroke. */
  strokeWidth?: number;
} & Omit<SVGProps<SVGSVGElement>, 'ref' | 'name'>;

const mountFx = (draw?: boolean, stamp?: boolean): Fx => (draw ? 'draw' : stamp ? 'stamp' : '');

export function Icon({ name, size = 22, weight = 'regular', draw, stamp, className, style, ...rest }: IconProps) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { strokeWidth: _sw, ...svg } = rest;
  const r = resolveIcon(name, weight, size);
  const maskId = `ir${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  // Changes on a mounted icon animate by themselves: a new glyph swaps in (a check stamps), turning
  // active draws in. `seq` re-keys the group so the animation restarts.
  const [st, setSt] = useState({ glyph: r.glyph, filled: weight === 'fill', draw: !!draw, fx: mountFx(draw, stamp), seq: 0 });
  const filled = weight === 'fill';
  if (st.glyph !== r.glyph || st.filled !== filled || st.draw !== !!draw) {
    const fx: Fx = st.glyph !== r.glyph ? (r.glyph === 'check' ? 'stamp' : 'swap')
      : (filled && !st.filled) || (draw && !st.draw) ? 'draw' : '';
    setSt({ glyph: r.glyph, filled, draw: !!draw, fx, seq: st.seq + 1 });
  }

  const cut = r.notch || r.knock;
  const step = (i: number) => ({ '--i': Math.min(i, 6) }) as CSSProperties;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={r.sw}
      strokeLinecap="butt" strokeLinejoin="miter" strokeMiterlimit={4} aria-hidden="true" focusable="false"
      {...svg} className={className ? `ir-icon ${className}` : 'ir-icon'} style={style} data-icon={r.glyph}>
      <g key={st.seq} className={st.fx ? `ir-fx-${st.fx}` : undefined}>
        {r.fill && cut && (
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
            <rect width="24" height="24" fill="#fff" stroke="none" />
            {r.notch && <path d={r.notch} stroke="#000" strokeWidth={r.notchW} fill="none" />}
            {r.knock && <path d={r.knock} stroke="#000" strokeWidth={r.sw} fill="none" />}
          </mask>
        )}
        {r.fill && <g mask={cut ? `url(#${maskId})` : undefined}><path className="ir-f" d={r.fill} fill="currentColor" /></g>}
        {r.solid && <path className="ir-f" d={r.solid} fill="currentColor" />}
        {r.strokes.map((d, i) => <path key={i} className="ir-s" d={d} pathLength={1} style={step(i)} />)}
        {r.light.map((d, i) => <path key={`l${i}`} className="ir-l" d={d} pathLength={1} style={step(i)} />)}
      </g>
    </svg>
  );
}
