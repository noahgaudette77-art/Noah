// The same icons as plain SVG markup, for places React does not reach: canvas share cards, build
// scripts, the contact sheet. It draws exactly what <Icon> draws (both read resolveIcon).
import { resolveIcon, type IconName, type IconWeight } from './glyphs';

let seq = 0;

export function iconSvg(name: IconName, opts: { size?: number; weight?: IconWeight; color?: string } = {}): string {
  const { size = 24, weight = 'regular', color = 'currentColor' } = opts;
  const r = resolveIcon(name, weight, size);
  const paths = (ds: string[]) => ds.map((d) => `<path d="${d}"/>`).join('');
  let body = '';
  if (r.fill) {
    const cut = r.notch || r.knock;
    const id = `ir-m${++seq}`;
    if (cut) {
      body += `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff" stroke="none"/>`
        + (r.notch ? `<path d="${r.notch}" stroke="#000" stroke-width="${r.notchW}" fill="none"/>` : '')
        + (r.knock ? `<path d="${r.knock}" stroke="#000" stroke-width="${r.sw}" fill="none"/>` : '')
        + '</mask>';
    }
    body += `<g${cut ? ` mask="url(#${id})"` : ''}><path d="${r.fill}" fill="${color}"/></g>`;
    if (r.solid) body += `<path d="${r.solid}" fill="${color}"/>`;
  }
  body += paths(r.strokes) + paths(r.light);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" `
    + `stroke-width="${r.sw}" stroke-linecap="butt" stroke-linejoin="miter" stroke-miterlimit="4">${body}</svg>`;
}
