// Mobile Lighthouse (performance) against the production build, median of N runs.
//   node qa/lighthouse.mjs <outDir> [runs=3]
// Uses Lighthouse's default mobile emulation: 4x CPU slowdown and a slow-4G network. Needs `npm run build` first.
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { preview } from '../scripts/lib/serve.mjs';

const run = promisify(execFile);
const OUT = process.argv[2] ?? 'qa/out/lighthouse';
const RUNS = Number(process.argv[3] ?? 3);
mkdirSync(OUT, { recursive: true });
const srv = await preview(Number(process.env.PORT ?? 4641), process.env.DIST);
const rows = [];
try {
  for (let i = 0; i < RUNS; i++) {
    const path = `${OUT}/run-${i + 1}.json`;
    await run('npx', ['-y', 'lighthouse@12', srv.url, '--only-categories=performance', '--output=json', `--output-path=${path}`, '--quiet',
      '--chrome-flags=--headless=new --no-sandbox --disable-gpu'], { env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium' }, maxBuffer: 64 * 1024 * 1024 });
    const r = JSON.parse(readFileSync(path, 'utf8'));
    const a = r.audits;
    rows.push({
      score: Math.round(r.categories.performance.score * 100),
      fcp: a['first-contentful-paint'].numericValue, lcp: a['largest-contentful-paint'].numericValue,
      tbt: a['total-blocking-time'].numericValue, cls: a['cumulative-layout-shift'].numericValue, si: a['speed-index'].numericValue,
      bytes: a['total-byte-weight'].numericValue,
      top: Object.values(a).filter((x) => x.details?.type === 'opportunity' && (x.details.overallSavingsMs ?? 0) > 100).sort((x, y) => y.details.overallSavingsMs - x.details.overallSavingsMs).slice(0, 4).map((x) => `${x.title} (${Math.round(x.details.overallSavingsMs)} ms)`),
    });
  }
} finally { srv.stop(); }
const med = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
const summary = { runs: rows.length, score: med('score'), fcp_ms: Math.round(med('fcp')), lcp_ms: Math.round(med('lcp')), tbt_ms: Math.round(med('tbt')), cls: +med('cls').toFixed(3), speed_index_ms: Math.round(med('si')), transfer_kb: Math.round(med('bytes') / 1024), scores: rows.map((r) => r.score), opportunities: rows[0]?.top ?? [] };
writeFileSync(`${OUT}/summary.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
process.exit(0);
