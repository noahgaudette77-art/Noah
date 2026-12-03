// Draws the session summary as a 1080x1350 PNG (portrait, fits a phone share sheet).
export interface CardData {
  title: string;
  date: string;
  dayLine: string;
  stats: { label: string; value: string; unit?: string }[];
  prs: string[];
  streak: number;
}

const SERIF = '"Bodoni Moda Variable", "Bodoni 72", Didot, Georgia, serif';
const SANS = '"Instrument Sans Variable", system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const BG = '#0B0A09', BONE = '#ECE6DB', BONE2 = '#BDB6AA', BONE3 = '#8E877C', RED = '#E2383F', LINE = 'rgba(236,230,219,0.13)';

/** Letter-spaced caps, which canvas does not do on its own everywhere. */
function caps(g: CanvasRenderingContext2D, t: string, x: number, y: number, track: number, align: 'left' | 'right' = 'left') {
  const chars = [...t.toUpperCase()];
  const w = chars.reduce((m, ch) => m + g.measureText(ch).width + track, -track);
  let cx = align === 'right' ? x - w : x;
  for (const ch of chars) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + track; }
}

/** Shrink a serif line until it fits. */
function fit(g: CanvasRenderingContext2D, t: string, max: number, size: number, weight = 500) {
  let s = size;
  do { g.font = `${weight} ${s}px ${SERIF}`; s -= 4; } while (g.measureText(t).width > max && s > 40);
}

export async function drawSummaryCard(d: CardData): Promise<Blob> {
  await Promise.all([document.fonts.load(`500 120px ${SERIF}`), document.fonts.load(`italic 500 40px ${SERIF}`), document.fonts.load(`500 32px ${SANS}`), document.fonts.load(`400 24px ${MONO}`)]).catch(() => undefined);
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // black, a faint top light, fine grain
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  const key = g.createRadialGradient(W / 2, -200, 0, W / 2, -200, 1100);
  key.addColorStop(0, 'rgba(236,230,219,0.07)'); key.addColorStop(1, 'rgba(236,230,219,0)');
  g.fillStyle = key; g.fillRect(0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 8; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  g.putImageData(img, 0, 0);

  const pad = 96;
  g.textBaseline = 'alphabetic';
  // wordmark: N/G12, a red stroke, IRON ROOM; the date on the right in mono
  g.fillStyle = BONE; g.font = `500 44px ${SERIF}`; g.fillText('N/G12', pad, pad + 40);
  const mw = g.measureText('N/G12').width;
  g.strokeStyle = RED; g.lineWidth = 2; g.beginPath(); g.moveTo(pad + mw + 22, pad + 44); g.lineTo(pad + mw + 34, pad + 6); g.stroke();
  g.fillStyle = BONE2; g.font = `500 17px ${SANS}`; caps(g, 'Iron Room', pad + mw + 50, pad + 32, 6);
  g.fillStyle = BONE3; g.font = `400 22px ${MONO}`; g.textAlign = 'right'; g.fillText(d.date.toUpperCase(), W - pad, pad + 32); g.textAlign = 'left';

  // the title block
  g.fillStyle = BONE3; g.font = `500 22px ${SANS}`; caps(g, d.dayLine, pad, 340, 5);
  g.fillStyle = BONE; fit(g, d.title, W - pad * 2, 168); g.fillText(d.title, pad - 4, 500);
  g.fillStyle = RED; g.fillRect(pad, 552, 64, 2);
  g.fillStyle = BONE2; g.font = `italic 500 40px ${SERIF}`; g.fillText('Standards met.', pad, 628);

  // stats: a 2x2 grid between hairlines
  const top = 712, rowH = 196, colW = (W - pad * 2) / 2;
  g.fillStyle = LINE;
  g.fillRect(pad, top, W - pad * 2, 1); g.fillRect(pad, top + rowH, W - pad * 2, 1); g.fillRect(pad, top + rowH * 2, W - pad * 2, 1);
  g.fillRect(pad + colW, top, 1, rowH * 2);
  d.stats.slice(0, 4).forEach((s, i) => {
    const x = pad + (i % 2) * colW + (i % 2 ? 36 : 0), y = top + Math.floor(i / 2) * rowH;
    g.fillStyle = BONE3; g.font = `500 19px ${SANS}`; caps(g, s.label, x, y + 50, 4);
    g.fillStyle = BONE; g.font = `500 104px ${SERIF}`; g.fillText(s.value, x - 2, y + 160);
    if (s.unit) {
      const w = g.measureText(s.value).width;
      g.fillStyle = BONE2; g.font = `400 24px ${MONO}`; g.fillText(s.unit, x + w + 12, y + 158);
    }
  });

  // new bests, then the streak
  let y = top + rowH * 2 + 84;
  if (d.prs.length) { g.fillStyle = RED; g.font = `500 19px ${SANS}`; caps(g, 'New bests', pad, y, 4); y += 50; }
  g.font = `400 26px ${MONO}`;
  for (const p of d.prs.slice(0, 2)) { g.fillStyle = BONE; g.fillText(p, pad, y); y += 44; }
  g.fillStyle = BONE3; g.font = `500 19px ${SANS}`;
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
