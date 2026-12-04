import { memo } from 'react';
import { Icon } from './Icon';

/** A station number on an iron tile. Cardio shows its machine. */
export const Thumb = memo(function Thumb({ n, cardio, size = 48 }: { n?: number | string; cardio?: 'bike' | 'treadmill' | string; size?: number }) {
  return (
    <div aria-hidden="true" className="grid shrink-0 place-items-center rounded-s bg-iron shadow-lit" style={{ width: size, height: size }}>
      {cardio ? <Icon name={cardio === 'bike' ? 'bike' : 'walk'} size={size * 0.44} className="text-concrete" weight="fill" />
        : <span className="t-data leading-none text-concrete" style={{ fontSize: Math.round(size * 0.29) }}>{n}</span>}
    </div>
  );
});
