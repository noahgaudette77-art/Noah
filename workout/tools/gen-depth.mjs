// Depth maps for the room photos (2.5D parallax). New derived files only: public/assets/art/depth/<id>.webp.
// The source photos are never modified. Cost is measured from the fal balance and logged to COSTS.md (cap $3).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ASSETS, ensureDir, key, logCost, sleep } from './lib.mjs';

const H = { Authorization: `Key ${key('FAL_KEY')}`, 'Content-Type': 'application/json' };
const balance = async () => Number(await (await fetch('https://rest.alpha.fal.ai/billing/user_balance', { headers: H })).text());
const MODEL = 'fal-ai/image-preprocessors/depth-anything/v2';
const args = process.argv.slice(2);
const IDS = args.length ? args : ['sun-entrance', 'sun-bench', 'sun-wall', 'sun-floor', 'sun-ceiling'];
const out = ensureDir(join(ASSETS, 'art', 'depth'));

for (const id of IDS) {
  const dst = join(out, `${id}.webp`);
  if (existsSync(dst)) { console.log(`skip ${id}`); continue; }
  const src = await sharp(join(ASSETS, 'art', `${id}.webp`)).png().toBuffer();
  const b0 = await balance();
  const q = await (await fetch(`https://queue.fal.run/${MODEL}`, { method: 'POST', headers: H, body: JSON.stringify({ image_url: `data:image/png;base64,${src.toString('base64')}` }) })).json();
  if (!q.status_url) throw new Error(`queue failed: ${JSON.stringify(q).slice(0, 200)}`);
  for (let i = 0; i < 120; i++) {
    const s = await (await fetch(q.status_url, { headers: H })).json();
    if (s.status === 'COMPLETED') break;
    if (s.status === 'FAILED') throw new Error('failed');
    await sleep(1500);
  }
  const r = await (await fetch(q.response_url, { headers: H })).json();
  const url = r.image?.url ?? r.images?.[0]?.url;
  const img = Buffer.from(await (await fetch(url)).arrayBuffer());
  await sharp(img).greyscale().resize(450, 800, { fit: 'fill' }).blur(1.2).webp({ quality: 82 }).toFile(dst);
  await sleep(4000);
  const cost = +Math.max(0, b0 - (await balance())).toFixed(3);
  logCost({ service: 'fal.ai', asset: `depth/${id}`, model: MODEL, take: 1, cost });
  console.log(`done ${id} $${cost}`);
}
