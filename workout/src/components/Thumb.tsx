import { memo } from 'react';
import { Icon } from './Icon';

/** A station number: a hairline square, the numeral in the Didone. Cardio shows its machine. */
export const Thumb = memo(function Thumb({ n, cardio, size = 48 }: { n?: number | string; cardio?: 'bike' | 'treadmill' | string; size?: number }) {
  return (
    <div aria-hidden="true" className="tile70 grid shrink-0 place-items-center rounded-[12px]" style={{ width: size, height: size }}>
      {cardio ? <Icon name={cardio === 'bike' ? 'bike' : 'walk'} size={size * 0.42} className="text-ash" weight="regular" />
        : <span className="font-serif font-medium leading-none" style={{ fontSize: size * 0.5 }}>{n}</span>}
    </div>
  );
});
