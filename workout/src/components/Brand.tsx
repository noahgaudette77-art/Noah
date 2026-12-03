import { useId } from 'react';

/** Tempo mark: three bars = 3 s down, the 1 s drive, the reset. */
export function Mark({ size = 30 }: { size?: number }) {
  const id = `tm${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FF7A3A" /><stop offset="1" stopColor="#E8480F" /></linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <rect x="7" y="8" width="18" height="4" rx="2" fill="#170700" />
      <rect x="14" y="14" width="4" height="11" rx="2" fill="#170700" />
      <rect x="20" y="18.5" width="5" height="3" rx="1.5" fill="#170700" opacity=".5" />
    </svg>
  );
}

/** Florida Keys sunset: half a sun cut by horizon lines. */
export function Sun({ className = '' }: { className?: string }) {
  const id = `sun${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 24 14" className={className} aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE97A" /><stop offset="0.5" stopColor="#FF8A4C" /><stop offset="1" stopColor="#FF3D8B" /></linearGradient></defs>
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

/** The app mark: a dawn tile with a half sun on the horizon. Every day is a sunrise you earn. */
export function AppMark({ size = 24 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs><linearGradient id={`am${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFC46B" /><stop offset="1" stopColor="#FF6B5A" /></linearGradient></defs>
      <rect width="24" height="24" rx="6.5" fill={`url(#am${id})`} />
      <path d="M6.6 15.6a5.4 5.4 0 0 1 10.8 0z" fill="#1A1024" />
      <rect x="4.6" y="17.2" width="14.8" height="1.9" rx="0.95" fill="#1A1024" />
    </svg>
  );
}

/** The wordmark: the mark, N/G12 in bold, Iron Room in grey. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`} aria-label="N/G12 Iron Room">
      <AppMark size={22} />
      <span className="text-[17px] font-bold leading-none tracking-[-0.02em]" aria-hidden="true">N/G12</span>
      <span className="text-[17px] font-medium leading-none tracking-[-0.02em] text-ash" aria-hidden="true">Iron Room</span>
    </span>
  );
}
