// The Summary's figures: each rolls in once on its beat, then holds. Kept under its old name and props
// (`to`, `decimals`, `delay` in seconds); the wheels are src/motion/Odometer.tsx. For a total that should count
// rather than roll, use CountUp from src/motion/Odometer.tsx directly.
import { Odometer } from '../motion/Odometer';

export function CountUp({ to, decimals = 0, delay = 0, id }: { to: number; decimals?: number; /** kept for older callers; the roll takes the `slow` token */ duration?: number; delay?: number; id?: string }) {
  return <Odometer value={to} decimals={decimals} delay={delay} id={id} animateOnMount speed="arrive" />;
}
