// One way to show pounds lifted: under 1,000 in full ("850 lb"), then "1.2k", "12.4k" (never "0.0k").
export function fmtVolume(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 1000) return String(Math.round(n));
  return `${(Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, '')}k`;
}
