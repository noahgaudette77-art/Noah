// The Iron Room icon family (DESIGN.md section 5). Drawn for this product on a 24 px grid:
// 1.5 px stroke (bold 2), butt caps, mitre joins, currentColor, no fills, 2 px safe margin.
// Straight runs, true circles, sharp joins, and the blade's 12 degree diagonal where it belongs.
//
// weight="fill" is the active state: the glyph's main shape is filled and a 1.5 px notch at the same
// 12 degrees is cut through it. This file is plain data (erasable TypeScript only) so build scripts
// can import it directly with Node.

/** tan(12deg): the blade. */
export const T = 0.2126;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A true circle as two arcs, starting at nine o'clock. */
const circle = (cx: number, cy: number, r: number) =>
  `M${r2(cx - r)} ${cy}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0z`;

/** A sharp rectangle. */
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;

/** The blade: a line 12 degrees off vertical through (cx, cy), reaching `half` above and below. */
const blade = (cx: number, cy = 12, half = 12) =>
  `M${r2(cx + T * half)} ${r2(cy - half)}L${r2(cx - T * half)} ${r2(cy + half)}`;

export type Glyph = {
  /** Outline state: stroked paths, in drawing order. */
  s: string[];
  /** Fill state: the main shape, filled and stroked. Without it, fill falls back to the bold outline. */
  f?: string;
  /** Fill state: strokes that stay beside the main shape. */
  k?: string[];
  /** Fill state: strokes knocked out of the main shape. */
  o?: string;
  /** Fill state: the 12 degree notch knocked out of the main shape. */
  n?: string;
  /** Fill state only: light strokes that switch on (the lamp). */
  l?: string[];
  /** Fill state: small solid parts drawn outside the notch (a plotted point). */
  d?: string;
  /** Centre of rotation for glyphs that turn (user units). */
  c?: [number, number];
};

// Shared parts.
const TRAY = 'M3.75 14.25v6h16.5v-6';
const SHELF = 'M4.5 3.5h15M4.5 6.75h15';
const SPEAKER = 'M3.75 9h3.75l5.25-4.5v15L7.5 15H3.75z';
const WEEK_TICKS = [3.5, 6.33, 9.17, 12, 14.83, 17.67, 20.5].map((x, i) => (i === 3 ? `M${x} 4.5v9` : `M${x} 8.25v5.25`)).join('');
const SHADE = 'M8.25 7h7.5l4.5 8H3.75z';
const LEDGER = rect(4.5, 3.75, 15, 16.5);
const FRAME = rect(3.75, 5.25, 16.5, 13.5);
const RIBBON = 'M9.9 9.65L6.75 2.75h4.5L12 4.5l.75-1.75h4.5L14.1 9.65';
const TAILS = 'M8.5 14.73L7.5 20l4.5-2 4.5 2-1-5.27';
const BOWL = 'M7 3.75h10V9a5 5 0 0 1-10 0z';
const FLAG = 'M5.25 4.5h14.5l-3 4.5 3 4.5H5.25';
const CAN = 'M5.75 6L8.8 20.5h6.4L18.25 6';
const PENCIL = 'M16.5 4L20 7.5 9.5 18 4 20l2-5.5z';
const METRONOME = 'M8.62 6.75h6.76l2.87 13.5H5.75z';
const THERMO = 'M8.25 13.94V3.75h4.5v10.19a4 4 0 1 1-4.5 0z';
const MOON = 'M10.81 4.59A8 8 0 1 0 19.91 13.69A6.5 6.5 0 0 1 10.81 4.59z';
const BOLT = 'M9.5 2.75h5l-2 7h6L9 21.25l2-8H5.5z';
const ALMOND = 'M2.75 12A10.53 10.53 0 0 1 21.25 12A10.53 10.53 0 0 1 2.75 12z';
const MEGAPHONE = 'M3.75 9.5h3.5L20 4.5v15L7.25 14.5h-3.5z';
const TORSO = 'M3.75 4.5h16.5l-4.5 10 .75 5h-9l.75-5z';
const PECS = 'M3.75 4.5h16.5l-2.36 5.25H6.11z';
const BELLY = 'M6.9 11.5h10.2l-1.35 3 .75 5h-9l.75-5z';
const DOME_ARM = 'M4 17.25a4.75 4.75 0 0 1 9.5 0';
const DOME_LEG = 'M4 10.5a4.75 4.75 0 0 1 9.5 0';
const AREA = 'M3.5 16l5-4.5 4 2.5 6.25-8.25v14.5H3.5z';
const DOOR_LIGHT = 'M5.25 2.75h13.5l-7.5 2.75v13l7.5 2.75H5.25z';
/** a key pointing back: square on the right, a point on the left (45 degrees, like the chevrons) */
const BACKSPACE = 'M9.75 5.25h11v13.5h-11L3 12z';

