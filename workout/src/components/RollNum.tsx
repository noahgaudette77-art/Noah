// A figure given as text ("3.4"): the same odometer as every other number (src/motion/Odometer.tsx). It rolls in
// the first time it is revealed in a session and whenever the value changes, with the counter sound only when the
// wheels actually turn. Text that is not a number is printed as it is.
import { Odometer } from '../motion/Odometer';
import { play } from '../lib/sfx';

export function RollNum({ value, className = '', id }: { value: string; className?: string; id?: string }) {
  const n = Number(value.replace(/,/g, ''));
  if (value.trim() === '' || !Number.isFinite(n)) return <span className={className}>{value}</span>;
  const decimals = value.includes('.') ? value.length - value.indexOf('.') - 1 : 0;
  // TODO: sound('ui-tick') from src/lib/sound.ts once the facade exists
  return <Odometer className={className} value={n} decimals={decimals} id={id} animateOnMount speed="arrive" onRoll={() => play('roll')} />;
}
