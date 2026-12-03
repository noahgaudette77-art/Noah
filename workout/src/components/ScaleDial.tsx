// Weigh-in: a fine instrument dial. The needle sweeps (damped spring) to today's number; a faded
// second needle marks the 7-day average. The dial is decoration: the number itself is printed big below.
import { motion, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { useEffect } from 'react';
import { spring as springs } from '../lib/motion';

export function ScaleDial({ value, avg, size = 280 }: { value: number; avg: number | null; size?: number }) {
  const reduce = useReducedMotion();
  const center = Math.round(avg ?? value);
  const lo = center - 12, hi = center + 12; // a 24 lb window around where you are
  const ang = (v: number) => -120 + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * 240;
  const spring = useSpring(ang(lo), springs.heavy as { stiffness: number; damping: number; mass: number });
  useEffect(() => { if (reduce) spring.jump(ang(value)); else spring.set(ang(value)); }, [value, lo]); // eslint-disable-line react-hooks/exhaustive-deps
  const rot = useTransform(spring, (a) => `rotate(${a}deg)`);
  const c = size / 2, r = size / 2 - 10;
  const ticks = [];
  for (let v = lo; v <= hi; v++) {
    const a = ((ang(v) - 90) * Math.PI) / 180;
    const major = v % 5 === 0;
    const r1 = r - (major ? 22 : 12);
    ticks.push(<line key={v} x1={c + Math.cos(a) * r1} y1={c + Math.sin(a) * r1} x2={c + Math.cos(a) * (r - 4)} y2={c + Math.sin(a) * (r - 4)} stroke={major ? '#ECE6DB' : 'rgba(236,230,219,0.35)'} strokeWidth={major ? 1.5 : 1} />);
    if (major) ticks.push(<text key={`t${v}`} x={c + Math.cos(a) * (r - 40)} y={c + Math.sin(a) * (r - 40) + 6} textAnchor="middle" fontFamily="'Bodoni Moda Variable', Didot, serif" fontWeight={500} fontSize={18} fill="#BDB6AA">{v}</text>);
  }
  return (
    <div className="relative mx-auto" style={{ width: size, height: size * 0.78 }} role="img" aria-label={`Scale dial at ${value.toFixed(1)} lb${avg ? `, 7-day average ${avg.toFixed(1)} lb` : ''}`}>
      <svg width={size} height={size * 0.78} viewBox={`0 0 ${size} ${size * 0.78}`} aria-hidden="true" className="overflow-visible">
        <circle cx={c} cy={c} r={r} fill="none" stroke="rgba(236,230,219,0.1)" strokeWidth={1} />
        {ticks}
        {avg != null && (
          <g transform={`rotate(${ang(avg)} ${c} ${c})`} opacity={0.4}>
            <line x1={c} y1={c + 10} x2={c} y2={c - r + 26} stroke="#ECE6DB" strokeWidth={1.5} strokeLinecap="round" />
          </g>
        )}
        <motion.g style={{ transform: rot, transformOrigin: `${c}px ${c}px` }}>
          <line x1={c} y1={c + 16} x2={c} y2={c - r + 14} stroke="var(--red)" strokeWidth={1.5} strokeLinecap="round" />
        </motion.g>
        <circle cx={c} cy={c} r={4} fill="var(--red)" />
      </svg>
      {avg != null && <p className="absolute inset-x-0 bottom-1 text-center text-[12px] text-smoke">Pale needle: 7-day average <span className="mono">{avg.toFixed(1)}</span></p>}
    </div>
  );
}
