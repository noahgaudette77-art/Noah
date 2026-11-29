// One number/unit formatter for the whole app (reality pass, defect 5). Every weight, volume, count and
// duration on screen goes through here, so "0 lb", "1,250 lb" and "12.4k lb" read the same everywhere.

const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Whole numbers with grouping: 1250 → "1,250". Non-finite → "–". */
export function fmtInt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–';
  return int.format(Math.round(n));
}

/** Compact: below 10,000 in full ("9,999"), then "12.4k", "250k", "1.2M". Trailing ".0" is dropped ("12k"). */
export function fmtCompact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–';
  const a = Math.abs(n), sign = n < 0 ? '−' : '';
  const trim = (s: string) => s.replace(/\.0$/, '');
  if (a < 10_000) return sign + int.format(Math.round(a));
  if (a < 100_000) return sign + trim(one.format(Math.floor(a / 100) / 10)) + 'k';
  if (a < 1_000_000) return sign + int.format(Math.floor(a / 1000)) + 'k';
  return sign + trim(one.format(Math.floor(a / 100_000) / 10)) + 'M';
}

/** Lifted volume / load: 0 → "0 lb", 1250 → "1,250 lb", 12400 → "12.4k lb". */
export const fmtLb = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '–' : `${fmtCompact(n)} lb`);

/** Body weight to one decimal: 224.62 → "224.6 lb". */
export const fmtBodyLb = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '–' : `${one.format(n)} lb`);

/** One decimal, no unit: for the big numerals that carry their unit separately. */
export const fmt1 = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '–' : one.format(n));

/** Value with its unit split, for a big numeral plus a small unit: 12400 → { value: "12.4k", unit: "lb" }. */
export const splitLb = (n: number) => ({ value: fmtCompact(n), unit: 'lb' });

/** Signed change: +1.2, −0.4, 0. */
export function fmtDelta(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '–';
  const r = Number(n.toFixed(digits));
  if (r === 0) return '0';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}`;
}

/** Minutes: 64 → "64 min", 0 → "0 min". */
export const fmtMin = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '–' : `${fmtInt(n)} min`);

/** Count with a singular/plural noun: (1, 'set') → "1 set", (12, 'set') → "12 sets". */
export const fmtCount = (n: number, noun: string, plural = `${noun}s`) => `${fmtInt(n)} ${n === 1 ? noun : plural}`;

/** A set: 35 × 10, or 10 for bodyweight. */
export const fmtSet = (weight: number, reps: number) => (weight ? `${fmtInt(weight)} × ${fmtInt(reps)}` : `${fmtInt(reps)} reps`);

/** Body weight a person could plausibly weigh; anything else is shown as a data error, never computed with. */
export const plausibleBodyLb = (n: number | null | undefined) => n != null && Number.isFinite(n) && n >= 80 && n <= 600;
