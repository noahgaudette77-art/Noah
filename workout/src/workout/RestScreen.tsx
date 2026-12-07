// REST (DESIGN.md section 8: one ring draining; the room dims with it and comes back up at zero).
// Taste board rows 2, 4 and 5: the clock is about four times larger than anything else and sits low; one word
// above it; one ring with its two adjusters under it; the reps row; one action, in the box Log set had. Nothing here
// waits: every control works from the first frame, and the screen is complete when the cut reveals it.
//
// It stands in the document from early in the session, unseen (src/screens/Workout.tsx): added skipped by style and
// layout (`off`), then styled and laid out, still unseen (`staged`), where it waits; when a set is logged it takes that
// rest's words while the card holds the logged set; the cut into rest only shows it (`in`), and the cut away hides it
// again. Its elements are the same whatever it shows (an empty line is hidden, never removed), so none of this adds or
// removes anything in the page. Everything that belongs to an arrival (the room dimming, the coach's word, the ticks,
// the bell, Escape, the close line's stamp) waits until it is shown, and starts again with each rest.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Icon } from '../components/Icon';
import { Button, Ring, SetText } from '../components/ui';
import { say } from '../lib/audio';
import { sound } from '../lib/sound';
import { narrate } from '../lib/vibe';
import { useStore } from '../logic/store';
import { vibeOf } from '../logic/storage';
import { haptic } from '../motion/haptics';
import { Digits } from '../motion/Odometer';
import { afterCut } from '../motion/route';

/** A set or a prescription, as SetText writes it (DESIGN.md section 2): load first, then reps, then sets. */
export type SetSpec = { weight?: number | null; reps: number | string; sets?: number; each?: boolean; side?: boolean };

export interface RestState {
  endsAt: number;
  total: number;
  /** what comes after the rest: where it stands (`place`: "Set 2 of 4", "Drop set"), the set or the prescription in
   *  the one form (`set`: "35 lb × 8–12", "35 lb × 8–12, 4 sets"), any other fact ("20 min"), and all of it in words
   *  (`line`), in that order */
  next: { id: string; name: string; line: string; beat: string; place?: string; set?: SetSpec; facts?: string[] } | null;
  logged: { exerciseId: string; idx: number; rir: number; label: string };
}

const RIR = [0, 1, 2, 3];
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
/** the last seconds: the ring and the clock burn hotter and a tick marks each one */
const LATE = 3;

