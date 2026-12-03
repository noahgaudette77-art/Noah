import { memo } from 'react';
import { Icon } from './Icon';

/** A station number on a graphite tile. Cardio shows its machine. */
export const Thumb = memo(function Thumb({ n, cardio, size = 48 }: { n?: number | string; cardio?: 'bike' | 'treadmill' | string; size?: number }) {
  return (
    <div aria-hidden="true" className="grid shrink-0 place-items-center rounded-[14px] bg-iron" style={{ width: size, height: size }}>
      {cardio ? <Icon name={cardio === 'bike' ? 'bike' : 'walk'} size={size * 0.44} className="text-accent" weight="fill" />
        : <span className="tnum font-bold leading-none tracking-[-0.02em] text-chalk" style={{ fontSize: size * 0.4 }}>{n}</span>}
    </div>
  );
});
