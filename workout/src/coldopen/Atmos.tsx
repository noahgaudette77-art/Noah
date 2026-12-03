// The film over the Cold Open vibe: grain, vignette, faint scanlines, a slow red light leak and the amber lamp's
// flicker, all in one fixed stack (CSS: .atmos). Tilt parallax follows the phone when motion is allowed
// (Settings > Look around), and otherwise drifts a few pixels against the scroll.
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { onGyro } from '../room/gyro';

export function Atmos() {
  const el = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    let raf = 0, gx = 0, gy = 0, gyro = false;
    const apply = () => {
      raf = 0;
      const n = el.current;
      if (!n) return;
      const sy = gyro ? 0 : Math.max(-14, Math.min(14, -scrollY * 0.015));
      n.style.setProperty('--px', `${gx.toFixed(1)}px`);
      n.style.setProperty('--py', `${(gy + sy).toFixed(1)}px`);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const off = onGyro((yaw, pitch) => {
      gyro = true;
      gx = Math.max(-12, Math.min(12, -yaw * 0.6));
      gy = Math.max(-12, Math.min(12, -pitch * 0.5));
      kick();
    });
    addEventListener('scroll', kick, { passive: true });
    return () => { off(); removeEventListener('scroll', kick); cancelAnimationFrame(raf); };
  }, [reduce]);
  return (
    <div ref={el} className="atmos" aria-hidden="true">
      <i className="a-leak" />
      <i className="a-lamp" />
      <i className="a-vig" />
      <i className="a-scan" />
      <i className="a-grain" />
    </div>
  );
}
