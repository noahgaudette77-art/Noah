// Renders the PWA / home-screen icons from the logo artwork (tools/assets/logo-d.webp): node scripts/icons.mjs
// Square, full-bleed versions for Apple and maskable icons (the OS rounds the corners itself);
// rounded-corner versions with transparency for the standard manifest icons and the favicon.
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';
// brightened so the icon pops on the home screen next to other apps (warmer, more saturated, lighter)
const SRC = await sharp('tools/assets/logo-d.webp').modulate({ brightness: 1.35, saturation: 1.6 }).linear(1.12, -8).png().toBuffer();
const rounded = async (size) => {
  const r = Math.round(size * 0.22);
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}"/></svg>`);
  return sharp(SRC).resize(size, size).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
};
writeFileSync('public/icons/icon-512.png', await rounded(512));
writeFileSync('public/icons/icon-192.png', await rounded(192));
await sharp(SRC).resize(180, 180).png().toFile('public/icons/apple-touch-icon.png');
// maskable: full-bleed so the palm runs off the edge cleanly (Android crops to its own shape)
await sharp(SRC).resize(512, 512).png().toFile('public/icons/icon-maskable-512.png');
const fav = (await rounded(96)).toString('base64');
writeFileSync('public/icons/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><image width="96" height="96" href="data:image/png;base64,${fav}"/></svg>`);
console.log('icons written');

// iOS launch screens: the bright icon centred on the app background, with a warm sunset glow behind it
const SPLASH = [[1320, 2868], [1206, 2622], [1290, 2796], [1179, 2556], [1284, 2778], [1170, 2532], [1125, 2436], [1242, 2688], [828, 1792], [750, 1334]];
for (const [w, h] of SPLASH) {
  const size = Math.round(w * 0.3);
  const glow = Buffer.from(`<svg width="${w}" height="${h}"><defs><radialGradient id="g" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#FF9A2E" stop-opacity="0.55"/><stop offset="0.45" stop-color="#FF4D94" stop-opacity="0.22"/><stop offset="1" stop-color="#0D0B09" stop-opacity="0"/></radialGradient></defs>
    <rect width="${w}" height="${h}" fill="#0D0B09"/><circle cx="${w / 2}" cy="${h / 2}" r="${size * 1.35}" fill="url(#g)"/></svg>`);
  await sharp(glow).composite([{ input: await rounded(size), left: Math.round((w - size) / 2), top: Math.round((h - size) / 2) }])
    .png({ compressionLevel: 9 }).toFile(`public/splash/splash-${w}x${h}.png`);
}
console.log('splash written');