const G = {
  // ---- Tabs ---------------------------------------------------------------------------------------
  // The pendant lamp: cord and shade. Its light only exists when it is on.
  lamp: {
    s: ['M12 2v5', SHADE],
    f: SHADE, n: blade(14.5, 11, 5.5),
    k: ['M12 2v5'],
    l: ['M12 18v4', 'M7.25 17.75l-2 3.45', 'M16.75 17.75l2 3.45'],
  },
  // Seven marks over a rail; the tall one is today.
  week: { s: ['M2.75 18h18.5', WEEK_TICKS], f: rect(2.75, 15.75, 18.5, 4.5), n: blade(15.25, 18, 4), k: [WEEK_TICKS] },
  // A rising plotted line that ends on a point, over its axis.
  progress: {
    s: ['M2.75 20.25h18.5', 'M3.5 16l5-4.5 4 2.5 4.89-6.46', circle(18.75, 5.75, 2.25)],
    f: AREA, n: blade(10.25), d: circle(18.75, 5.75, 2.25),
  },
  // The ledger: a bound book of rows.
  history: { s: [LEDGER, 'M8.25 3.75v16.5', 'M11.25 8.25h5.25M11.25 12h5.25'], f: LEDGER, o: 'M8.25 3v18', n: blade(14.75) },
  // Two sliders.
  settings: {
    s: ['M2.75 7.5h9.75M18.5 7.5h2.75', circle(15.5, 7.5, 3), 'M2.75 16.5H5.5M11.5 16.5h9.75', circle(8.5, 16.5, 3)],
    f: circle(15.5, 7.5, 3) + circle(8.5, 16.5, 3), n: blade(15.5, 7.5, 4.5) + blade(8.5, 16.5, 4.5),
    k: ['M2.75 7.5h9.75M18.5 7.5h2.75', 'M2.75 16.5H5.5M11.5 16.5h9.75'],
  },

  // ---- Transport ----------------------------------------------------------------------------------
  play: { s: ['M7.5 4.5v15L20 12z'], f: 'M7.5 4.5v15L20 12z', n: blade(11.5) },
  pause: { s: [rect(5.75, 4.5, 4.25, 15), rect(14, 4.5, 4.25, 15)], f: rect(5.75, 4.5, 4.25, 15) + rect(14, 4.5, 4.25, 15) },
  skip: { s: ['M5 5v14l10.5-7z', 'M18.75 5v14'], f: 'M5 5v14l10.5-7z', n: blade(8.5), k: ['M18.75 5v14'] },
  // Again, from the top of the tape: the arc runs back, the triangle plays.
  replay: {
    s: ['M5 12.75a7.5 7.5 0 1 0 7.5-7.5a7.5 7.5 0 0 0-3.75 1L4.25 8.85', 'M4.25 3.5v5.35H9.6', 'M10.75 9.75v6l5-3z'],
    f: 'M10.75 9.75v6l5-3z', k: ['M5 12.75a7.5 7.5 0 1 0 7.5-7.5a7.5 7.5 0 0 0-3.75 1L4.25 8.85', 'M4.25 3.5v5.35H9.6'],
  },
  // Back to the first mark.
  restart: { s: ['M4 4.5v15', 'M20.25 12H8.5', 'M13.5 6.5L8 12l5.5 5.5'] },
  // Try again: one clockwise turn.
  retry: { s: ['M19 12.75a7.5 7.5 0 1 1-7.5-7.5a7.5 7.5 0 0 1 3.75 1l4.5 2.6', 'M19.75 3.5v5.35H14.4'], c: [11.5, 12.75] },
  swap: { s: ['M3.5 8.25h15.75L14.5 3.5', 'M20.5 15.75H4.75L9.5 20.5'] },

  // ---- Marks --------------------------------------------------------------------------------------
  plus: { s: ['M12 4.5v15', 'M4.5 12h15'] },
  minus: { s: ['M4.5 12h15'] },
  check: { s: ['M4 12.5l5.25 5.25L20 7'] },
  close: { s: ['M5.5 5.5l13 13', 'M18.5 5.5l-13 13'] },
  'chevron-right': { s: ['M9 4.5l7.5 7.5L9 19.5'] },
  'chevron-left': { s: ['M15 4.5L7.5 12l7.5 7.5'] },
  'chevron-down': { s: ['M4.5 9l7.5 7.5L19.5 9'] },
  'chevron-up': { s: ['M4.5 15L12 7.5l7.5 7.5'] },
  up: { s: ['M12 20.5V4', 'M5.5 10.5L12 4l6.5 6.5'] },
  // Delete one character: the key's own shape pointing back, a cross inside it (the keypad's delete key).
  backspace: { s: [BACKSPACE, 'M12.5 9.25l5.5 5.5M18 9.25l-5.5 5.5'], f: BACKSPACE, o: 'M12.5 9.25l5.5 5.5M18 9.25l-5.5 5.5' },

  // ---- Moving data: the tray is this phone, the shelf is the store above it -------------------------
  import: { s: ['M12 2.75V16', 'M6.75 10.75L12 16l5.25-5.25', TRAY] },
  export: { s: ['M12 16V3.5', 'M6.75 8.75L12 3.5l5.25 5.25', TRAY] },
  backup: { s: [SHELF, 'M12 21.25v-10.5', 'M6.75 16L12 10.75 17.25 16'] },
  restore: { s: [SHELF, 'M12 9.5v11', 'M6.75 15.25L12 20.5l5.25-5.25'] },
  share: {
    s: [circle(6.5, 12, 2.5), 'M8.65 10.73l6.7-3.96', circle(17.5, 5.5, 2.5), 'M8.65 13.27l6.7 3.96', circle(17.5, 18.5, 2.5)],
    f: circle(6.5, 12, 2.5) + circle(17.5, 5.5, 2.5) + circle(17.5, 18.5, 2.5), k: ['M8.65 10.73l6.7-3.96M8.65 13.27l6.7 3.96'],
  },
  copy: { s: [rect(3.75, 8.25, 12, 12), 'M8.25 8.25v-4.5h12v12h-4.5'], f: rect(3.75, 8.25, 12, 12), n: blade(10.25, 14.25, 9), k: ['M8.25 8.25v-4.5h12v12h-4.5'] },
  link: { s: ['M10 7.5H3.75v9H10', 'M8 12h8', 'M14 7.5h6.25v9H14'] },
  external: { s: ['M10.5 5.25H3.75v15h15V13.5', 'M20.25 3.75L10.5 13.5', 'M13.5 3.75h6.75v6.75'] },
  install: { s: [rect(6.75, 2.75, 10.5, 18.5), 'M12 6.5v7.75', 'M8.75 11L12 14.25 15.25 11', 'M10.5 17.75h3'] },
  trash: { s: ['M3.5 6h17', 'M9 6V3.25h6V6', CAN], f: CAN + 'z', n: blade(12.6, 13.25, 9), k: ['M3.5 6h17', 'M9 6V3.25h6V6'] },
  edit: { s: [PENCIL, 'M6 14.5L9.5 18'], f: PENCIL, o: 'M6 14.5L9.5 18' },
  lock: {
    s: [rect(5.25, 10.5, 13.5, 10.5), 'M8.25 10.5v-3a3.75 3.75 0 0 1 7.5 0v3', 'M12 14.25v3'],
    f: rect(5.25, 10.5, 13.5, 10.5), n: blade(12, 15.75, 7), k: ['M8.25 10.5v-3a3.75 3.75 0 0 1 7.5 0v3'],
  },

  // ---- Status -------------------------------------------------------------------------------------
  info: { s: [circle(12, 12, 8.5), 'M12 7v1.75', 'M12 11v5.75'], f: circle(12, 12, 8.5), o: 'M13.04 7L12.67 8.75M12.19 11L10.97 16.75' },
  alert: { s: ['M12 4l8.5 15.5h-17z', 'M12 9.5v5', 'M12 16.25v1.5'], f: 'M12 4l8.5 15.5h-17z', o: 'M12.87 9.5L11.81 14.5M11.44 16.25L11.12 17.75' },
  error: { s: [circle(12, 12, 8.5), 'M8.75 8.75l6.5 6.5', 'M15.25 8.75l-6.5 6.5'], f: circle(12, 12, 8.5), o: 'M8.75 8.75l6.5 6.5M15.25 8.75l-6.5 6.5' },
  // The line, cut: the two ends no longer meet.
  offline: { s: ['M2.75 10.5h7', blade(12, 12, 7.5), 'M14.25 13.5h7'] },

  // ---- Sound, voice, feel -------------------------------------------------------------------------
  'sound-on': { s: [SPEAKER, 'M15.5 9.55a3.5 3.5 0 0 1 0 4.9', 'M18 7.1a7 7 0 0 1 0 9.8'], f: SPEAKER, k: ['M15.5 9.55a3.5 3.5 0 0 1 0 4.9', 'M18 7.1a7 7 0 0 1 0 9.8'] },
  'sound-off': { s: [SPEAKER, 'M15.75 9.25l5.5 5.5', 'M21.25 9.25l-5.5 5.5'], f: SPEAKER, k: ['M15.75 9.25l5.5 5.5M21.25 9.25l-5.5 5.5'] },
  // The voice in the room: a loudhailer, not a microphone (nothing is recorded).
  narrator: { s: [MEGAPHONE, 'M7.25 9.5v5', 'M10 15.6V20'], f: MEGAPHONE, n: blade(13.25), k: ['M10 15.6V20'] },
  // One slow cycle between two walls.
  'room-tone': { s: ['M3 4.5v15', 'M6 12a3 3 0 0 1 6 0a3 3 0 0 0 6 0', 'M21 4.5v15'] },
  // The metronome; its arm is the blade.
  ticks: { s: [METRONOME, 'M6.44 17h11.12', 'M10.9 17L14.09 2'], f: METRONOME, o: 'M10.9 17L14.09 2', k: ['M13.24 6L14.09 2'] },
  haptics: {
    s: [rect(8.25, 3.75, 7.5, 16.5), 'M5.25 8.25v7.5M2.75 10.5v3', 'M18.75 8.25v7.5M21.25 10.5v3'],
    f: rect(8.25, 3.75, 7.5, 16.5), n: blade(12), k: ['M5.25 8.25v7.5M2.75 10.5v3', 'M18.75 8.25v7.5M21.25 10.5v3'],
  },
  // The intro: a door left open, light on the other side.
  vibe: { s: ['M5.25 21.25V2.75h13.5v18.5', 'M18.75 2.75l-7.5 2.75v13l7.5 2.75', 'M13.5 12H15'], f: DOOR_LIGHT, k: ['M18.75 2.75v18.5', 'M13.5 12H15'] },

  // ---- Measures -----------------------------------------------------------------------------------
  timer: { s: [circle(12, 13.25, 7.5), 'M9.5 2.75h5', 'M12 2.75v3', 'M12 13.25v-4.5'], f: circle(12, 13.25, 7.5), n: 'M12 13.25L13.91 4.25', k: ['M9.5 2.75h5', 'M12 2.75v3'] },
  calendar: {
    s: [rect(3.75, 5.25, 16.5, 15), 'M3.75 9.75h16.5', 'M8.25 2.75v4.5M15.75 2.75v4.5'],
    f: rect(3.75, 5.25, 16.5, 15), o: 'M3 9.75h18', n: blade(12.75, 15.5, 6), k: ['M8.25 2.75v2.5M15.75 2.75v2.5'],
  },
  scale: { s: [rect(3.75, 3.75, 16.5, 16.5), 'M7.5 11.25a4.5 4.5 0 0 1 9 0z', 'M12 11.25l.74-3.5'], f: rect(3.75, 3.75, 16.5, 16.5), o: 'M7.5 11.25a4.5 4.5 0 0 1 9 0z', n: 'M12 11.25l.74-3.5' },
  ruler: { s: [rect(2.75, 7.5, 18.5, 9), 'M6.45 7.5v3.25M10.15 7.5v4.75M13.85 7.5v3.25M17.55 7.5v4.75'], f: rect(2.75, 7.5, 18.5, 9), o: 'M6.45 6.5v4.25M10.15 6.5v5.75M13.85 6.5v4.25M17.55 6.5v5.75' },
  target: {
    s: [circle(12, 12, 6.75), 'M12 2v5M12 17v5M2 12h5M17 12h5', 'M11.25 12h1.5'],
    f: circle(12, 12, 6.75), n: blade(12), k: ['M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22'],
  },

  // ---- Honours (the rendered medals live elsewhere; these are their glyphs) ---------------------------
  medal: { s: [RIBBON, circle(12, 15.25, 6)], f: circle(12, 15.25, 6), n: blade(12.75, 15.25, 8), k: [RIBBON] },
  seal: { s: [circle(12, 9.25, 6.5), circle(12, 9.25, 2.75), TAILS], f: circle(12, 9.25, 6.5), n: blade(12.75, 9.25, 8), k: [TAILS] },
  trophy: {
    s: [BOWL, 'M7 5.75H3.75v2.5L7 11', 'M17 5.75h3.25v2.5L17 11', 'M12 14v6.5', 'M7.5 20.5h9'],
    f: BOWL, n: blade(12.75, 8.75, 7), k: ['M7 5.75H3.75v2.5L7 11', 'M17 5.75h3.25v2.5L17 11', 'M12 14v6.5', 'M7.5 20.5h9'],
  },
  // A run of days: the tally scratched on the wall.
  streak: { s: ['M5.5 4.5v15', 'M9.83 4.5v15', 'M14.17 4.5v15', 'M18.5 4.5v15', 'M2.75 15.75l18.5-7.5'] },
  flag: { s: ['M5.25 21.25V2.75', FLAG], f: FLAG + 'z', n: blade(10.75, 9, 6), k: ['M5.25 21.25V2.75'] },
  // The cut itself: a frame, and the blade through it.
  cut: { s: [FRAME, blade(12, 12, 10)], f: FRAME, n: blade(12), k: ['M14.13 2L13.59 4.5M10.41 19.5L9.87 22'] },

  // ---- Session kinds and objects ------------------------------------------------------------------
  dumbbell: { s: [rect(3.75, 5.25, 5.25, 13.5), 'M9 12h6', rect(15, 5.25, 5.25, 13.5)], f: rect(3.75, 5.25, 5.25, 13.5) + rect(15, 5.25, 5.25, 13.5), k: ['M9 12h6'] },
  walk: {
    s: [circle(13.5, 4.75, 2), 'M13 8.25l-1.5 6 3.5 3v4', 'M11.5 14.25l-1 3.5-3 3.5', 'M7.75 12.5l2.5-3.25 2.75-1 2.25 3.25 2.75.75'],
    f: circle(13.5, 4.75, 2), k: ['M13 8.25l-1.5 6 3.5 3v4', 'M11.5 14.25l-1 3.5-3 3.5', 'M7.75 12.5l2.5-3.25 2.75-1 2.25 3.25 2.75.75'],
  },
  bike: { s: [circle(6.5, 15.5, 3.75), circle(17.5, 15.5, 3.75), 'M6.5 15.5l3.25-7h5.75l2 7', 'M9.75 8.5l1.75 7 4-7', 'M8 5.75h3.5M9.75 5.75V8.5', 'M15.5 8.5l-.75-3.25h-2'] },
  heat: { s: [THERMO, 'M15.75 5.25H19M15.75 9H19'], f: THERMO, n: blade(10.5, 17.25, 5.5), k: ['M15.75 5.25H19M15.75 9H19'] },
  moon: { s: [MOON], f: MOON, n: blade(8.75, 13.5, 9) },
  bolt: { s: [BOLT], f: BOLT },
  spine: { s: ['M12 2.75v18.5', 'M8 5.25h8M7 9.75h10M7 14.25h10M8 18.75h8'] },
  layers: { s: ['M12 3.5l8 4-8 4-8-4z', 'M4 12l8 4 8-4', 'M4 16.25l8 4 8-4'], f: 'M12 3.5l8 4-8 4-8-4z', k: ['M4 12l8 4 8-4', 'M4 16.25l8 4 8-4'] },
  swipe: { s: [circle(6, 12, 2.75), 'M11 12h9.75', 'M16.5 7.75L20.75 12l-4.25 4.25'], f: circle(6, 12, 2.75), k: ['M11 12h9.75', 'M16.5 7.75L20.75 12l-4.25 4.25'] },
  // The slit pupil only shows when the eye is on.
  eye: { s: [ALMOND, circle(12, 12, 2.75)], f: ALMOND, n: blade(12, 12, 4.5) },
  film: {
    s: [rect(3.75, 4.5, 16.5, 15), 'M7.5 4.5v15M16.5 4.5v15', 'M3.75 9.5H7.5M3.75 14.5H7.5M16.5 9.5h3.75M16.5 14.5h3.75'],
    f: rect(3.75, 4.5, 16.5, 15), o: 'M7.5 3.5v17M16.5 3.5v17', n: blade(12),
  },
  gyro: { s: [circle(12, 12, 7.5), circle(12, 12, 2.25), 'M14.13 2L12.47 9.8M11.53 14.2L9.87 22'], f: circle(12, 12, 7.5), n: blade(12), k: ['M14.13 2L13.75 3.75M10.25 20.25L9.87 22'] },

  // ---- Empty states -------------------------------------------------------------------------------
  'empty-chart': { s: ['M3.75 3.75v16.5h16.5', 'M7.5 12h2.25M12 12h2.25M16.5 12h2.25'] },
  'empty-history': { s: [LEDGER, 'M8.25 3.75v16.5', 'M11.25 12H13M14.75 12h1.75'] },

  // ---- Exercise categories: plates, bones, joints -------------------------------------------------
  // The trunk is one plate; the region is what changes.
  'cat-chest': { s: [TORSO, 'M6.11 9.75h11.78', 'M12 4.5v5.25'], f: PECS, n: blade(15, 7.1, 4), k: [TORSO] },
  'cat-back': { s: [TORSO, 'M12 4.5v15'], f: TORSO, n: blade(12) },
  'cat-core': { s: [TORSO, 'M12 10.5v9', 'M9 13.25h6M9 16.5h6'], f: BELLY, n: blade(12, 15.5, 5), k: [TORSO] },
  // The limbs are bones, joints and the muscle that moves them.
  'cat-shoulders': {
    s: ['M12 4.5v5.25', 'M8.5 9.75h7', circle(6, 9.75, 2.5), circle(18, 9.75, 2.5), 'M6 12.25v8.5M18 12.25v8.5'],
    f: circle(6, 9.75, 2.5) + circle(18, 9.75, 2.5), k: ['M12 4.5v5.25', 'M8.5 9.75h7', 'M6 12.25v8.5M18 12.25v8.5'],
  },
  'cat-arms': {
    s: ['M3 17.25h11', DOME_ARM, circle(16.5, 17.25, 2.5), 'M16.5 14.75V4.5', 'M14 4.5h5'],
    f: DOME_ARM + 'z', n: blade(9.25, 15, 4), k: ['M3 17.25h11', circle(16.5, 17.25, 2.5), 'M16.5 14.75V4.5', 'M14 4.5h5'],
  },
  'cat-legs': {
    s: ['M3 10.5h11.5', DOME_LEG, circle(17, 10.5, 2.5), 'M17 13v7.25h4.25'],
    f: DOME_LEG + 'z', n: blade(9.25, 8.25, 4), k: ['M3 10.5h11.5', circle(17, 10.5, 2.5), 'M17 13v7.25h4.25'],
  },
  'cat-glutes': {
    s: ['M16 2.75v6.5', circle(16, 11.75, 2.5), 'M16 14.25v7', 'M10.25 7a4.75 4.75 0 0 0 0 9.5z'],
    f: 'M10.25 7a4.75 4.75 0 0 0 0 9.5z', n: blade(8, 11.75, 6), k: ['M16 2.75v6.5', circle(16, 11.75, 2.5), 'M16 14.25v7'],
  },
  'cat-cardio': { s: ['M2.75 12.75h4.5l2-6 3.5 12 2.5-8.5 1.25 2.5h4.75'] },
  'cat-recovery': { s: ['M2.75 12.75a4.5 4.5 0 0 1 9 0a3 3 0 0 0 6 0a1.5 1.5 0 0 1 3 0h.5'] },
} satisfies Record<string, Glyph>;

