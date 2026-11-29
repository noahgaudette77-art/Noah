// fal.ai: 2x upscale of the five room backgrounds (Real-ESRGAN, faithful: no new content), from the Adobe-toned
// originals in tools/.raw (sun-<zone>-adobe.png). Writes tools/.raw/sun-<zone>-2x.png only;
// `node tools/upscale-room.mjs encode` then writes the app's webp/avif from them.
// Cost is measured from the fal balance before/after each call and logged to COSTS.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ASSETS, RAW, falBudget, key, logCost } from './lib.mjs';

const ZONES = ['entrance', 'bench', 'wall', 'floor', 'ceiling'];

if (process.argv[2] === 'encode') {
  for (const z of ZONES) {
    const src = join(RAW, `sun-${z}-2x.png`);
    const w = await sharp(src).webp({ quality: 80 }).toFile(join(ASSETS, 'art', `sun-${z}.webp`));
    const a = await sharp(src).avif({ quality: 48 }).toFile(join(ASSETS, 'art', `sun-${z}.avif`));
    console.log(`encoded ${z} ${w.width}x${w.height} webp ${(w.size / 1024).toFixed(0)} KB, avif ${(a.size / 1024).toFixed(0)} KB`);
  }
  process.exit(0);
}

const H = { Authorization: `Key ${key('FAL_KEY')}`, 'content-type': 'application/json' };
const balance = async () => Number(await (await fetch('https://rest.alpha.fal.ai/billing/user_balance', { headers: H })).text());
falBudget(0.25);
for (const z of ZONES) {
  const dst = join(RAW, `sun-${z}-2x.png`);
  if (existsSync(dst)) { console.log(`skip ${z}`); continue; }
  const jpg = await sharp(readFileSync(join(RAW, `sun-${z}-adobe.png`))).jpeg({ quality: 96 }).toBuffer();
  const before = await balance();
  const r = await fetch('https://fal.run/fal-ai/esrgan', {
    method: 'POST', headers: H,
    body: JSON.stringify({ image_url: `data:image/jpeg;base64,${jpg.toString('base64')}`, scale: 2, model: 'RealESRGAN_x4plus', output_format: 'png' }),
  });
  const j = await r.json();
  if (!r.ok || !j.image?.url) throw new Error(`fal ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  writeFileSync(dst, Buffer.from(await (await fetch(j.image.url)).arrayBuffer()));
  const cost = Math.max(0, +(before - (await balance())).toFixed(4));
  logCost({ service: 'fal.ai', asset: `upscale/sun-${z}`, model: 'fal-ai/esrgan (RealESRGAN_x4plus, 2x)', take: 1, cost });
  const m = await sharp(dst).metadata();
  console.log(`done ${z} ${m.width}x${m.height} $${cost}`);
}
