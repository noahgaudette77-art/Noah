// Progress: milestone plates hung on hooks. Drawn as flat SVG cast-iron plates (no WebGL, so scrolling stays
// smooth): earned plates are enamelled burnt orange, upcoming ones are bare iron. Numbers are HTML.
import { useId, useMemo } from 'react';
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
      <ol className="mt-3 grid grid-cols-4 gap-2">
        {m.list.map((x) => (
          <li key={x.bf} className="relative flex flex-col items-center">
            <span className="hook" aria-hidden="true" />
            <Plate earned={x.reached} />
            <p className={`stencil mt-1 text-[26px] ${x.reached ? 'text-amber' : 'text-concrete'}`}>{x.bf}%</p>
            <p className="typed text-center text-[12px] leading-tight text-ash">{x.reached ? 'earned' : `${fmtShort(x.date)}`}<br />{x.weight.toFixed(0)} lb</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A cast-iron plate seen face on: rim, raised ring, recessed field, hub and bore. */
function Plate({ earned }: { earned: boolean }) {
  const id = useId().replace(/:/g, '');
  const face = earned ? ['#F09A45', '#C9581E', '#8A3512'] : ['#57504A', '#34302C', '#1B1917'];
  const field = earned ? ['#B8501B', '#7E3010'] : ['#2B2826', '#161412'];
  const ring = earned ? '#F6C27A' : '#6A625A';
  return (
    <svg viewBox="0 0 100 100" className="aspect-square w-full drop-shadow-[0_6px_6px_rgba(0,0,0,0.55)]" aria-hidden="true">
      <defs>
        <radialGradient id={`f${id}`} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor={face[0]} /><stop offset="0.55" stopColor={face[1]} /><stop offset="1" stopColor={face[2]} />
        </radialGradient>
        <radialGradient id={`g${id}`} cx="40%" cy="35%" r="75%">
          <stop offset="0" stopColor={field[0]} /><stop offset="1" stopColor={field[1]} />
        </radialGradient>
        <linearGradient id={`h${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" /><stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* outer rim */}
      <circle cx="50" cy="50" r="48" fill={`url(#f${id})`} />
      <circle cx="50" cy="50" r="47.2" fill="none" stroke="#000" strokeOpacity="0.45" strokeWidth="1.2" />
      {/* recessed field between rim and hub */}
      <circle cx="50" cy="50" r="38" fill={`url(#g${id})`} />
      <circle cx="50" cy="50" r="38" fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="1.6" />
      <circle cx="50" cy="50" r="31" fill="none" stroke={ring} strokeOpacity="0.55" strokeWidth="1" />
      {/* raised hub */}
      <circle cx="50" cy="50" r="17" fill={`url(#f${id})`} />
      <circle cx="50" cy="50" r="17" fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="1.2" />
      {/* bore */}
      <circle cx="50" cy="50" r="8" fill="#0B0A09" />
      <circle cx="50" cy="50" r="8" fill="none" stroke={ring} strokeOpacity="0.5" strokeWidth="0.8" />
      {/* soft top-left sheen */}
      <circle cx="50" cy="50" r="48" fill={`url(#h${id})`} />
    </svg>
  );
}
