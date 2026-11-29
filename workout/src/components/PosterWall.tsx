// Checkpoint posters: four photocopied 1980s gym flyers on the brick, one per checkpoint. Text only, no people.
// A carousel with a peek of the next flyer, snap points and a page indicator. Locked flyers are greyed with
// "Coming up"; reaching a checkpoint stamps it. Dates and weights live on the path card, not here.
import { useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BodyEntry } from '../data/types';
import { milestones } from '../logic/motivation';
import { cue } from '../lib/audio';
import { Stamp } from './iron';
import { Label } from './ui';

const FLYERS = [
  { bf: 24, at: 24, phase: 'Day one', line: 'Where it starts' },
  { bf: 19, at: 19, phase: 'Phase 2', line: 'Lean out' },
  { bf: 15, at: 15.5, phase: 'Phase 3', line: 'Cut lines' },
  { bf: 12, at: 12, phase: 'The goal', line: 'Lean and strong' },
];
const SEEN = 'tempo.posters.seen';

export function PosterWall({ date, body }: { date: string; body: BodyEntry[] }) {
  const reduce = useReducedMotion();
  const m = useMemo(() => milestones(body, date), [body, date]);
  const reached = (at: number) => at === 24 || !!m.list.find((x) => x.bf === at)?.reached;
  const count = FLYERS.filter((f) => reached(f.at)).length;
  const [fresh, setFresh] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const strip = useRef<HTMLOListElement>(null);
  // page indicator: whichever flyer is mostly in view (an observer, not a scroll handler)
  useEffect(() => {
    const ol = strip.current; if (!ol) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setPage(Number((e.target as HTMLElement).dataset.i)); }), { root: ol, threshold: 0.6 });
    ol.querySelectorAll('li').forEach((li) => io.observe(li));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    let seen = 1;
    try { seen = Number(localStorage.getItem(SEEN) ?? '1'); } catch { /* ignore */ }
    if (count > seen) { setFresh(count - 1); setTimeout(() => cue('stamp'), reduce ? 0 : 300); }
    try { localStorage.setItem(SEEN, String(count)); } catch { /* ignore */ }
  }, [count]); // eslint-disable-line react-hooks/exhaustive-deps
  const goTo = (i: number) => { const li = strip.current?.children[i] as HTMLElement | undefined; li?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', inline: 'center', block: 'nearest' }); };

  return (
    <section aria-label="Checkpoint posters" className="brickwall -mx-[16px] overflow-hidden px-[16px] py-5 sm:mx-0 sm:rounded-[var(--r-m)]">
      <div className="flex items-end justify-between gap-3">
        <Label as="h2" className="text-ash">Checkpoint posters</Label>
        <p className="t-caption text-ash">{count} of 4 reached</p>
      </div>
      <ol ref={strip} tabIndex={0} aria-label="Posters, scroll sideways" className="no-scrollbar -mx-[16px] mt-3 flex snap-x snap-mandatory scroll-px-[16px] gap-3 overflow-x-auto px-[16px] pb-2 pt-1">
        {FLYERS.map((f, i) => {
          const open = reached(f.at);
          return (
            <li key={f.bf} data-i={i} className="w-[64%] max-w-[230px] shrink-0 snap-start">
              <figure data-art className={`flyer relative flex aspect-[3/4] flex-col overflow-hidden rounded-[var(--r-s)] px-4 pb-4 pt-5 ${open ? '' : 'opacity-60 grayscale'}`}
                aria-label={`${f.phase}: about ${f.bf}% body fat${open ? ', reached' : ', coming up'}`}>
                <div className="stripes w-full" />
                <p className="t-title mt-3">{f.phase}</p>
                <p className="mt-1 font-display text-[92px] font-black leading-[0.8] tracking-tight" aria-hidden="true">{f.bf}<span className="text-[44px]">%</span></p>
                <p className="t-title">{f.line}</p>
                {open && f.at !== 24 && <span className="absolute bottom-4 right-3"><Stamp land={fresh === i} size={26} angle={-12} color="#C42B21">Reached</Stamp></span>}
                {!open && <span className="absolute bottom-4 right-3"><Stamp size={20} angle={-8} color="#3a342d">Coming up</Stamp></span>}
              </figure>
            </li>
          );
        })}
      </ol>
      <div className="mt-1 flex justify-center" role="tablist" aria-label="Poster">
        {FLYERS.map((f, i) => (
          <button key={f.bf} type="button" role="tab" aria-selected={page === i} aria-label={`${f.phase}`} onClick={() => goTo(i)} className="grid h-11 w-11 place-items-center">
            <span className={`h-2 rounded-full transition-all duration-200 ${page === i ? 'w-5 bg-chalk' : 'w-2 bg-white/[0.22]'}`} />
          </button>
        ))}
      </div>
    </section>
  );
}
