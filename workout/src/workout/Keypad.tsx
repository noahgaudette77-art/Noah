// The entry sheet (taste board row 3): the value being edited is the hero, the keys are type only, the quick
// steps sit above them and one lit confirm sits where Log set does. No stock keyboard over the set.
//
//   <Keypad open title="Weight" unit="lb" value={35} step={5} decimal onCommit={(v) => ...} onClose={close} />
//
// It holds its own text until confirmed; `onCommit` gets a number clamped to min..max, exactly what the minus and
// plus keys would hand over. Typing replaces the value (the first key starts a new number). What the hero shows is
// what the confirm hands over: with nothing typed the hero holds the current value as a dim placeholder and the
// confirm keeps it ("Keep 35 lb each"); a typed value is the hero and the confirm both ("Use 40 lb each"). A key that
// would pass the maximum is refused, so the two never disagree.
import { memo, useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Sheet } from '../components/ui';
import { sound } from '../lib/sound';
import { haptic } from '../motion/haptics';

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
  onCommit: (v: number) => void;
  onClose: () => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;
const show = (n: number) => String(+n.toFixed(2));

/** Closed, it does not draw again when the page does (a set's figures change while it sits shut). */
export const Keypad = memo(function Keypad({ open, ...rest }: KeypadProps) {
  return (
    <Sheet open={open} onClose={rest.onClose} title={rest.title}>
      {open && <Pad {...rest} />}
    </Sheet>
  );
}, (a, b) => !a.open && !b.open);

function Pad({ title, unit, value, step, min = 0, max = 999, decimal = false, onCommit, onClose }: Omit<KeypadProps, 'open'>) {
  const [text, setText] = useState(() => show(value));
  // until a key is pressed the figure is the stored one: the first digit replaces it
  const [fresh, setFresh] = useState(true);
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const n = Number(text);
  const valid = text !== '' && text !== '.' && Number.isFinite(n);
  const out = valid ? clamp(decimal ? n : Math.round(n)) : clamp(value);
  // a number of the person's own: typed, or stepped with the quick keys
  const typed = !fresh && valid;
  // the hero: the text, or (nothing typed) the current value, dim
  const hero = valid ? text : show(value);
  const confirm = typed || out !== value ? `Use ${show(out)} ${unit}` : `Keep ${show(value)} ${unit}`;

  const press = (k: (typeof KEYS)[number]) => {
    if (k === 'back') { setFresh(false); setText((t) => (fresh ? '' : t.slice(0, -1))); return; }
    const base = fresh ? '' : text;
    if (k === '.') {
      if (!decimal || base.includes('.')) { sound('ui-error'); haptic('warning'); return; }
      setFresh(false); setText(base === '' ? '0.' : `${base}.`); return;
    }
    // two places after the point, four characters before it: nothing a dumbbell or a set needs is longer
    const [int, frac] = base.split('.');
    if (frac !== undefined ? frac.length >= 2 : int.length >= 4) { sound('ui-error'); haptic('warning'); return; }
    // past the maximum: refused, so the hero never shows a value the confirm would not hand over
    const next = base === '0' ? k : base + k;
    if (Number(next) > max) { sound('ui-error'); haptic('warning'); return; }
    setFresh(false);
    setText(next);
  };
  const nudge = (d: number) => { setFresh(false); setText(show(clamp(+((valid ? n : value) + d).toFixed(2)))); };
  const commit = () => { onCommit(out); onClose(); };

  // a hardware keyboard works too
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') press(e.key as (typeof KEYS)[number]);
      else if (e.key === '.' || e.key === ',') press('.');
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter') { e.preventDefault(); commit(); }
      else return;
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  return (
    <div className="pad">
      <p className="pad-value" aria-live="polite" aria-label={`${title}: ${hero} ${unit}${valid ? '' : ', unchanged'}`}>
        <span className="t-numeral-1" data-placeholder={valid ? undefined : ''} aria-hidden="true">{hero}</span>
        <span className="t-label" aria-hidden="true">{unit}</span>
      </p>
      <div className="pad-quick">
        <button type="button" className="control t-data" onClick={() => nudge(-step)} aria-label={`${step} less`}>−{step}</button>
        <button type="button" className="control t-data" onClick={() => nudge(step)} aria-label={`${step} more`}>+{step}</button>
      </div>
      <div className="pad-keys" data-no-drag>
        {KEYS.map((k) => (
          <button key={k} type="button" onClick={() => press(k)} disabled={k === '.' && !decimal} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Point' : k}>
            {/* delete has its own glyph (never Back's chevron); the point is drawn at a digit's weight, centred on its key */}
            {k === 'back' ? <Icon name="backspace" size={24} weight="bold" /> : k === '.' ? <span className="pad-point" aria-hidden="true" /> : k}
          </button>
        ))}
      </div>
      <Button variant="primary" size="lg" className="pad-confirm w-full" onClick={commit}>{confirm}</Button>
    </div>
  );
}
