// Draws the session summary as a 1080x1350 PNG (portrait, fits a phone share sheet).
export interface CardData {
  title: string;
  date: string;
  dayLine: string;
  stats: { label: string; value: string; unit?: string }[];
  prs: string[];
  streak: number;
}

// The share card is a document (DESIGN.md section 3): bone stock, ink type, blood where a record fell.
const SERIF = '"Bodoni Moda Variable", "Bodoni 72", Didot, Georgia, serif';
const SANS = '"Instrument Sans Variable", system-ui, sans-serif';
// (the constant names are the dark theme's: BONE is the primary type colour, here ink; BONE2 and BONE3 are ink, faded)
const BG = '#EEE9DE', BONE = '#100F0E', BONE2 = '#575551', BONE3 = '#575551', CORE = '#575551', CUT = '#B3121B', LINE = 'rgba(16,15,14,0.16)';

/** Letter-spaced caps, which canvas does not do on its own everywhere. */
function caps(g: CanvasRenderingContext2D, t: string, x: number, y: number, track: number, align: 'left' | 'right' = 'left') {
  track = 0;
  const chars = [...t];
  const w = chars.reduce((m, ch) => m + g.measureText(ch).width + track, -track);
  let cx = align === 'right' ? x - w : x;
  for (const ch of chars) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + track; }
}

/** Shrink a headline until it fits. */
function fit(g: CanvasRenderingContext2D, t: string, max: number, size: number, weight = 560) {
  let s = size;
  do { g.font = `${weight} ${s}px ${SERIF}`; s -= 4; } while (g.measureText(t).width > max && s > 40);
}

export async function drawSummaryCard(d: CardData): Promise<Blob> {
  await Promise.all([document.fonts.load(`560 120px ${SERIF}`), document.fonts.load(`500 120px ${SERIF}`), document.fonts.load(`500 32px ${SANS}`), document.fonts.load(`600 32px ${SANS}`)]).catch(() => undefined);
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // bone stock, a little brighter where the lamp falls on it
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  const key = g.createRadialGradient(W / 2, -200, 0, W / 2, -200, 1100);
  key.addColorStop(0, 'rgba(255,250,240,0.9)'); key.addColorStop(1, 'rgba(255,250,240,0)');
  g.fillStyle = key; g.fillRect(0, 0, W, H);

  const pad = 96;
  g.textBaseline = 'alphabetic';
  // wordmark: N/G12 Iron Room, the date on the right
  // the wordmark: N, the cut, G12, then Iron Room
  g.fillStyle = BONE; g.font = `600 46px ${SERIF}`; g.fillText('N', pad, pad + 40);
  const nw = g.measureText('N').width;
  g.strokeStyle = CUT; g.lineWidth = 4; g.beginPath(); g.moveTo(pad + nw + 21, pad + 2); g.lineTo(pad + nw + 11, pad + 48); g.stroke();
  g.fillText('G12', pad + nw + 30, pad + 40);
  const mw = nw + 30 + g.measureText('G12').width;
  g.fillStyle = BONE2; g.font = `500 36px ${SANS}`; caps(g, 'Iron Room', pad + mw + 18, pad + 40, 0);
  g.fillStyle = BONE3; g.font = `500 26px ${SANS}`; g.textAlign = 'right'; g.fillText(d.date, W - pad, pad + 36); g.textAlign = 'left';

  // the title block
  g.fillStyle = BONE2; g.font = `500 30px ${SANS}`; caps(g, d.dayLine, pad, 340, 0);
  g.fillStyle = BONE; fit(g, d.title, W - pad * 2, 168, 560); g.fillText(d.title, pad - 4, 500);
  g.fillStyle = CORE; g.font = `500 38px ${SANS}`; g.fillText('Workout complete', pad, 600);

  // stats: a 2x2 grid between hairlines
  const top = 712, rowH = 196, colW = (W - pad * 2) / 2;
  g.fillStyle = LINE;
  g.fillRect(pad, top, W - pad * 2, 1); g.fillRect(pad, top + rowH, W - pad * 2, 1); g.fillRect(pad, top + rowH * 2, W - pad * 2, 1);
  g.fillRect(pad + colW, top, 1, rowH * 2);
  d.stats.slice(0, 4).forEach((s, i) => {
    const x = pad + (i % 2) * colW + (i % 2 ? 36 : 0), y = top + Math.floor(i / 2) * rowH;
    g.fillStyle = BONE2; g.font = `500 28px ${SANS}`; caps(g, s.label, x, y + 54, 0);
    g.fillStyle = BONE; g.font = `500 108px ${SERIF}`; g.fillText(s.value, x - 2, y + 160);
    if (s.unit) {
      const w = g.measureText(s.value).width;
      g.fillStyle = BONE2; g.font = `500 30px ${SANS}`; g.fillText(s.unit, x + w + 14, y + 158);
    }
  });

  // new bests, then the streak
  let y = top + rowH * 2 + 84;
  if (d.prs.length) { g.fillStyle = CUT; g.font = `600 28px ${SANS}`; caps(g, 'New bests', pad, y, 0); y += 50; }
  g.font = `500 30px ${SANS}`;
  for (const p of d.prs.slice(0, 2)) { g.fillStyle = BONE; g.fillText(p, pad, y); y += 44; }
  g.fillStyle = BONE3; g.font = `500 26px ${SANS}`;
  caps(g, d.streak > 0 ? `${d.streak}-day streak` : '12-month program', pad, H - pad + 6, 4);
  g.fillStyle = BONE3; caps(g, 'N/G12', W - pad, H - pad + 6, 4, 'right');
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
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
