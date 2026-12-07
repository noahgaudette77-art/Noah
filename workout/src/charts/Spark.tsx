// A trend in a line of text: a small line with an end dot. It draws in once a session (after any cut), then it is
// simply there.
import { useRef } from 'react';
import { figureRoute } from '../motion/Odometer';
import { ms } from '../motion/tokens';
import { useArrival } from './arrive';
import './charts.css';

export function Spark({ values, width = 56, height = 18, id, label, className = '' }: { values: number[]; width?: number; height?: number; /** stable name for the arrival memory; the default is the route and the values */ id?: string; /** read out when given; otherwise the spark is decoration beside a figure that already says it */ label?: string; className?: string }) {
  const el = useRef<SVGSVGElement>(null);
  const key = id ?? `${figureRoute()}#spark:${values.join(',')}`;
  // draws in once a session, after any cut (arrive.ts)
  useArrival(el, key, values.length > 0, ms.slow + ms.fast + 80);
  if (!values.length) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const r = 2.25, pad = r + 0.5;
  const x = (i: number) => (values.length > 1 ? pad + (i / (values.length - 1)) * (width - pad * 2) : width - pad);
  const y = (v: number) => (hi > lo ? pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2) : height / 2);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const last = values.length - 1;
  return (
    <svg ref={el} className={`spark ${className}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} focusable="false">
      {values.length > 1 && <path className="spark-line" d={d} pathLength={1} />}
      <circle className="spark-dot" cx={x(last)} cy={y(values[last])} r={r} />
    </svg>
  );
}
