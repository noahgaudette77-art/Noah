// The entry sheet (taste board row 3): the value being edited is the hero, the keys are type only, the quick
// steps sit above them and one lit confirm sits where Log set does. No stock keyboard over the set.
//
//   <Keypad open title="Weight" unit="lb" value={35} step={5} max={50} decimal limit="Heaviest dumbbell is 50 lb"
//     onCommit={(v) => ...} onClose={close} />
//   <Pad ... />   the same pad without its sheet, for a sheet that already stands (the set editor)
//
// It holds its own text until confirmed; `onCommit` gets a number clamped to min..max, exactly what the minus and
// plus keys would hand over. Typing replaces the value (the first key starts a new number). What the hero shows is
// what the confirm hands over: with nothing typed the hero holds the current value as a dim placeholder and the
// confirm keeps it ("Keep 35 lb each"); a typed value is the hero and the confirm both ("Use 40 lb each").
// A key acts as the finger lands (pointerdown), so its press and the figure it types are drawn in the same frame; the
// hero swaps and never rolls. A key that would pass the maximum is refused in plain sight: the value stays as it was,
// the hero shakes once and one line under it says why ("Heaviest dumbbell is 50 lb") until the next key.
import { memo, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Sheet } from '../components/ui';
import { sound } from '../lib/sound';
import { haptic } from '../motion/haptics';
import { cssEase, ms, reducedMotion } from '../motion/tokens';

export interface KeypadProps {
  open: boolean;
  title: string;
  unit: string;
  value: number;
  /** the quick steps: minus and plus this much */
  step: number;
  min?: number;
  max?: number;
  /** allow a decimal point (weight) */
  decimal?: boolean;
  /** the line a key that would pass `max` is refused with ("Heaviest dumbbell is 50 lb") */
  limit?: string;
  onCommit: (v: number) => void;
  onClose: () => void;
}
export type PadProps = Omit<KeypadProps, 'open'>;

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;
type Key = (typeof KEYS)[number];
const show = (n: number) => String(+n.toFixed(2));
/** The refusal: the hero shakes once, 4 px either way, over `base` (transform only). */
const SHAKE: Keyframe[] = [
  { transform: 'translateX(0)', easing: cssEase('weight') },
  { transform: 'translateX(-4px)', offset: 0.2, easing: cssEase('weight') },
  { transform: 'translateX(4px)', offset: 0.55, easing: cssEase('weight') },
  { transform: 'translateX(0)' },
];

/** Closed, it does not draw again when the page does (a set's figures change while it sits shut). */
export const Keypad = memo(function Keypad({ open, ...rest }: KeypadProps) {
  return (
    <Sheet open={open} onClose={rest.onClose} title={rest.title}>
      {open && <Pad {...rest} />}
    </Sheet>
  );
}, (a, b) => !a.open && !b.open);

export function Pad({ title, unit, value, step, min = 0, max = 999, decimal = false, limit, onCommit, onClose }: PadProps) {
  const [text, setText] = useState(() => show(value));
  // until a key is pressed the figure is the stored one: the first digit replaces it
  const [fresh, setFresh] = useState(true);
  // the last key was refused for passing the maximum: its line shows until the next key
  const [over, setOver] = useState(false);
  const hero = useRef<HTMLSpanElement>(null);
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const n = Number(text);
  const valid = text !== '' && text !== '.' && Number.isFinite(n);
  const out = valid ? clamp(decimal ? n : Math.round(n)) : clamp(value);
  // a number of the person's own: typed, or stepped with the quick keys
  const typed = !fresh && valid;
  // the hero: the text, or (nothing typed) the current value, dim
  const shown = valid ? text : show(value);
  const confirm = typed || out !== value ? `Use ${show(out)} ${unit}` : `Keep ${show(value)} ${unit}`;

  /** A refused key: heard and felt as before, and now seen: the hero shakes once (and, past the maximum, says why). */
  const refuse = (past: boolean) => {
    sound('ui-error');
    haptic('warning');
    setOver(past);
    const el = hero.current;
    if (!el || reducedMotion() || typeof el.animate !== 'function') return;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(SHAKE, { duration: ms.base, easing: 'linear' });
  };
  const press = (k: Key) => {
    if (k === 'back') { setOver(false); setFresh(false); setText((t) => (fresh ? '' : t.slice(0, -1))); return; }
    const base = fresh ? '' : text;
    if (k === '.') {
      if (!decimal || base.includes('.')) { refuse(false); return; }
      setOver(false); setFresh(false); setText(base === '' ? '0.' : `${base}.`); return;
    }
    // two places after the point, four characters before it: nothing a dumbbell or a set needs is longer
    const [int, frac] = base.split('.');
    if (frac !== undefined ? frac.length >= 2 : int.length >= 4) { refuse(Number(base + k) > max); return; }
    // past the maximum: refused, so the hero never shows a value the confirm would not hand over
    const next = base === '0' ? k : base + k;
    if (Number(next) > max) { refuse(true); return; }
    setOver(false);
    setFresh(false);
    setText(next);
  };
  const nudge = (d: number) => { setOver(false); setFresh(false); setText(show(clamp(+((valid ? n : value) + d).toFixed(2)))); };
  const commit = () => { onCommit(out); onClose(); };

  // a hardware keyboard works too
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') press(e.key as Key);
      else if (e.key === '.' || e.key === ',') press('.');
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter') { e.preventDefault(); commit(); }
      else return;
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const line = limit ?? `${show(max)} ${unit} at most`;
  return (
    <div className="pad">
      <div className="pad-head">
        <p className="pad-value" aria-live="polite" aria-label={`${title}: ${shown} ${unit}${valid ? '' : ', unchanged'}`}>
          <span ref={hero} className="t-numeral-1 pad-hero" data-placeholder={valid ? undefined : ''} aria-hidden="true">{shown}</span>
          <span className="t-label" aria-hidden="true">{unit}</span>
        </p>
        {/* why a key was refused, until the next key; its line is always there, so nothing moves when it speaks */}
        <p className="t-label pad-limit" role="status">{over ? line : ''}</p>
      </div>
      <div className="pad-quick">
        <button type="button" className="control t-data" onClick={() => nudge(-step)} aria-label={`${step} less`}>−{step}</button>
        <button type="button" className="control t-data" onClick={() => nudge(step)} aria-label={`${step} more`}>+{step}</button>
      </div>
      <div className="pad-keys" data-no-drag>
        {KEYS.map((k) => (
          // a key acts as the finger lands, so its press and its figure are drawn in the same frame; a key pressed
          // from the keyboard (a click with no pointer) acts on its click
          <button key={k} type="button" disabled={k === '.' && !decimal} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Point' : k}
            onPointerDown={(e) => { if (e.button === 0) press(k); }} onClick={(e) => { if (e.detail === 0) press(k); }}>
            {/* delete has its own glyph (never Back's chevron); the point is the keys' own full stop, on their baseline */}
            {k === 'back' ? <Icon name="backspace" size={24} weight="bold" /> : k}
          </button>
        ))}
      </div>
      <Button variant="primary" size="lg" className="pad-confirm w-full" onClick={commit}>{confirm}</Button>
    </div>
  );
}
