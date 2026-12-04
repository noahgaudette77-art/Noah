// A hero figure in the display face (History's totals, the Progress weight, streaks). It rolls in once, the first
// time it is revealed in a session; when its screen is revisited it is simply there. After that it moves only when
// its value changes. Everything lives in src/motion/Odometer.tsx; this keeps the old name and props.
import { Odometer } from '../motion/Odometer';

export function ExecNum({ value, decimals = 0, className = '', delay = 0, suffix = '', id }: { value: number; decimals?: number; className?: string; delay?: number; suffix?: string; id?: string }) {
  return <Odometer className={`serif-num ${className}`} value={value} decimals={decimals} suffix={suffix || undefined} delay={delay} id={id} animateOnMount speed="arrive" />;
}
