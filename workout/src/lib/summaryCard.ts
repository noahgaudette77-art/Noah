// SHARE CARDS and the words a record is written in.
//
//   drawSummaryCard(data)   the session as a bone document, 1080x1350: the wordmark, the session and date, the lead
//                           figure in the report's own words ("3,643 lb lifted"), the report's three totals in a
//                           ruled row, a ledger (records, or the top sets when no record fell), one blood seal when a
//                           record fell, a hairline footer with the day count
//   drawRecordCard(data)    one record as the same document: the wordmark and the blood seal, the medal sitting on
//                           the paper with its figure struck and the lift's name in its rim, then the record
//                           screen's three lines (the sentence, the set, the proof), a hairline footer with the date
//                           and the day count
// The medal is drawn by src/components/Medal.tsx's own drawMedalFace, so it is the one medal everywhere; the seal's
// pressed N/G12 slash is drawn as Medal.tsx's stylesheet draws it.
//   shareOrDownload(blob)   the system share sheet when files can be shared, otherwise a download
//   recordWords(pr, ...)    one record as words: the sentence, its type, the set, the proof. The record moment, the
//                           summary's lead line and ledger and both cards read from it, so a record is said one way
//                           everywhere, and the best it beat is always "Was 35 lb × 10 on Nov 30."
//   setRuns(set)            a set as runs of text, the figures marked: what SetText (src/components/ui.tsx) sets on
//                           screen, figures in the data face and units and the × in label style, the cards draw the
//                           same way (figures in Martian Mono, the rest in Instrument Sans)
//
// Both cards use DESIGN.md section 1 colours and the three families, and wait for the fonts and art before drawing.
// The card's Bodoni is the kerned face the stylesheet serves (tools/kern-bodoni.py), so a launch never fetches a
// second copy of it.
import bodoniUrl from '../styles/fonts/bodoni-moda-latin-opsz-normal-kern.woff2?url';
import { drawMedalFace, medalFonts } from '../components/Medal';
import { EXERCISES } from '../data/program';
import type { SessionLog, SetLog } from '../data/types';
import { fmtShort } from '../logic/dates';
import { type PR, e1rm } from '../logic/motivation';

// ---------------------------------------------------------------- the words

const num = (n: number) => String(+n.toFixed(1));
/** One form for a set everywhere: `35 lb × 10`; a bodyweight set is its reps. */
export const setText = (s: { weight: number; reps: number }) => (s.weight ? `${num(s.weight)} lb × ${s.reps}` : `${s.reps} reps`);

/** A run of text in a line that carries figures: `fig` runs are set in the data face, the rest in label style. */
export interface Run { t: string; fig?: boolean }
/** A set as runs, in the one form (SetText): `35` `lb ×` `10`, or `12` `reps`. */
export const setRuns = (s: { weight: number; reps: number }): Run[] => (s.weight
  ? [{ t: num(s.weight), fig: true }, { t: ' lb × ' }, { t: String(s.reps), fig: true }]
  : [{ t: String(s.reps), fig: true }, { t: ' reps' }]);
/** The text of runs, for what is read rather than seen. */
export const runsText = (runs: Run[]) => runs.map((r) => r.t).join('');

/** Words that keep their capital inside a sentence: the names of people and places some lifts carry. */
const PROPER = new Set(['Arnold', 'Bulgarian', 'Copenhagen', 'Cossack', 'Jefferson', 'Kroc', 'Larsen', 'Meadows', 'Nordic', 'Pallof', 'Pendlay', 'Romanian', 'Russian', 'Scott', 'Spanish', 'Turkish', 'Zercher']);
/** A lift's name inside a sentence: lower case, except acronyms (RDL, DB) and proper names. "Single-Leg RDL" reads
 *  "single-leg RDL". */
export const liftInSentence = (name: string) => name.split(' ').map((word) => word.split('-')
  .map((part) => (PROPER.has(part) || /^[A-Z0-9]{2,}$/.test(part) ? part : part.toLowerCase())).join('-')).join(' ');

