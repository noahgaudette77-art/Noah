// Proof that no API credential reaches the client: scans every file of a production build (and docs/, which is
// what GitHub Pages serves) for the values of the build-time credentials and for their variable names.
//   node qa/no-keys.mjs [folder ...]        default: dist and ../docs
// It prints names and counts only, never a value. Exit code 1 if anything is found.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const NAMES = ['FAL_KEY', 'TRIPO_API_KEY', 'BLOCKADE_API_KEY', 'ELEVENLABS_API_KEY', 'MUSCLEWIKI_API_KEY', 'CLOUDFLARE_API_TOKEN'];
const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['dist', '../docs'];
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
// generic shapes of secrets, in case a key came from somewhere other than these variables
const SHAPES = [/sk-[A-Za-z0-9_-]{24,}/, /\bsk_[a-f0-9]{32,}\b/, /\b(?:api[_-]?key|authorization|x-api-key)["'\s:=]{1,4}["'][A-Za-z0-9_\-.]{20,}["']/i, /Bearer\s+[A-Za-z0-9_\-.]{24,}/];
let bad = 0, files = 0;
for (const root of roots) {
  let list = [];
  try { list = walk(root); } catch { console.log(`${root}: not there, skipped`); continue; }
  const hits = {};
  for (const f of list) {
    if (/\.(png|jpe?g|webp|avif|mp3|mp4|webm|woff2?|glb|ico)$/i.test(f)) continue;
    files++;
    const text = readFileSync(f, 'latin1');
    for (const n of NAMES) {
      const v = process.env[n];
      if (v && v.length >= 8 && text.includes(v)) { hits[`value of ${n}`] = (hits[`value of ${n}`] ?? 0) + 1; bad++; }
      if (text.includes(n)) { hits[`name ${n}`] = (hits[`name ${n}`] ?? 0) + 1; bad++; }
    }
    for (const re of SHAPES) if (re.test(text)) { hits[`secret-shaped text (${re.source.slice(0, 18)}…) in ${f}`] = 1; bad++; }
  }
  console.log(`${root}: ${list.length} files; ${Object.keys(hits).length ? Object.entries(hits).map(([k, c]) => `${k}: ${c}`).join('; ') : 'no credential names, values or secret-shaped strings'}`);
}
console.log(`${NAMES.filter((n) => process.env[n]).length} of ${NAMES.length} credentials are set in this environment and were searched for by value. ${bad ? 'FOUND: see above.' : 'Clean.'} (${files} text files read)`);
process.exit(bad ? 1 : 0);
