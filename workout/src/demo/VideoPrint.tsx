// The MuscleWiki demo, mounted on a paper print. DESIGN.md §3 "Video print".
//
// Quota rules (1,000 calls a month, the Worker caps at 900):
//  - nothing is requested until the print is on screen (IntersectionObserver); no preloading;
//  - front angle first, side only when toggled;
//  - paused when scrolled away or covered, resumes from the browser's own buffer.
// MuscleWiki terms: the video is shown as delivered. Tape sits on the paper mount, outside the frame,
// so their mark (bottom-left) is never covered; the "vintage grade" is a light CSS filter only.
import { useEffect, useRef, useState } from 'react';
import { MW } from '../data/musclewiki';
import type { Tempo } from '../data/types';
import { useStore } from '../logic/store';
import { type MwMeta, getMeta, lastReason, mwLive, playSrc, reportStreamUse, useOnline } from '../lib/mw';
import { CueCard } from './CueCard';

type State = 'idle' | 'loading' | 'ready' | 'error' | 'offline' | 'fallback';

export function VideoPrint({ id, tempo, suspended, compact, onFilm }: { id: string; tempo?: Tempo; suspended?: boolean; compact?: boolean; onFilm?: (showing: boolean) => void }) {
  const map = MW[id];
  const online = useOnline();
  const rawVideo = useStore((s) => s.settings.rawVideo);
  const clean = useStore((s) => s.settings.clean);
  const box = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [seen, setSeen] = useState(false);
  const [angle, setAngle] = useState<'front' | 'side'>('front');
  const [meta, setMeta] = useState<MwMeta | null>(null);
  const [src, setSrc] = useState<Record<string, string>>({});
  const [state, setState] = useState<State>('idle');
  const [paused, setPaused] = useState(false);
  const [slow, setSlow] = useState(false);
  const [grade, setGrade] = useState(!rawVideo);
  const [counter, setCounter] = useState(0);
  useEffect(() => setGrade(!rawVideo), [rawVideo]);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { setVisible(e.isIntersecting); if (e.isIntersecting) setSeen(true); }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // fetch metadata + a playable src only once the print has been on screen, and only for the chosen angle
  useEffect(() => {
    if (!map || !seen || !mwLive()) return;
    if (!online) { setState('offline'); return; }
    if (src[angle]) return;
    let cancelled = false;
    setState('loading');
    (async () => {
      try {
        const m = meta ?? (await getMeta(map.mwId));
        if (cancelled) return;
        if (!m) { setState('fallback'); return; }
        setMeta(m);
        const s = await playSrc(m, angle);
        if (cancelled) return;
        if (!s) { setState('fallback'); return; }
        setSrc((x) => ({ ...x, [angle]: s }));
      } catch {
        if (!cancelled) setState(navigator.onLine ? 'error' : 'offline');
      }
    })();
    return () => { cancelled = true; };
  }, [map, seen, angle, online]); // eslint-disable-line react-hooks/exhaustive-deps

  // play only while visible, not covered, not paused by the user
  // The src is only set once the print is on screen, so starting playback here is not preloading.
  // iOS Safari needs muted set on the element itself before play(), and loads nothing until asked.
  const current0 = src[angle];
  useEffect(() => {
    const v = vid.current;
    if (!v || !current0) return;
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.playbackRate = slow ? 0.5 : 1;
    if (visible && !suspended && !paused) void v.play().catch(() => { if (v.readyState === 0) v.load(); });
    else v.pause();
  }, [visible, suspended, paused, slow, current0, angle]);

  const current = src[angle];
  const film = !!map && mwLive() && !['fallback', 'offline', 'error'].includes(state);
  useEffect(() => { onFilm?.(film); }, [film]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!film) {
    const note = !map ? undefined
      : !mwLive() ? 'Demo film arrives when the demo service is switched on.'
      : state === 'offline' ? 'Offline. The demo needs a connection; the cues work anywhere.'
      : state === 'fallback' && lastReason === 'setup' ? 'Demo film arrives when the demo service is switched on.'
      : state === 'fallback' && lastReason === 'cap' ? "This month's demo allowance is used up. Back on the 1st."
      : state === 'fallback' ? 'The demo is not available right now. Cues below.'
      : 'The demo would not load. Cues below.';
    return (
      <div ref={box}>
        <CueCard id={id} tempo={tempo} note={note} compact={compact} />
        {state === 'error' && <button type="button" className="mt-2 h-11 px-3 text-sm font-semibold text-ash underline underline-offset-4" onClick={() => { setSrc({}); setState('idle'); setSeen(false); setTimeout(() => setSeen(true), 0); }}>Try the demo again</button>}
      </div>
    );
  }

  return (
    <div ref={box} className="tv-cabinet relative rounded-[14px] p-3 pb-2.5" role="group" aria-label={`${meta?.name ?? map.mwName} demo video, on the gym TV`}>
      <span className="dymo mb-2 max-w-full truncate" title="Exercise data and videos provided by MuscleWiki.com">
        Tape {String(Object.keys(MW).indexOf(id) + 1).padStart(2, '0')} · {meta?.name ?? map.mwName}
      </span>
      {/* the screen: a rectangular picture, never cropped; glare and scanlines stay clear of MuscleWiki's mark (bottom-left) */}
      <div className="tv-bezel rounded-[10px] p-2.5">
        <div className="relative overflow-hidden bg-[#0f0d0b]" style={{ aspectRatio: '16 / 9' }}>
          {current ? (
            <video
              key={angle}
              ref={vid}
              src={current}
              muted autoPlay loop playsInline preload="auto"
              disablePictureInPicture controlsList="nodownload noplaybackrate noremoteplayback"
              onContextMenu={(e) => e.preventDefault()}
              onLoadedData={() => { setState('ready'); reportStreamUse(current); }}
              onCanPlay={() => setState('ready')}
              onPlaying={() => setState('ready')}
              onError={() => setState(navigator.onLine ? 'error' : 'offline')}
              onTimeUpdate={(e) => grade && !clean && setCounter(e.currentTarget.currentTime)}
              className={`h-full w-full object-contain ${grade && !clean ? 'vhs-video' : ''}`}
              style={{ filter: grade && !clean ? 'contrast(1.22) saturate(1.32) sepia(0.26) hue-rotate(-12deg) brightness(0.9) blur(0.6px)' : undefined }}
            />
          ) : null}
          {grade && !clean && (
            <>
              {/* VHS: interlace lines, tape noise, colour bleed, a rolling tracking band. Masked off the
                  bottom-left corner so MuscleWiki's mark is never covered (their terms). */}
              <div className="vhs-fx pointer-events-none absolute inset-0" aria-hidden="true">
                <div className="vhs-lines absolute inset-0" />
                <div className="vhs-noise absolute -inset-10" />
                <div className="vhs-bleed absolute inset-0" />
                <div className="vhs-track absolute inset-x-0" />
              </div>
              <div className="vhs-osd pointer-events-none absolute left-3 top-1.5" aria-hidden="true">{paused ? 'PAUSE ❚❚' : slow ? 'SLOW ►' : 'PLAY ►'}</div>
              <div className="vhs-osd pointer-events-none absolute right-3 top-1.5" aria-hidden="true">{angle === 'front' ? 'CH 1' : 'CH 2'}&nbsp;&nbsp;SP</div>
              <div className="vhs-osd pointer-events-none absolute bottom-1.5 right-3 text-right" aria-hidden="true">
                0:{String(Math.floor(counter / 60)).padStart(2, '0')}:{String(Math.floor(counter % 60)).padStart(2, '0')}<br />NOV 30 1986
              </div>
            </>
          )}
          {state !== 'ready' && (
            <div className="absolute inset-0 grid place-items-center">
              <p className="typed animate-pulse text-sm text-ash">{state === 'loading' ? 'Rewinding the tape…' : 'Tape plays when you get here'}</p>
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2" aria-hidden="true">
        <div className="tv-grille h-4 flex-1 rounded-[2px]" />
        <span className="tv-led" />
        <span className="tv-badge">IRONVISION</span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex w-full justify-between gap-1" role="toolbar" aria-label="Demo controls">
          <Seg on={angle === 'front'} onClick={() => setAngle('front')}>Front</Seg>
          <Seg on={angle === 'side'} onClick={() => setAngle('side')}>Side</Seg>
          <Seg on={paused} onClick={() => setPaused((p) => !p)} label={paused ? 'Play' : 'Pause'}>{paused ? '▶' : '❚❚'}</Seg>
          <Seg on={slow} onClick={() => setSlow((s) => !s)} label="Half speed">½×</Seg>
          <Seg on={!grade} onClick={() => setGrade((g) => !g)} label="Raw footage, no tape look">Raw</Seg>
        </div>
      </div>
      {map.match === 'close' && <p className="typed mt-1 px-0.5 text-[12px] text-cream/70">Close variant of your exercise: the cues below match this tape.</p>}
    </div>
  );
}

function Seg({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={label}
      className={`tv-key grid h-11 min-w-[38px] flex-1 place-items-center rounded-[4px] px-1.5 text-[12px] font-bold uppercase tracking-wider ${on ? 'tv-key-on' : ''}`}>
      {children}
    </button>
  );
}