export type GlyphName = keyof typeof G;
export const GLYPHS: Record<GlyphName, Glyph> = G;

/** Older names and second names. Every one resolves to exactly one glyph. */
export const ALIASES = {
  today: 'lamp', body: 'progress',
  chevR: 'chevron-right', chevL: 'chevron-left', chevD: 'chevron-down', chevU: 'chevron-up',
  download: 'import', upload: 'export',
  sound: 'sound-on', mute: 'sound-off', voice: 'narrator', room: 'room-tone', vibrate: 'haptics',
  flame: 'streak',
} as const satisfies Record<string, GlyphName>;

export type IconName = GlyphName | keyof typeof ALIASES;

export const glyphOf = (name: IconName): GlyphName => (name in ALIASES ? ALIASES[name as keyof typeof ALIASES] : (name as GlyphName));

export type IconWeight = 'regular' | 'bold' | 'fill' | 'light' | 'thin' | 'duotone';

export type Resolved = {
  glyph: GlyphName;
  /** Stroke width in grid units. */
  sw: number;
  /** True when the filled, notched form is used. */
  filled: boolean;
  strokes: string[];
  fill?: string;
  knock?: string;
  notch?: string;
  notchW: number;
  solid?: string;
  light: string[];
  centre: [number, number];
};

/** What to draw for a name, weight and pixel size. Shared by the React component and the build scripts. */
export function resolveIcon(name: IconName, weight: IconWeight = 'regular', size = 24): Resolved {
  const glyph = glyphOf(name);
  const g: Glyph = GLYPHS[glyph];
  // Below 16 px the stroke is held at one device pixel instead of thinning out.
  const k = size > 0 && size < 16 ? 16 / size : 1;
  const filled = weight === 'fill' && !!g.f;
  const base = weight === 'bold' || (weight === 'fill' && !g.f) ? 2 : weight === 'light' || weight === 'thin' ? 1.25 : 1.5;
  return {
    glyph, filled, sw: r2(base * k), notchW: r2(1.5 * k),
    strokes: filled ? g.k ?? [] : g.s,
    fill: filled ? g.f : undefined,
    knock: filled ? g.o : undefined,
    notch: filled ? g.n : undefined,
    solid: filled ? g.d : undefined,
    light: filled ? g.l ?? [] : [],
    centre: g.c ?? [12, 12],
  };
}

export const ICON_NAMES = [...Object.keys(GLYPHS), ...Object.keys(ALIASES)] as IconName[];
