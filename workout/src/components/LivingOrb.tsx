// The living orb (after WHOOP's Healthspan orb, in the Iron Room's colours): a dark core whose amber edge keeps
// changing shape, with specks drifting in it, around one figure. The edge is three lit rims of slightly different,
// irregular shapes, each turning at its own speed: they never line up the same way twice, so the outline seems to
// breathe. Everything that moves is a transform or an opacity, so it runs on the compositor; under Reduce Motion it
// holds still. It comes in (a scale and a fade) once its page is on stage and any cut has passed.
import { type ReactNode, useEffect, useState } from 'react';
import { afterCut, cutting, useOnStage } from '../motion/route';
import './orb.css';

/** specks: fixed positions (a seeded scatter), so the orb looks the same on every visit */
const SPECKS = (() => {
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 34 }, () => {
    const a = r() * Math.PI * 2, d = 0.42 + r() * 0.5;
    return { x: 50 + Math.cos(a) * d * 46, y: 50 + Math.sin(a) * d * 46, r: 0.5 + r() * 1.1, o: 0.35 + r() * 0.6, g: Math.floor(r() * 3) };
  });
})();

export function LivingOrb({ size = 176, children, label }: { size?: number; children: ReactNode; label?: string }) {
  const on = useOnStage();
  const [lit, setLit] = useState(() => !cutting() && on);
  useEffect(() => { if (lit || !on) return; return afterCut(() => requestAnimationFrame(() => setLit(true))); }, [lit, on]);
  return (
    <div className="orb" data-lit={lit ? '' : undefined} data-live={lit && on ? '' : undefined} style={{ width: size, height: size }} role={label ? 'group' : undefined} aria-label={label}>
      <i className="orb-rim orb-rim-1" aria-hidden="true" />
      <i className="orb-rim orb-rim-2" aria-hidden="true" />
      <i className="orb-rim orb-rim-3" aria-hidden="true" />
      <i className="orb-core" aria-hidden="true" />
      <svg className="orb-specks" viewBox="0 0 100 100" aria-hidden="true">
        {[0, 1, 2].map((g) => (
          <g key={g} className={`orb-twinkle orb-twinkle-${g}`}>
            {SPECKS.filter((p) => p.g === g).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={p.r} fill={i % 4 === 0 ? '#FFD45A' : '#EEE9DE'} opacity={p.o} />)}
          </g>
        ))}
      </svg>
      <div className="orb-in">{children}</div>
    </div>
  );
}
