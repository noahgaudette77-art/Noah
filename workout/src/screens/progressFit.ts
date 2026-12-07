// Progress's first screen (src/screens/Body.tsx lays it out; src/components/states.tsx's skeleton stands the same):
// where the weigh-in action goes and how tall the chart is drawn. Kept apart from Body.tsx so the skeleton can read
// the rule without pulling the page's code into the first load.

/** The chart's bounds on a phone. Under 140 it stops reading as a line (its 26 px lane and 24 px of dates leave 90 for
 *  it); over 360 it is a wall of air. Only a phone too short for anything else takes it to 112 (`below`, under). */
const PLOT_MIN = 140, PLOT_MAX = 360, PLOT_FLOOR = 112;
/**
 * Where the page's action stands (progress.css, .pg[data-dock]):
 *   bar     pinned in the slot above the tab bar, the same slot as Today's Start bar
 *   inline  in the page, 24 px under the range control: while a session runs (the shell's bar owns the slot), or before
 *           the first reading (the action stands where the first one will be drawn)
 *   below   in the page a section (48 px) under the range control, under the first screen: a short phone
 */
export type Dock = 'bar' | 'inline' | 'below';
/**
 * What the first screen stands under the plot, from its foot down to the floor of the room, by where the action
 * stands. First the range control (12 and its 50), then:
 *   bar     the 64 px bar, the 36 px over the tab bar and the slot's 40 px fade, whose clear top 2 px the range
 *           control may touch (138)
 *   inline  24 px, the 64 px action, and 4 px clear of the tab bar's 36 px fade (128)
 *   below   only 8 px clear of the tab bar's fade (44): the first screen ends on the range control
 */
const UNDER: Record<Dock, number> = { bar: 200, inline: 190, below: 106 };

/**
 * The first screen as a phone lays it out: from the room under the plot's top (`free`: the probe's height less the
 * plot's top, scrolled to the top), whether the action goes below it and how tall the chart is drawn. Where the action
 * stays, the range control and the action stand whole under the chart (a chart of PLOT_MIN at least); where it goes,
 * the range control ends clear of the tab bar's fade. Pure (tests/progress-dock.test.ts).
 */
export function firstScreen(free: number, dock: Exclude<Dock, 'below'>, mayGoBelow: boolean): { below: boolean; plot: number } {
  const below = mayGoBelow && free - UNDER[dock] < PLOT_MIN;
  const room = free - UNDER[below ? 'below' : dock];
  return { below, plot: Math.round(Math.max(below ? PLOT_FLOOR : PLOT_MIN, Math.min(PLOT_MAX, room))) };
}
