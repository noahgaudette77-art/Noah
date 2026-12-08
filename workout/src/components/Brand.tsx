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

/** The app mark: the N/G12 slash monogram on a soot tile with the lamp's pool, as the home-screen icon
 *  (tools/gen-pwa.mjs draws the same marks on the same 100-unit grid). */
export function AppMark({ size = 24 }: { size?: number }) {
  const id = `am${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className="shrink-0">
      <defs><radialGradient id={id} cx="50%" cy="-4%" r="100%"><stop offset="0" stopColor="#FF9A2E" stopOpacity=".3" /><stop offset="1" stopColor="#FF9A2E" stopOpacity="0" /></radialGradient></defs>
      <rect width="100" height="100" rx="23" fill="#0D0B09" /><rect width="100" height="100" rx="23" fill={`url(#${id})`} />
      <rect x="0.75" y="0.75" width="98.5" height="98.5" rx="22.5" fill="none" stroke="#EEE9DE" strokeOpacity="0.12" strokeWidth="1.5" />
      <g style={{ fontFamily: 'var(--display)' }}>
        <text x="19" y="62" fontWeight="900" fontSize="42" letterSpacing="-2" fill="#EEE9DE">N</text>
        <text x="54" y="62" fontWeight="900" fontSize="42" letterSpacing="-2" fill="#EEE9DE">G</text>
        <text x="50" y="84" textAnchor="middle" fontWeight="800" fontSize="13" letterSpacing="2" fill="#9C958A">12</text>
      </g>
      <path d="M44 70 L58 26" stroke="#FF9A2E" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

/** The wordmark: the monogram tile, then N/G12 in the display face with its slash in amber, then Iron Room. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap leading-none ${className}`} role="img" aria-label="N/G12 Iron Room">
      <AppMark size={30} />
      <span className="inline-flex items-baseline gap-[0.4em] text-[19px]" aria-hidden="true">
        <span className="font-display font-extrabold tracking-[-0.03em] text-bone">N<span className="text-amber">/</span>G12</span>
        <span className="text-[0.79em] font-medium text-concrete">Iron Room</span>
      </span>
    </span>
  );
}
