// Draws the session summary as a 1080x1350 PNG (portrait, fits a phone share sheet).
export interface CardData {
  title: string;
  date: string;
  dayLine: string;
  stats: { label: string; value: string; unit?: string }[];
  prs: string[];
  streak: number;
}

const SERIF = '-apple-system, "SF Pro Display", "Inter Variable", system-ui, sans-serif';
const SANS = '-apple-system, "SF Pro Text", "Inter Variable", system-ui, sans-serif';
const BG = '#000000', BONE = '#F5F5F7', BONE2 = '#A1A1A6', BONE3 = '#8A8A91', RED = '#C6F24E', LINE = 'rgba(255,255,255,0.1)';

/** Letter-spaced caps, which canvas does not do on its own everywhere. */
function caps(g: CanvasRenderingContext2D, t: string, x: number, y: number, track: number, align: 'left' | 'right' = 'left') {
  track = 0;
  const chars = [...t];
  const w = chars.reduce((m, ch) => m + g.measureText(ch).width + track, -track);
  let cx = align === 'right' ? x - w : x;
  for (const ch of chars) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + track; }
}

/** Shrink a headline until it fits. */
function fit(g: CanvasRenderingContext2D, t: string, max: number, size: number, weight = 500) {
  let s = size;
  do { g.font = `${weight} ${s}px ${SERIF}`; s -= 4; } while (g.measureText(t).width > max && s > 40);
}

export async function drawSummaryCard(d: CardData): Promise<Blob> {
  await Promise.all([document.fonts.load(`700 120px ${SERIF}`), document.fonts.load(`500 32px ${SANS}`)]).catch(() => undefined);
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // black with a faint top light
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  const key = g.createRadialGradient(W / 2, -200, 0, W / 2, -200, 1100);
  key.addColorStop(0, 'rgba(198,242,78,0.08)'); key.addColorStop(1, 'rgba(198,242,78,0)');
  g.fillStyle = key; g.fillRect(0, 0, W, H);

  const pad = 96;
  g.textBaseline = 'alphabetic';
  // wordmark: N/G12 Iron Room, the date on the right
  g.fillStyle = BONE; g.font = `700 44px ${SERIF}`; g.fillText('N/G12', pad, pad + 40);
  const mw = g.measureText('N/G12').width;
  g.fillStyle = BONE2; g.font = `500 44px ${SANS}`; caps(g, 'Iron Room', pad + mw + 14, pad + 40, 0);
  g.fillStyle = BONE3; g.font = `500 26px ${SANS}`; g.textAlign = 'right'; g.fillText(d.date, W - pad, pad + 36); g.textAlign = 'left';

  // the title block
  g.fillStyle = BONE3; g.font = `600 30px ${SANS}`; caps(g, d.dayLine, pad, 340, 0);
  g.fillStyle = BONE; fit(g, d.title, W - pad * 2, 168, 700); g.fillText(d.title, pad - 4, 500);
  g.fillStyle = RED; g.font = `600 40px ${SANS}`; g.fillText('Workout complete', pad, 600);

  // stats: a 2x2 grid between hairlines
  const top = 712, rowH = 196, colW = (W - pad * 2) / 2;
  g.fillStyle = LINE;
  g.fillRect(pad, top, W - pad * 2, 1); g.fillRect(pad, top + rowH, W - pad * 2, 1); g.fillRect(pad, top + rowH * 2, W - pad * 2, 1);
  g.fillRect(pad + colW, top, 1, rowH * 2);
  d.stats.slice(0, 4).forEach((s, i) => {
    const x = pad + (i % 2) * colW + (i % 2 ? 36 : 0), y = top + Math.floor(i / 2) * rowH;
    g.fillStyle = BONE2; g.font = `600 28px ${SANS}`; caps(g, s.label, x, y + 54, 0);
    g.fillStyle = ['#FF4F6E', '#C6F24E', '#4CC9FF', '#FFB547'][i]; g.font = `700 104px ${SERIF}`; g.fillText(s.value, x - 2, y + 160);
    if (s.unit) {
      const w = g.measureText(s.value).width;
      g.font = `600 30px ${SANS}`; g.fillText(s.unit, x + w + 12, y + 158);
    }
  });

  // new bests, then the streak
  let y = top + rowH * 2 + 84;
  if (d.prs.length) { g.fillStyle = '#FFB547'; g.font = `600 28px ${SANS}`; caps(g, 'New bests', pad, y, 0); y += 50; }
  g.font = `500 30px ${SANS}`;
  for (const p of d.prs.slice(0, 2)) { g.fillStyle = BONE; g.fillText(p, pad, y); y += 44; }
  g.fillStyle = BONE3; g.font = `600 26px ${SANS}`;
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
