// THE FIRST DRAW OF A FOCUS SCREEN. A line of type in a face, weight, width and size the page has not drawn yet costs
// its first layout a font strike, and on a desktop Linux browser each strike is a blocking call to the browser process
// (its render style), with a lookup of every family in the stack for a character the face does not carry. The tabs are
// all drawn while the app is idle after launch; the session, its rest and the summary are not (their state is made in
// the cut that opens them), so their first layout paid for those calls inside the cut: about half of the longest task
// of starting a session, on a slowed CPU.
//
// So, once the app is idle, the strikes those screens draw in and no tab does are laid out once, unseen (a hidden box
// fixed at the corner, out of the flow and out of paint), and taken away again in the next task. The browser keeps the
// strikes; nothing on screen changes. The list was read off the screens themselves (every text's computed font, minus
// those a tab already draws: family, weight, width, size, variations, figures and rendering, all of which name a
// strike); a strike missing from it only costs what it always did.
const STRIKES: { css: string; text: string; numeral?: boolean }[] = [
  // the session's and the rest's numerals, the summary's hero figure (index.css, .t-numeral-1: its size follows the
  // screen's width), set as a button sets them and as the page does
  { numeral: true, css: 'text-rendering: auto', text: '0123456789' },
  { numeral: true, css: '', text: '0123456789:,.' },
  { css: 'font: 500 15px var(--sans); text-rendering: auto', text: 'Rest Log set' },
  { css: 'font: 500 14px var(--sans); text-rendering: auto', text: 'Set 1 of 3, push' },
  // the demo's keys: a pause glyph no face of the app carries sends the browser through the whole stack to the system's
  { css: 'font: 700 12px var(--sans); text-rendering: auto', text: 'Speed ½× \u275a\u275a' },
  { css: 'font: 400 12px var(--sans)', text: 'Next: cable, 1.5 min' },
  { css: 'font: 500 11px var(--sans)', text: 'Next up' },
  { css: 'font: 400 17px var(--sans)', text: 'Rest 1/2' },
  { css: 'font: 400 18px var(--sans)', text: 'Last week' },
  { css: 'font: 500 13px var(--sans); font-stretch: 80%; font-variant-numeric: tabular-nums', text: 'Barbell 35 × 10' },
  { css: 'font: 500 11.5px var(--mono); font-stretch: 100%', text: 'Dumbbell · Barbell' },
  { css: 'font: 450 15px var(--mono); font-stretch: 80%; font-variant-numeric: tabular-nums', text: '012345' },
];

let primed = false;
/** Lay out, once, the font strikes the focus screens need that the tabs do not draw. Call while the app is idle. */
export function primeFonts() {
  if (primed || typeof document === 'undefined' || !document.body) return;
  primed = true;
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  // no size of its own (so nothing takes it for a layer on screen), and its lines laid out all the same
  box.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict;z-index:-1';
  for (const s of STRIKES) {
    const line = document.createElement('span');
    if (s.numeral) line.className = 't-numeral-1';
    line.style.cssText = `display:block;white-space:nowrap;${s.css}`;
    line.textContent = s.text;
    box.appendChild(line);
  }
  document.body.appendChild(box);
  // laid out, so shaped, so every strike is made now
  void box.offsetWidth;
  const ch = typeof MessageChannel === 'undefined' ? null : new MessageChannel();
  if (!ch) { window.setTimeout(() => box.remove(), 0); return; }
  ch.port1.onmessage = () => { ch.port1.close(); box.remove(); };
  ch.port2.postMessage(null);
}
