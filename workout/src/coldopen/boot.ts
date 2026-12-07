// The launch picture: what index.html paints before any script has run (tools/gen-boot.mjs writes it between the
// boot markers, inside #root). Soot, the dark wall, the pendant hanging dark and the name on the 40% line: the Cold
// Open's first frame, the gate's and the short open's alike, drawn without a font or a script.
//
// React clears #root the moment it first renders. The Cold Open takes the picture over for those few frames, so that
// nothing but the same picture is ever on screen: it is set back into the document over the overlay as React removes
// it, and taken away once the overlay has painted its first frame with its fonts. The gate's dark wall wears the very
// same picture as the launch picture's (bootWall), so the two are one image.

/** The launch picture, if index.html's copy is still in the document (only the app's first render finds it). */
export function findBoot(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('#root > .boot');
}

/** The dark wall of the launch picture (a data: URL), so the gate's wall is the same image, ready from its first frame. */
export function bootWall(boot: HTMLElement): string | null {
  const wall = boot.querySelector<HTMLElement>('.boot-wall');
  if (!wall) return null;
  const m = /url\(["']?(data:[^"')]+)["']?\)/.exec(getComputedStyle(wall).backgroundImage);
  return m ? m[1] : null;
}

/** The faces the first frame is set in: the overlay is not taken to have painted until they have loaded. */
const FACES = ['600 34px "Bodoni Moda Variable"', '500 17px "Instrument Sans Variable"'];

/**
 * Keep the launch picture up, over the overlay, until the overlay has painted a frame with its fonts (and for `max`
 * ms at most), then take it away. Taps go through it. Returns a function that takes it away at once.
 */
export function holdBoot(boot: HTMLElement, max = 1500): () => void {
  let gone = false;
  let t = 0;
  const drop = () => {
    if (gone) return;
    gone = true;
    clearTimeout(t);
    boot.remove();
  };
  if (!boot.isConnected) {
    boot.setAttribute('aria-hidden', 'true');
    boot.style.zIndex = '95';
    boot.style.pointerEvents = 'none';
    document.body.appendChild(boot);
  }
  // two frames after the fonts are in: the first draws the overlay with them, the second shows it has been drawn
  const painted = () => { if (!gone) requestAnimationFrame(() => requestAnimationFrame(drop)); };
  const fonts = typeof document !== 'undefined' && document.fonts ? Promise.all(FACES.map((f) => document.fonts.load(f))) : Promise.resolve();
  fonts.then(painted, painted);
  t = window.setTimeout(drop, max);
  return drop;
}

/** ms since the first painted frame (the launch picture), or 0 when nothing says (a replay, a browser that does not tell). */
export function sinceFirstPaint(): number {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByName !== 'function') return 0;
  const p = performance.getEntriesByName('first-contentful-paint')[0] ?? performance.getEntriesByName('first-paint')[0];
  return p ? Math.max(0, performance.now() - p.startTime) : 0;
}