/** The ring is at least 240 px and grows with the screen; the clock stays inside 62% of it. */
function useRingSize() {
  const pick = () => Math.max(240, Math.min(288, Math.round((typeof window === 'undefined' ? 360 : window.innerWidth) * 0.7)));
  const [size, setSize] = useState(pick);
  useEffect(() => {
    const on = () => setSize(pick());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

/** Where the rest stands: in the document but skipped by style and layout (`off`), styled and laid out unseen
 *  (`staged`), or on screen (`in`). Off and staged it takes no tap and is not read out. */
export type RestView = 'off' | 'staged' | 'in';
/** A line with nothing to say keeps one space: its text is then rewritten in place, never added to the page. */
const BLANK = '\u00a0';
/** What the rest shows before the session's first rest: nothing anyone sees (it is never shown), in every line a
 *  rest has (a loaded set's among them), so the first rest only rewrites them. */
export const NO_REST: RestState = {
  endsAt: 0, total: 1,
  next: { id: '', name: BLANK, line: BLANK, beat: '', place: BLANK, set: { weight: 1, reps: BLANK }, facts: [BLANK] },
  logged: { exerciseId: '', idx: -1, rir: 2, label: BLANK },
};

export function RestScreen({ rest, onChange, onEnd, onRir, done, locked = false, view = 'in', action }: {
  rest: RestState; onChange: (r: RestState) => void; onEnd: () => void; onRir: (v: number) => void;
  /** the block this rest closes ("Superset done"): one stamped line above Up next */
  done?: string;
  /** I'm ready takes no tap yet: the rest is still arriving after the tap that logged the set (src/screens/Workout.tsx) */
  locked?: boolean;
  view?: RestView;
  /** the bar's action in place of the plain I'm ready (the session's, which follows the bottom slot's lock by itself,
   *  so locking the slot never draws the whole rest again) */
  action?: ReactNode;
}) {
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  const seen = view === 'in';
  // the lamp comes back up once: at zero, or when you leave early. The wall's light changes only once the edge of
  // the cut that brought the rest in (or takes it away) has passed (DESIGN.md section 6).
  const restored = useRef(false);
  const dimmed = useRef(false);
  const restore = () => {
    if (!dimmed.current || restored.current) return;
    restored.current = true;
    afterCut(() => ambient.pulse('restore'));
  };
  useEffect(() => {
    if (!seen) { restore(); return; }
    // a rest shown: the lamp's round trip starts again
    dimmed.current = false;
    restored.current = false;
    return afterCut(() => {
      dimmed.current = true;
      if (!cold) say('rest');
      // the room dims with the ring
      ambient.pulse('dim');
    });
  }, [seen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => restore(), []); // eslint-disable-line react-hooks/exhaustive-deps
  // the clock runs while the rest is on screen. Unseen, it is read when it is drawn, so it shows the rest the tap
  // started (the whole of it) from the moment it is shown, before its first tick.
  const unseenAt = useRef(0);
  if (!seen) unseenAt.current = Date.now();
  const [ticked, setNow] = useState(Date.now);
  useEffect(() => {
    if (!seen) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [seen]);
  const now = Math.max(ticked, unseenAt.current);
  const left = Math.ceil((rest.endsAt - now) / 1000);
  const over = left <= 0;
  const late = left <= LATE;
  // the reps left in the tank, for this rest's set: a new rest starts from what that set has stored
  const [pick, setPick] = useState<{ of: RestState['logged']; v: number } | null>(null);
  const rir = pick && pick.of === rest.logged ? pick.v : rest.logged.rir;
  const end = useRef(onEnd);
  end.current = onEnd;
  // the last three seconds: one tick each (and the coach counts them, where there is a coach)
  useEffect(() => {
    if (!seen || left <= 0 || left > LATE) return;
    sound('rest-tick');
    if (!cold) say(left === 3 ? 'three' : left === 2 ? 'two' : 'one');
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  // zero, once: the bell, the tap, the lamp back up; then the session takes the screen again
  useEffect(() => {
    if (!over || !seen) return;
    sound('rest-done');
    haptic('success');
    dimmed.current = true;
    restored.current = true;
    ambient.pulse('restore');
    if (cold) narrate('rest', { gap: 0, when: 0.15 }); else say('next-exercise');
    const t = setTimeout(() => end.current(), cold ? 1100 : 900);
    return () => clearTimeout(t);
  }, [over, seen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!seen) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onEnd();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onEnd, seen]);

  const size = useRingSize();
  const shown = Math.max(0, left);
  const place = rest.next?.place;
  const set = rest.next?.set;
  const fact = rest.next?.facts?.[0];
  const f = Math.max(0, Math.min(1, (rest.endsAt - now) / 1000 / Math.max(1, rest.total)));
  return (
    <div role="dialog" aria-modal="true" aria-label="Rest" className="rest gutter" data-view={view}>
      <div className="rest-col">
        {/* what comes next: one quiet row at the top, out of the thumb's way. After a block, its close is stamped above
            it. The same elements whatever the rest: a line that does not apply is hidden, not removed. */}
        <div className="rest-next" data-empty={rest.next ? undefined : ''} aria-hidden={rest.next ? undefined : true}>
          <p className="rest-done" data-on={done ? '' : undefined}><Icon name="check" size={16} weight="bold" /><span>{done || BLANK}</span></p>
          <p className="t-label">Up next</p>
          <p className="t-heading">{rest.next?.name || BLANK}</p>
          {/* where it stands, then the set in the one form ("Set 2 of 4", "35 lb × 8–12"); a block ahead is its
              prescription ("35 lb × 8–12, 4 sets"); a machine its minutes. Three places, always there. */}
          <p className="ses-facts t-data text-concrete">
            <span hidden={!place}>{place || BLANK}</span>
            <span hidden={!set}>{set ? <SetText {...set} /> : BLANK}</span>
            <span hidden={!fact}>{fact || BLANK}</span>
          </p>
        </div>

        <div className="rest-mid">
          <p className="t-display-3 rest-word">{over ? 'Time' : 'Rest'}</p>
          <div className="rest-dial" data-late={late ? '' : undefined} role="timer" aria-label={`Rest, ${shown} seconds left`}>
            <Ring value={f} size={size} live>
              <Digits text={mmss(shown)} className="t-numeral-1 rest-clock" />
            </Ring>
          </div>
          {/* the two adjusters: one row under the ring, 16 px apart, under the thumb */}
          <div className="rest-steps">
            <button type="button" className="control rest-step t-data" aria-label="15 seconds less" onClick={() => onChange({ ...rest, endsAt: rest.endsAt - 15000 })}>−15</button>
            <button type="button" className="control rest-step t-data" aria-label="15 seconds more" onClick={() => onChange({ ...rest, endsAt: rest.endsAt + 15000, total: rest.total + 15 })}>+15</button>
          </div>
        </div>

        <div className="rest-rir">
          <div className="rest-rir-head">
            <p className="t-label">Reps left in the tank</p>
            <p className="t-data-s text-dim">{rest.logged.label || BLANK}</p>
          </div>
          <div className="rest-rir-row" role="radiogroup" aria-label="Reps in reserve">
            {RIR.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={rir === r} className="t-data" onClick={() => { setPick({ of: rest.logged, v: r }); onRir(r); }}>
                {r === 3 ? '3+' : r}
              </button>
            ))}
          </div>
        </div>

        {/* the one action, full width, in the box Log set had. It takes no tap until the rest has arrived and settled. */}
        <div className="ses-bar">
          {action ?? <Button variant="primary" size="lg" aria-disabled={locked || undefined} data-slot={locked ? 'locked' : 'open'} onClick={() => { if (!locked) onEnd(); }}>I’m ready</Button>}
        </div>
      </div>
    </div>
  );
}
