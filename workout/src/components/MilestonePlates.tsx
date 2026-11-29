// Checkpoint plates: flat 1970s rings (SVG, so scrolling stays smooth). Earned plates are printed in the sunset
// rings; upcoming ones are outlines with their planned date and weight underneath. Numbers are HTML.
import { fmtShort } from '../logic/dates';
import { fmtInt } from '../lib/format';

type M = { bf: number; date: string; weight: number; reached: boolean };

export function MilestonePlates({ list }: { list: M[] }) {
  return (
    <ol className="mt-4 grid grid-cols-4 gap-3" aria-label={`Checkpoints, ${list.filter((x) => x.reached).length} of ${list.length} earned`}>
      {list.map((x) => (
        <li key={x.bf} className="flex flex-col items-center">
          <div data-art className="relative aspect-square w-full max-w-[84px]">
            <Plate earned={x.reached} />
            <p className={`t-title absolute inset-0 grid place-items-center ${x.reached ? 'text-[#3A1830]' : 'text-[#F3E3C3]/80'}`}>{x.bf}%</p>
          </div>
          <p className="t-caption mt-2 text-center">
            <span className={x.reached ? 'text-amber' : 'text-ash'}>{x.reached ? 'Earned' : fmtShort(x.date)}</span>
            <span className="block text-smoke">{fmtInt(x.weight)} lb</span>
          </p>
        </li>
      ))}
    </ol>
  );
}

const RINGS = [
  { r: 48, c: '#6E3358' },
  { r: 43, c: '#E2566E' },
  { r: 38, c: '#F07F3C' },
  { r: 33, c: '#F6B84B' },
  { r: 28, c: '#F6E6CC' },
];
function Plate({ earned }: { earned: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden="true">
      {earned
        ? RINGS.map((x) => <circle key={x.r} cx="50" cy="50" r={x.r} fill={x.c} />)
        : RINGS.map((x, k) => <circle key={x.r} cx="50" cy="50" r={x.r - 0.6} fill="none" stroke="#F3E3C3" strokeOpacity={k === 0 ? 0.5 : 0.2} strokeWidth="1.2" />)}
    </svg>
  );
}