export interface RecordWords {
  /** heaviest: more weight than ever. reps: more reps than ever at this weight. strongest: the best estimate yet. */
  type: 'heaviest' | 'reps' | 'strongest';
  /** the material it is struck in: brass for a heaviest lift, iron otherwise */
  medal: 'iron' | 'brass';
  /** stamped in the medal: the weight, or the reps of a bodyweight set */
  figure: string;
  name: string;
  /** "Heaviest incline press yet." */
  sentence: string;
  /** the sentence without its stop, to lead a line: "Heaviest incline press yet" */
  head: string;
  /** the sentence with its figure, for a line of text: "Heaviest incline press yet: 40 lb × 10." */
  line: string;
  /** "Heaviest yet" */
  label: string;
  /** "40 lb × 10" */
  value: string;
  /** "35 lb × 10" */
  previous: string;
  /** the record set, and the best it beat */
  set: { weight: number; reps: number };
  prev: { weight: number; reps: number };
  /** the best it beat, said one way everywhere: "Was 35 lb × 10 on Nov 30." (the day left out when it is not in the
   *  log), as text and as runs */
  was: string;
  wasRuns: Run[];
  /** the day the previous best was set (YYYY-MM-DD), when it is in the log */
  previousDate: string | null;
  /** "Estimated max 47 to 53 lb." (weighted sets only) */
  estimate: string | null;
  /** One line of proof, by type. Heaviest and reps: the set it beat and when ("Was 35 lb × 10 on Dec 7.").
   *  Strongest: the estimate it moved ("Estimated max 47 to 53 lb."). As text and as runs. */
  proof: string;
  proofRuns: Run[];
  /** the line's figure, after the head: the set, or the reps alone for a reps record (its weight is in the head) */
  lineRuns: Run[];
}

/** The day a set was logged: the session that holds that very set, else the first one with the same set. */
function dayOf(set: SetLog, exerciseId: string, sessions: SessionLog[], excludeId?: string): string | null {
  let same: string | null = null;
  for (const s of sessions) {
    if (s.id === excludeId) continue;
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const x of e.sets) {
        if (x === set) return s.date;
        if (!same && x.done && !x.drop && x.weight === set.weight && x.reps === set.reps) same = s.date;
      }
    }
  }
  return same;
}

/** `sessions` is everything logged; `excludeId` leaves out the session the record was set in. */
export function recordWords(pr: PR, sessions: SessionLog[], excludeId?: string): RecordWords {
  const ex = EXERCISES[pr.exerciseId];
  const { set, previous } = pr;
  let heaviestBefore = 0;
  for (const s of sessions) {
    if (s.id === excludeId) continue;
    for (const e of s.exercises) if (e.exerciseId === pr.exerciseId) for (const x of e.sets) if (x.done && x.weight > heaviestBefore) heaviestBefore = x.weight;
  }
  const type: RecordWords['type'] = set.weight > 0 && set.weight > heaviestBefore ? 'heaviest'
    : set.weight === 0 || (set.weight === previous.weight && set.reps > previous.reps) ? 'reps' : 'strongest';
  const lift = liftInSentence(ex.short);
  const at = set.weight ? ` at ${num(set.weight)} lb` : '';
  const said = type === 'heaviest' ? `Heaviest ${lift} yet` : type === 'reps' ? (at ? `Most ${lift} reps${at}` : `Most ${lift} reps yet`) : `Strongest ${lift} set yet`;
  // a reps record already names its weight: its line gives the reps alone
  const line = `${said}: ${type === 'reps' ? set.reps : setText(set)}.`;
  const label = type === 'heaviest' ? 'Heaviest yet' : type === 'reps' ? (at ? `Most reps${at}` : 'Most reps yet') : 'Strongest set yet';
  let estimate: Run[] | null = null;
  if (set.weight) {
    const a = e1rm(previous), b = e1rm(set);
    const whole = Math.round(a) !== Math.round(b);
    estimate = [{ t: 'Estimated max ' }, { t: whole ? String(Math.round(a)) : a.toFixed(1), fig: true }, { t: ' to ' }, { t: whole ? String(Math.round(b)) : b.toFixed(1), fig: true }, { t: ' lb.' }];
  }
  const previousDate = dayOf(previous, pr.exerciseId, sessions, excludeId);
  const wasRuns: Run[] = [{ t: 'Was ' }, ...setRuns(previous), { t: previousDate ? ` on ${fmtShort(previousDate)}.` : '.' }];
  const proofRuns = type === 'strongest' && estimate ? estimate : wasRuns;
  return {
    type, medal: type === 'heaviest' ? 'brass' : 'iron', figure: set.weight ? num(set.weight) : String(set.reps), name: ex.name,
    sentence: `${said}.`, head: said, line, label, value: setText(set), previous: setText(previous), previousDate,
    set: { weight: set.weight, reps: set.reps }, prev: { weight: previous.weight, reps: previous.reps },
    was: runsText(wasRuns), wasRuns, estimate: estimate ? runsText(estimate) : null, proof: runsText(proofRuns), proofRuns,
    lineRuns: type === 'reps' ? [{ t: String(set.reps), fig: true }] : setRuns(set),
  };
}

