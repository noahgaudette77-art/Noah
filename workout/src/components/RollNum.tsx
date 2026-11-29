// Odometer roll: each digit rolls up into place from below, rightmost first, the way a mechanical counter turns.
// The text content is exactly the value (screen readers and copy are unchanged); only the glyphs move.
import { useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { play } from '../lib/sfx';

export function RollNum({ value, className = '' }: { value: string; className?: string }) {
  const reduce = useReducedMotion();
  const [key, setKey] = useState(0);
  useEffect(() => { setKey((k) => k + 1); if (!reduce) play('roll'); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const chars = value.split('');
  const digits = chars.filter((c) => /\d/.test(c)).length;
  let di = 0;
  return (
    <span className={`roll ${className}`} key={key}>
      {chars.map((c, i) => {
        if (!/\d/.test(c)) return <span key={i}>{c}</span>;
        const fromRight = digits - 1 - di++;
        return <span key={i} className="roll-digit" style={{ animationDelay: `${0.12 + fromRight * 0.07}s` }}>{c}</span>;
      })}
    </span>
  );
}
