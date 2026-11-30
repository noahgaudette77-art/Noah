// Progress: milestone plates as flat 1970s graphics (SVG, no WebGL, so scrolling stays smooth): earned
// plates are printed in racing-stripe rings, upcoming ones are outlines. Numbers are HTML.
import { useMemo } from 'react';
import { fmtShort } from '../logic/dates';
import { milestones } from '../logic/motivation';
import { useStore } from '../logic/store';

export function MilestonePlates({ date }: { date: string }) {
  const body = useStore((s) => s.body);
  const m = useMemo(() => milestones(body, date), [body, date]);
  return (
    <section className="lit band70 rounded-[14px] p-4 pl-5" aria-label="Milestone plates">
      <div className="flex items-end justify-between">
        <h2 className="display retro text-[28px]">Milestone plates</h2>
        <p className="typed text-sm text-ash">{m.list.filter((x) => x.reached).length} of {m.list.length} earned</p>
      </div>
      <ol className="mt-4 grid grid-cols-4 gap-3">
        {m.list.map((x) => (
          <li key={x.bf} className="flex flex-col items-center">
            <div className="relative aspect-square w-full">
              <Plate earned={x.reached} i={m.list.indexOf(x)} />
              <p className={`stencil absolute inset-0 grid place-items-center text-[clamp(14px,4.4vw,24px)] ${x.reached ? 'text-[#3A1830]' : 'text-[#F3E3C3]/80'}`}>{x.bf}%</p>
            </div>
            <p className={`typed mt-2 text-center text-[12px] leading-tight ${x.reached ? 'text-amber' : 'text-ash'}`}>{x.reached ? 'earned' : `${fmtShort(x.date)}`}<br /><span className="text-ash">{x.weight.toFixed(0)} lb</span></p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A flat 1970s graphic: concentric sunset rings (gold, orange, coral, plum) round a cream centre.
 *  Not yet earned: the same rings as thin outlines only, like an unprinted screen. */
const RINGS = [
  { r: 48, c: '#6E3358' },
  { r: 43, c: '#FF4D94' },
  { r: 38, c: '#FF8A33' },
  { r: 33, c: '#FFD84A' },
  { r: 28, c: '#FFF1DA' },
];
function Plate({ earned, i = 0 }: { earned: boolean; i?: number }) {
  const id = `sheen${i}${earned ? 'e' : 'u'}`;
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" style={{ stopColor: 'var(--amber-ink)', stopOpacity: 0 }} />
          <stop offset="0.5" style={{ stopColor: 'var(--amber-ink)', stopOpacity: earned ? 0.55 : 0.16 }} />
          <stop offset="1" style={{ stopColor: 'var(--amber-ink)', stopOpacity: 0 }} />
        </linearGradient>
        <clipPath id={`${id}c`}><circle cx="50" cy="50" r="48" /></clipPath>
      </defs>
      {earned
        ? RINGS.map((x) => <circle key={x.r} cx="50" cy="50" r={x.r} fill={x.c} />)
        : RINGS.map((x, k) => <circle key={x.r} cx="50" cy="50" r={x.r - 0.6} fill="none" stroke="#F3E3C3" strokeOpacity={k === 0 ? 0.5 : 0.2} strokeWidth="1.2" />)}
      <g clipPath={`url(#${id}c)`}><rect className="plate-sheen" x="-60" y="-10" width="44" height="120" fill={`url(#${id})`} style={{ animationDelay: `${0.5 + i * 0.22}s` }} /></g>
    </svg>
  );
}
