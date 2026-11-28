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
    <section className="lit band70 rounded-[6px] p-4 pl-5" aria-label="Milestone plates">
      <div className="flex items-end justify-between">
        <h2 className="display retro text-[28px]">Milestone plates</h2>
        <p className="typed text-sm text-ash">{m.list.filter((x) => x.reached).length} of {m.list.length} earned</p>
      </div>
      <ol className="mt-4 grid grid-cols-4 gap-3">
        {m.list.map((x) => (
          <li key={x.bf} className="flex flex-col items-center">
            <div className="relative aspect-square w-full">
              <Plate earned={x.reached} />
              <p className={`stencil absolute inset-0 grid place-items-center text-[clamp(14px,4.4vw,24px)] ${x.reached ? 'text-[#3A2214]' : 'text-[#F3E3C3]/80'}`}>{x.bf}%</p>
            </div>
            <p className={`typed mt-2 text-center text-[12px] leading-tight ${x.reached ? 'text-amber' : 'text-ash'}`}>{x.reached ? 'earned' : `${fmtShort(x.date)}`}<br /><span className="text-ash">{x.weight.toFixed(0)} lb</span></p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A flat 1970s graphic: concentric racing-stripe rings (gold, orange, rust, brown) round a cream centre.
 *  Not yet earned: the same rings as thin outlines only, like an unprinted screen. */
const RINGS = [
  { r: 48, c: '#5A3420' },
  { r: 43, c: '#B8471B' },
  { r: 38, c: '#E07B26' },
  { r: 33, c: '#E2A62B' },
  { r: 28, c: '#F3E3C3' },
];
function Plate({ earned }: { earned: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden="true">
      {earned
        ? RINGS.map((x) => <circle key={x.r} cx="50" cy="50" r={x.r} fill={x.c} />)
        : RINGS.map((x, i) => <circle key={x.r} cx="50" cy="50" r={x.r - 0.6} fill="none" stroke="#F3E3C3" strokeOpacity={i === 0 ? 0.5 : 0.2} strokeWidth="1.2" />)}
    </svg>
  );
}
