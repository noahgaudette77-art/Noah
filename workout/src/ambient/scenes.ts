// The wall's scenes: where the lamp hangs and how hard it burns on each screen (DESIGN.md sections 6 and 8).
// Pure data and pure functions; the renderer in engine.ts eases between them.

/** Everything about the light that a screen can ask for. Every field is a plain number so scenes can be eased. */
export interface Scene {
  /** the wall's material: 0 cast concrete. Every screen stands on the one concrete wall (DESIGN.md section 6: the wall
   *  takes no part in a cut, and only its light changes after one); 1, the brick return wall, is kept for the shader
   *  but no scene asks for it, and its textures are never fetched. */
  mat: number;
  /** lamp x, as a fraction of the viewport width */
  x: number;
  /** lamp y, as a fraction of the viewport height; negative hangs above the top of the screen */
  y: number;
  /** how far the pool reaches before it falls to soot, as a fraction of the viewport height */
  reach: number;
  /** half-angle of the shade's cone in degrees; 180 is a bare pool with no cone */
  cone: number;
  /** brightness; 1 is Today, 0 is off */
  level: number;
  /** share of --amber-core in the hot centre, 0 (all amber, warm) to 1 */
  core: number;
  /** the red light leak from the right edge, 0 to 1 */
  leak: number;
}

export const SCENE_KEYS = ['mat', 'x', 'y', 'reach', 'cone', 'level', 'core', 'leak'] as const satisfies readonly (keyof Scene)[];

const scene = (mat: number, x: number, y: number, reach: number, cone: number, level: number, core = 0.5): Scene =>
  ({ mat, x, y, reach, cone, level, core, leak: 0 });

// One wall for every page: cast concrete. A move between pages changes only where the lamp hangs and how hard it
// burns, once the cut is over; the wall itself never changes under the tap.
export const SCENES = {
  /** the lamp top centre, the brightest wall in the app: the hero sits in its pool */
  today: scene(0, 0.5, -0.1, 0.25, 46, 1, 0.6),
  /** the lamp top left and hung lower */
  week: scene(0, 0.16, -0.06, 0.2, 40, 0.74),
  /** the lamp top right, a narrower pool */
  progress: scene(0, 0.84, -0.08, 0.2, 30, 0.8),
  /** dim and far */
  history: scene(0, 0.5, -0.3, 0.34, 34, 0.5, 0.3),
  /** concrete, the lamp almost off */
  settings: scene(0, 0.5, -0.1, 0.22, 44, 0.16, 0.2),
  /** concrete, medium */
  exercise: scene(0, 0.62, -0.1, 0.22, 42, 0.62),
  /** concrete, a tight pool behind the numerals and soot everywhere else */
  session: scene(0, 0.5, 0.7, 0.15, 180, 0.5, 0.4),
  /** concrete, warm and wide */
  summary: scene(0, 0.5, -0.14, 0.34, 62, 0.86, 0.15),
} as const satisfies Record<string, Scene>;

export type SceneName = keyof typeof SCENES;

/** A bare bulb (no shade) from this half-angle up. */
export const OPEN_CONE = 165;
/**
 * Does a change of scene relight the room rather than swing the lamp? A lamp that moves to another part of the room
 * (by more than a third of the screen's height, or between a bare bulb and a shade: into or out of the session) goes
 * down where it hangs and comes up where it hangs next. Carried through the page instead, its pool would pass under the
 * content, and with a shade the place under the new lamp would stay darker than its sides until the very end.
 */
export const relights = (a: Pick<Scene, 'y' | 'cone'>, b: Pick<Scene, 'y' | 'cone'>) =>
  Math.abs(b.y - a.y) > 0.3 || (a.cone >= OPEN_CONE) !== (b.cone >= OPEN_CONE);

/** Which scene a route gets. Unknown routes get the exercise wall: concrete, medium. */
export function sceneNameForPath(path: string): SceneName {
  const p = path.split('?')[0];
  if (p === '/' || p === '') return 'today';
  if (p === '/week' || p.startsWith('/day/')) return 'week';
  if (p === '/body') return 'progress';
  if (p === '/history') return 'history';
  if (p === '/settings') return 'settings';
  if (p === '/workout') return 'session';
  if (p.startsWith('/summary')) return 'summary';
  return 'exercise';
}
export const sceneForPath = (path: string): Scene => SCENES[sceneNameForPath(path)];

// ---------- the flicker ----------
// A flicker is a quick dip and recovery. Dips never start closer together than DIP_GAP, so no second ever holds
// more than three (DESIGN.md section 6; WCAG 2.3.1 allows three flashes a second).
export const DIP_GAP = 340;
export interface Dip { at: number; depth: number }

/** Can a dip start at `now`, given when the last one started? */
export const dipAllowed = (last: number, now: number) => now - last >= DIP_GAP;

/** One flicker: usually a single dip, sometimes two, rarely three. `rnd` returns 0..1. */
export function planFlicker(now: number, last: number, rnd: () => number): Dip[] {
  const r = rnd();
  const n = r < 0.68 ? 1 : r < 0.92 ? 2 : 3;
  const out: Dip[] = [];
  let at = Math.max(now, last + DIP_GAP);
  for (let i = 0; i < n; i++) {
    out.push({ at, depth: 0.26 + rnd() * 0.3 });
    at += DIP_GAP + rnd() * 120;
  }
  return out;
}

/** The wait until the next unprompted flicker: 20 to 60 seconds. */
export const nextFlickerIn = (rnd: () => number) => 20000 + rnd() * 40000;
