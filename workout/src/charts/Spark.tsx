// A trend in a line of text: a small line with an end dot. It draws in once a session, then it is simply there.
import { useLayoutEffect, useRef, useState } from 'react';
import { figureRoute, firstReveal, onScreen } from '../motion/Odometer';
import { reducedMotion } from '../motion/tokens';
import { useOnStage } from '../motion/route';
import './charts.css';

export function Spark({ values, width = 56, height = 18, id, label, className = '' }: { values: number[]; width?: number; height?: number; /** stable name for the arrival memory; the default is the route and the values */ id?: string; /** read out when given; otherwise the spark is decoration beside a figure that already says it */ label?: string; className?: string }) {
  const el = useRef<SVGSVGElement>(null);
  const [arriving, setArriving] = useState(false);
  const decided = useRef(false);
  const key = id ?? `${figureRoute()}#spark:${values.join(',')}`;
  const onStage = useOnStage();
  useLayoutEffect(() => {
    if (decided.current || !onStage || !el.current) return;
    decided.current = true;
    if (firstReveal(key) && !reducedMotion() && onScreen(el.current)) setArriving(true);
  }, [key, onStage]);
  if (!values.length) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const r = 2.25, pad = r + 0.5;
  const x = (i: number) => (values.length > 1 ? pad + (i / (values.length - 1)) * (width - pad * 2) : width - pad);
  const y = (v: number) => (hi > lo ? pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2) : height / 2);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const last = values.length - 1;
  return (
    <svg ref={el} className={`spark ${className}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} data-arrive={arriving ? '' : undefined}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} focusable="false"
      onAnimationEnd={(e) => { if (e.animationName === 'chart-stamp') setArriving(false); }}>
      {values.length > 1 && <path className="spark-line" d={d} pathLength={1} />}
      <circle className="spark-dot" cx={x(last)} cy={y(values[last])} r={r} />
    </svg>
  );
}