// ---------------------------------------------------------------- drawing

export interface CardData {
  title: string;
  date: string;
  dayLine: string;
  /** the report's lead figure and its words, under the title: { value: '3,643', unit: 'lb lifted' } */
  lead?: { value: string; unit: string };
  /** the first three are drawn, in one ruled row (none: no row) */
  stats: { label: string; value: string; unit?: string }[];
  /** one line per record (older callers); `records` is the ledger */
  prs: string[];
  streak: number;
  /** records as a ledger: the lift and the record type on the left, the set and the best it beat on the right. A set
   *  given as `runs` is drawn in the one form (figures in Martian Mono); `value` and `change` are its text. */
  records?: { name: string; type: string; value: string; change: string; runs?: Run[]; changeRuns?: Run[] }[];
  /** the work done, shown as the ledger when no record fell */
  lifts?: { name: string; value: string; runs?: Run[] }[];
  /** what that ledger is called: "Top sets" unless said otherwise */
  liftsTitle?: string;
}

export interface RecordCardData {
  medal: 'iron' | 'brass' | 'seal';
  /** stamped in the medal */
  figure: string;
  /** the lift, stamped into the medal's rim */
  name?: string;
  sentence: string;
  set: { weight: number; reps: number };
  /** the proof line, by type (`RecordWords.proof`): "Was 35 lb × 10 on Dec 7." */
  proof: string;
  /** the same as runs (`RecordWords.proofRuns`), so its figures are set in the data face */
  proofRuns?: Run[];
  date: string;
  dayLine: string;
}

const W = 1080, H = 1350, PAD = 96;
// The app sets Bodoni at 'opsz' 28 so its hairlines survive. A canvas cannot ask for a variation, and at card sizes
// it would pick the thinnest cut, so the cards load the same file as a face that is fixed at that optical size.
const SERIF = '"Bodoni Moda Card", "Bodoni Moda Variable", "Bodoni 72", Didot, Georgia, serif';
let cardFace: Promise<unknown> | null = null;
function loadCardFace() {
  if (!cardFace) {
    cardFace = (async () => {
      const face = new FontFace('Bodoni Moda Card', `url(${bodoniUrl}) format('woff2')`, { weight: '400 900', style: 'normal', variationSettings: "'opsz' 28" } as FontFaceDescriptors);
      await face.load();
      document.fonts.add(face);
    })().catch(() => undefined);
  }
  return cardFace;
}
const SANS = '"Instrument Sans Variable", system-ui, sans-serif';
const MONO = '"Martian Mono Variable", ui-monospace, Menlo, monospace';
// DESIGN.md section 1
const BONE = '#EEE9DE', BONE_HI = '#FFFAF0', INK = '#100F0E', INK_FADED = '#575551';
const BLOOD_DARK = '#4A0006', CUT = '#FF2A2F', BLOOD = '#B3121B';
const rgb3 = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rgba = (hex: string, a: number) => `rgba(${rgb3(hex).join(',')},${a})`;
const ASSETS = `${import.meta.env.BASE_URL}assets/`;

type G = CanvasRenderingContext2D;

