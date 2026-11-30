import { memo } from 'react';
import { Icon } from './Icon';

/** A station number on a 70s jersey-stripe tile: cream numeral outlined in brown. */
export const Thumb = memo(function Thumb({ n, cardio, size = 56 }: { n?: number | string; cardio?: 'bike' | 'treadmill' | string; size?: number }) {
  return (
    <div aria-hidden="true" className={`tile70 grid shrink-0 place-items-center rounded-[14px] ${cardio ? 'teal' : ''}`} style={{ width: size, height: size }}>
      {cardio ? <span className="grid place-items-center rounded-full bg-[#1C3F3D] p-1.5 text-[#F3E3C3]"><Icon name={cardio === 'bike' ? 'bike' : 'walk'} size={size * 0.38} /></span>
        : <span className="stencil tile-num" style={{ fontSize: size * 0.6 }}>{n}</span>}
    </div>
  );
});
