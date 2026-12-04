import { useId } from 'react';

/** Florida Keys sunset: half a sun cut by horizon lines. The TV's channel bug; its colours are the TV's own. */
export function Sun({ className = '' }: { className?: string }) {
  const id = `sun${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 24 14" className={className} aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE97A" /><stop offset="0.5" stopColor="rgb(255,138,76)" /><stop offset="1" stopColor="#FF3D8B" /></linearGradient></defs>
      <path d="M1 13 A11 11 0 0 1 23 13 Z" fill={`url(#${id})`} />
      <rect x="0" y="7.2" width="24" height="1.1" fill="#120910" /><rect x="0" y="9.6" width="24" height="1.2" fill="#120910" /><rect x="0" y="11.8" width="24" height="1.3" fill="#120910" />
    </svg>
  );
}

/** 'N/G12 Iron Room' in the sunset brush script, as on the demo videos. */
export function SunsetLogo({ className = '', sun = 'h-[14px] w-[24px]', text = 'text-[24px]' }: { className?: string; sun?: string; text?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <Sun className={sun} />
      <span className={`sunset-script whitespace-nowrap ${text}`}>N/G12 Iron Room</span>
    </span>
  );
}

/** The app mark: a soot tile, the lamp at the top centre, and the cut under it. */
export function AppMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="0.5" y="0.5" width="23" height="23" rx="5.5" fill="#0D0B09" stroke="#EEE9DE" strokeOpacity="0.14" />
      <circle cx="12" cy="4.9" r="1.35" fill="#FF9A2E" />
      {/* the cut: 12 degrees off vertical */}
      <line x1="13.38" y1="8.2" x2="10.62" y2="19.4" stroke="#FF2A2F" strokeWidth="1.75" />
    </svg>
  );
}

/** The wordmark: N/G12 in the display face, its slash drawn as the cut (2 px, a little taller than the letters,
 *  at the blade's angle), then Iron Room in the interface face. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline gap-[0.42em] whitespace-nowrap text-[19px] leading-none ${className}`} role="img" aria-label="N/G12 Iron Room">
      <span className="font-display font-semibold tracking-[-0.01em] text-bone [font-variant-numeric:lining-nums]" aria-hidden="true">
        N<span className="relative mx-[0.07em] inline-block h-[0.98em] w-[0.3em] align-[-0.15em]"><span className="absolute left-[calc(50%-1px)] top-0 h-full w-[2px] rotate-[12deg] bg-cut" /></span>G12
      </span>
      <span className="text-[0.79em] font-medium tracking-[-0.005em] text-concrete" aria-hidden="true">Iron Room</span>
    </span>
  );
}