async function fontsReady() {
  const f = document.fonts;
  if (!f) return;
  await Promise.all([loadCardFace(), medalFonts()]);
  await Promise.all([
    f.load(`560 120px ${SERIF}`), f.load(`500 120px ${SERIF}`), f.load(`600 120px ${SERIF}`),
    f.load(`500 32px ${SANS}`), f.load(`600 32px ${SANS}`), f.load(`450 28px ${MONO}`),
  ]).catch(() => undefined);
  await f.ready.catch(() => undefined);
}
/** An image, decoded. Null if it cannot be had (offline and not cached): the card is drawn without it. */
function art(path: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = ASSETS + path;
  });
}
function canvas(): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.textBaseline = 'alphabetic';
  return [c, g];
}
const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
/** Martian Mono is set at 80% width in the app; canvas takes the nearest keyword where it takes one at all. */
const mono = (g: G, on: boolean) => {
  try {
    const x = g as G & { fontStretch?: string; wordSpacing?: string };
    x.fontStretch = on ? 'condensed' : 'normal';
    x.wordSpacing = on ? '-7px' : '0px';
  } catch { /* older canvas */ }
};

/**
 * A line of runs in the one form for a set (SetText): figures in Martian Mono (the data face, condensed), the rest in
 * Instrument Sans, on one baseline at one size. `fig` and `text` are their colours. Returns its width.
 */
function runs(g: G, line: Run[], x: number, y: number, px: number, align: 'left' | 'center' | 'right', fig: string, text: string, dry = false) {
  const font = (r: Run) => (r.fig ? `450 ${px}px ${MONO}` : `500 ${px}px ${SANS}`);
  g.save();
  g.textAlign = 'left';
  const widths = line.map((r) => { mono(g, !!r.fig); g.font = font(r); return g.measureText(r.t).width; });
  const total = widths.reduce((a, b) => a + b, 0);
  if (!dry) {
    let at = align === 'left' ? x : align === 'right' ? x - total : x - total / 2;
    line.forEach((r, i) => { mono(g, !!r.fig); g.font = font(r); g.fillStyle = r.fig ? fig : text; g.fillText(r.t, at, y); at += widths[i]; });
  }
  mono(g, false);
  g.restore();
  return total;
}
/** The largest size from `size` down to `min` at which the runs fit `max`. */
function fitRuns(g: G, line: Run[], max: number, size: number, min: number) {
  let px = size;
  while (px > min && runs(g, line, 0, 0, px, 'left', '', '', true) > max) px -= 2;
  return px;
}
/** A ledger's figures: the runs where there are runs, else the text in the data face (older callers). */
const asRuns = (text: string, given?: Run[]): Run[] => given ?? [{ t: text, fig: true }];

