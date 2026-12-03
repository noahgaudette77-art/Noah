// The living sky behind every page (see .backdrop in index.css). Today colours it by the day's training;
// every other page has its own quieter sky. The colours glide between pages through registered CSS properties.
import type { DayPlan } from '../data/types';

export type SkyName = 'dawn' | 'rose' | 'tide' | 'dusk' | 'ember' | 'slate';

const SKIES: Record<SkyName, [string, string]> = {
  dawn: ['#FF7A4D', '#FFB35C'], // upper body
  rose: ['#B65CFF', '#FF6FA0'], // lower body
  tide: ['#1FC7B6', '#6FE3A0'], // cardio and conditioning
  dusk: ['#5867FF', '#A58BFF'], // rest
  ember: ['#FF6B5A', '#FFC857'], // history: everything you've done
  slate: ['#4A538F', '#6E78B8'], // settings
};

/** The sky for a training day: by what the day trains. */
export function skyForPlan(plan: Pick<DayPlan, 'key' | 'kind'>): SkyName {
  if (plan.kind === 'rest') return 'dusk';
  if (plan.kind !== 'strength') return 'tide';
  return /lower/i.test(plan.key) ? 'rose' : 'dawn';
}

/** The sky for a page that isn't Today. Today sets its own. */
export function skyForPath(path: string): { name: SkyName; o: number } | null {
  if (path === '/') return null;
  if (path === '/week' || path.startsWith('/day')) return { name: 'dusk', o: 0.6 };
  if (path === '/body') return { name: 'tide', o: 0.55 };
  if (path === '/history' || path.startsWith('/summary')) return { name: 'ember', o: 0.5 };
  if (path === '/settings') return { name: 'slate', o: 0.55 };
  if (path === '/workout') return { name: 'dawn', o: 0.28 };
  return { name: 'dawn', o: 0.45 };
}

/** The two colours of a sky. */
export const skyColors = (name: SkyName): [string, string] => SKIES[name];

export function setSky(name: SkyName, o = 1) {
  if (typeof document === 'undefined') return;
  const [a, b] = SKIES[name];
  const r = document.documentElement.style;
  r.setProperty('--sky-a', a);
  r.setProperty('--sky-b', b);
  r.setProperty('--sky-o', String(o));
}
