// Renders PWA icons from the SVG mark: node scripts/icons.mjs
import { readFileSync } from 'node:fs';
import { chromium } from './lib/serve.mjs';
const svg = readFileSync('public/icons/icon.svg', 'utf8');
const b = await chromium.launch();
const p = await b.newPage();
// full-bleed (square) for maskable and Apple touch icons: the OS rounds the corners itself
for (const [name, size, square] of [['icon-192', 192, false], ['icon-512', 512, false], ['icon-maskable-512', 512, true], ['apple-touch-icon', 180, true]]) {
  await p.setViewportSize({ width: size, height: size });
  const inner = square ? svg.replace('rx="9"', 'rx="0"') : svg;
  await p.setContent(`<html><body style="margin:0;background:${square ? '#241030' : 'transparent'}">${inner.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await p.screenshot({ path: `public/icons/${name}.png`, omitBackground: !square });
}
await b.close();
console.log('icons written');