/** Shrink a line until it fits: from `size` down to `min`. Returns the size used. */
function fit(g: G, t: string, max: number, size: number, min: number, font: (px: number) => string) {
  let s = size;
  g.font = font(s);
  while (g.measureText(t).width > max && s > min) { s -= 2; g.font = font(s); }
  return s;
}
/** Break into at most two lines that fit `max` at the current font. */
function twoLines(g: G, t: string, max: number): string[] {
  if (g.measureText(t).width <= max) return [t];
  const words = t.split(' ');
  let best: string[] = [t], bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const wa = g.measureText(a).width, wb = g.measureText(b).width;
    if (wa <= max && wb <= max && Math.abs(wa - wb) < bestDiff) { best = [a, b]; bestDiff = Math.abs(wa - wb); }
  }
  return best;
}
/** A headline that always fits: one line down to `one` px, else two balanced lines down to `min` px. */
function headline(g: G, t: string, max: number, size: number, one: number, min: number, font: (px: number) => string): { lines: string[]; px: number } {
  let px = fit(g, t, max, size, one, font);
  if (g.measureText(t).width <= max) return { lines: [t], px };
  for (;;) {
    g.font = font(px);
    const lines = twoLines(g, t, max);
    if (lines.length === 2 || px <= min) return { lines: lines.length === 2 ? lines : [clip(g, t, max)], px };
    px -= 2;
  }
}
/** Text that never runs past `max`: it is cut with an ellipsis (names only; figures are fitted instead). */
function clip(g: G, t: string, max: number) {
  if (g.measureText(t).width <= max) return t;
  let s = t;
  while (s.length > 1 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** The wordmark: N, the cut, G12 in the display face, then Iron Room. */
function wordmark(g: G, x: number, y: number, text: string, quiet: string) {
  g.textAlign = 'left';
  g.fillStyle = text; g.font = `600 46px ${SERIF}`;
  g.fillText('N', x, y);
  const nw = g.measureText('N').width;
  g.strokeStyle = CUT; g.lineWidth = 4;
  g.beginPath(); g.moveTo(x + nw + 21, y - 40); g.lineTo(x + nw + 11, y + 8); g.stroke();
  g.fillText('G12', x + nw + 30, y);
  const mw = nw + 30 + g.measureText('G12').width;
  g.fillStyle = quiet; g.font = `500 36px ${SANS}`;
  g.fillText('Iron Room', x + mw + 18, y);
}

/** The N/G12 slash pressed into the wax (Medal.tsx's mark): the wordmark's cut, 12 degrees off vertical on the page
 *  whatever the seal's own `turn` (degrees, taken back), in a seal of `size` px drawn at the origin. Its right wall
 *  turns towards the lamp and catches it. */
function slash(g: G, size: number, turn: number) {
  const h = size * 0.25, w = Math.max(1.5, size * 0.028);
  g.save();
  g.rotate(((12 - turn) * Math.PI) / 180);
  g.fillStyle = rgba(BONE_HI, 0.3); g.fillRect(-w / 2 + Math.max(0.75, size * 0.007), -h / 2, w, h);
  g.fillStyle = rgba(INK, 0.4); g.fillRect(-w / 2 - Math.max(0.5, size * 0.004), -h / 2, w, h);
  g.fillStyle = BLOOD_DARK; g.fillRect(-w / 2, -h / 2, w, h);
  g.restore();
}

/** Bone stock: the paper, a little brighter where the lamp falls on it. Both cards are printed on it. */
function stock(g: G, paper: HTMLImageElement | null) {
  g.fillStyle = BONE; g.fillRect(0, 0, W, H);
  if (paper) for (let y = 0; y < H; y += 540) for (let x = 0; x < W; x += 540) g.drawImage(paper, x, y, 540, 540);
  const key = g.createRadialGradient(W / 2, -200, 0, W / 2, -200, 1100);
  key.addColorStop(0, rgba(BONE_HI, 0.9)); key.addColorStop(1, rgba(BONE_HI, 0));
  g.fillStyle = key; g.fillRect(0, 0, W, H);
}

/** The blood seal, pressed over the head of the page, turned a little: the seal of the record certificate, with the
 *  N/G12 slash pressed into it. */
function pressSeal(g: G, seal: HTMLImageElement) {
  const size = 252, cx = W - PAD - size / 2 + 32, cy = PAD + 64, turn = -9;
  g.save(); g.translate(cx, cy); g.rotate((turn * Math.PI) / 180);
  g.drawImage(seal, -size / 2, -size / 2, size, size);
  slash(g, size, turn);
  g.restore();
}

/** The footer of both cards: a hairline, then one fact on the left and one on the right. */
function footer(g: G, left: string, right: string) {
  const foot = H - PAD - 58;
  g.fillStyle = rgba(INK, 0.16); g.fillRect(PAD, foot, W - PAD * 2, 2);
  g.fillStyle = INK_FADED; g.font = `500 28px ${SANS}`;
  g.textAlign = 'left'; g.fillText(left, PAD, H - PAD + 4);
  if (right) { g.textAlign = 'right'; g.fillText(right, W - PAD, H - PAD + 4); }
  g.textAlign = 'left';
}

export async function drawSummaryCard(d: CardData): Promise<Blob> {
  const records: NonNullable<CardData['records']> = d.records ?? d.prs.map((p) => ({ name: p, type: '', value: '', change: '' }));
  const [, paper, seal] = await Promise.all([fontsReady(), art('iron/paper-bone.webp'), records.length ? art('objects/renders/seal.webp') : null]);
  const [c, g] = canvas();

  stock(g, paper);

  const rule = rgba(INK, 0.16);
  const inner = W - PAD * 2;
  wordmark(g, PAD, PAD + 40, INK, INK_FADED);

  // the session and its date
  g.fillStyle = INK_FADED; g.font = `500 34px ${SANS}`; g.fillText(d.date, PAD, 304);
  const serif = (px: number) => `560 ${px}px ${SERIF}`;
  const head = headline(g, `${d.title}, done.`, inner, 136, 84, 56, serif);
  const two = head.lines.length > 1;
  g.fillStyle = INK; g.font = serif(head.px);
  let y = two ? 304 + 34 + head.px * 0.78 : 436;
  for (const l of head.lines) { g.fillText(l, PAD - 4, y); y += head.px * 1.04; }

  // one blood seal when a record fell, pressed over the head of the page: the certificate's seal
  if (seal && records.length) pressSeal(g, seal);

  // the lead figure, in the report's words: "3,643 lb lifted"
  let at = two ? Math.round(y - head.px * 1.04) : 436;
  if (d.lead) {
    const unit = `500 44px ${SANS}`;
    g.font = unit;
    const uw = g.measureText(d.lead.unit).width;
    const px = fit(g, d.lead.value, inner - uw - 24, 136, 96, (v) => `500 ${v}px ${SERIF}`);
    // a clear band under the title: two display blocks never touch
    at += 84 + Math.round(px * 0.7);
    g.fillStyle = INK; g.fillText(d.lead.value, PAD - 6, at);
    const fw = g.measureText(d.lead.value).width;
    g.fillStyle = INK_FADED; g.font = unit; g.fillText(d.lead.unit, PAD - 6 + fw + 18, at);
  }

  // the report's totals in one ruled row
  const stats = d.stats.slice(0, 3), rowH = 170;
  let top = at + (d.lead ? 56 : 76);
  if (stats.length) {
    const colW = inner / stats.length;
    g.fillStyle = rule; g.fillRect(PAD, top, inner, 2); g.fillRect(PAD, top + rowH, inner, 2);
    stats.forEach((s, i) => {
      const x = PAD + i * colW + (i ? 36 : 0), room = colW - (i ? 36 : 0) - 24;
      if (i) { g.fillStyle = rule; g.fillRect(PAD + i * colW, top + 28, 2, rowH - 54); }
      g.fillStyle = INK_FADED; g.font = `500 28px ${SANS}`; g.fillText(s.label, x, top + 54);
      g.font = `500 30px ${SANS}`;
      const uw = s.unit ? g.measureText(s.unit).width + 12 : 0;
      g.fillStyle = INK;
      fit(g, s.value, room - uw, 88, 44, (px) => `500 ${px}px ${SERIF}`);
      g.fillText(s.value, x - 2, top + 136);
      if (s.unit) { const w = g.measureText(s.value).width; g.fillStyle = INK_FADED; g.font = `500 30px ${SANS}`; g.fillText(s.unit, x + w + 10, top + 134); }
    });
    top += rowH;
  }

  // the ledger: records, or the top sets when no record fell. A set is drawn in the one form: figures in the data
  // face, units and the × in Instrument Sans; the best a record beat is said as the record screen says it.
  const foot = H - PAD - 58;
  const rows = records.length
    ? records.map((r) => ({ a: r.name, b: r.type, c: r.value ? asRuns(r.value, r.runs) : [], d: r.change ? asRuns(r.change, r.changeRuns) : [] }))
    : (d.lifts ?? []).map((l) => ({ a: l.name, b: '', c: asRuns(l.value, l.runs), d: [] as Run[] }));
  y = top + 70;
  if (rows.length) {
    g.fillStyle = records.length ? BLOOD : INK_FADED; g.font = `600 30px ${SANS}`;
    g.fillText(records.length ? (records.length === 1 ? 'Record' : 'Records') : d.liftsTitle ?? 'Top sets', PAD, y);
    y += 26;
    const deep = rows.some((r) => r.b || r.d.length), rh = deep ? 94 : 60;
    // every row when they all fit; otherwise as many as fit above one line that says how many more there are
    const room = foot - 20 - y;
    const shown = rows.length <= Math.floor(room / rh) ? rows : rows.slice(0, Math.max(1, Math.floor((room - 50) / rh)));
    for (const r of shown) {
      g.fillStyle = rule; g.fillRect(PAD, y, inner, 2);
      // the right column: the set on the first line, the best it beat under it, both right-aligned
      const vw = r.c.length ? runs(g, r.c, W - PAD, y + (deep ? 44 : 41), 30, 'right', INK, INK_FADED) : 0;
      const dw = r.d.length ? runs(g, r.d, W - PAD, y + 78, fitRuns(g, r.d, inner * 0.6, 24, 18), 'right', INK_FADED, INK_FADED) : 0;
      g.textAlign = 'left';
      g.fillStyle = INK; g.font = `600 34px ${SANS}`; g.fillText(clip(g, r.a, inner - vw - 40), PAD, y + (deep ? 46 : 42));
      if (r.b) { g.fillStyle = INK_FADED; g.font = `500 26px ${SANS}`; g.fillText(clip(g, r.b, inner - dw - 40), PAD, y + 80); }
      y += rh;
    }
    if (shown.length < rows.length) { g.fillStyle = rule; g.fillRect(PAD, y, inner, 2); }
    if (shown.length < rows.length) { g.fillStyle = INK_FADED; g.font = `500 26px ${SANS}`; g.fillText(`and ${rows.length - shown.length} more`, PAD, y + 42); }
  }

  // the footer: a hairline, the day count, the run
  footer(g, d.dayLine, d.streak > 1 ? `${d.streak} days in a row` : '');
  return toBlob(c);
}

export async function drawRecordCard(d: RecordCardData): Promise<Blob> {
  const file = d.medal === 'seal' ? 'seal' : `medal-${d.medal}`;
  const [, paper, medal, seal] = await Promise.all([fontsReady(), art('iron/paper-bone.webp'), art(`objects/renders/${file}.webp`), art('objects/renders/seal.webp')]);
  const [c, g] = canvas();
  const inner = W - PAD * 2, cx = W / 2;

  // the record screen's three lines, measured first: a long sentence takes two lines and the medal gives it the room
  const serif = (px: number) => `560 ${px}px ${SERIF}`;
  const head = headline(g, d.sentence, inner, 72, 58, 46, serif);
  const two = head.lines.length > 1;
  const box = two ? 560 : 600, cy = two ? 520 : 540;

  stock(g, paper);
  wordmark(g, PAD, PAD + 40, INK, INK_FADED);
  if (seal) pressSeal(g, seal);

  // the medal, the one object, lying on the paper: its own shadow cast down by the lamp above it. The render's
  // halo is for soot, so the object is cut out at its rim and the paper gets a shadow of its own. What is struck
  // into it is drawn as the app draws it (Medal.tsx), at the scale of the record screen's medal.
  if (medal) {
    const r = box * 0.405;
    g.save();
    g.shadowColor = rgba(INK, 0.34); g.shadowBlur = box * 0.07; g.shadowOffsetY = box * 0.03; g.shadowOffsetX = W * 2;
    g.fillStyle = INK; g.beginPath(); g.arc(cx - W * 2, cy, r * 0.985, 0, Math.PI * 2); g.fill();
    g.restore();
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.drawImage(medal, cx - box / 2, cy - box / 2, box, box);
    drawMedalFace(g, { kind: d.medal, figure: d.figure, name: d.name, cx, cy, box, unit: box / 292, still: { img: medal, x: cx - box / 2, y: cy - box / 2, size: box } });
    g.restore();
  }

  // the sentence, in ink: the only display type on the certificate
  g.textAlign = 'center'; g.fillStyle = INK; g.font = serif(head.px);
  let y = cy + box / 2 + (two ? 62 : 84);
  for (const l of head.lines) { g.fillText(l, cx, y); y += Math.round(head.px * 1.1); }

  // the set, in the one form (SetText): figures in the data face, units and the × in label style
  const fy = y - head.px * 1.1 + (two ? 96 : 104);
  runs(g, setRuns(d.set), cx, fy, two ? 52 : 56, 'center', INK, INK_FADED);

  // the proof, by type: the set it beat and when, or the estimate it moved, its figures in the data face
  const proof = d.proofRuns ?? [{ t: d.proof }];
  runs(g, proof, cx, fy + 66, fitRuns(g, proof, inner, 32, 22), 'center', INK_FADED, INK_FADED);

  footer(g, d.date, d.dayLine);
  return toBlob(c);
}

/** Share via the system sheet when files can be shared, otherwise download. */
export async function shareOrDownload(blob: Blob, name: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], name, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare?.({ files: [file] }) && nav.share) {
    try { await nav.share({ files: [file], title: 'N/G12 Iron Room session' }); return 'shared'; } catch { /* cancelled: fall through to download */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  return 'downloaded';
}
