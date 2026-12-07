// One way to show pounds lifted, everywhere: the whole figure with a thousands separator ("850", "6,300",
// "40,600"), never abbreviated and never "0.0k".
export function fmtVolume(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  return Math.round(n).toLocaleString('en-US');
}
