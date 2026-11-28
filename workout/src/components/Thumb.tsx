import { memo } from 'react';
import { Icon } from './Icon';

/** A station number on a striped, guitar-paint tile: solid white numeral with a black outline. */
export const Thumb = memo(function Thumb({ n, cardio, size = 56 }: { n?: number | string; cardio?: 'bike' | 'treadmill' | string; size?: number }) {
  return (
    <div aria-hidden="true" className={`tile-guitar grid shrink-0 place-items-center rounded-[6px] ${cardio ? 'blue' : ''}`} style={{ width: size, height: size }}>
      {cardio ? <span className="grid place-items-center rounded-full bg-[#0E0E10] p-1.5 text-white"><Icon name={cardio === 'bike' ? 'bike' : 'walk'} size={size * 0.38} /></span>
        : <span className="stencil tile-num" style={{ fontSize: size * 0.6 }}>{n}</span>}
    </div>
  );
});
