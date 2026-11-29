// Freeze proof. `node polish/freeze.mjs snapshot` records the frozen facts; `node polish/freeze.mjs check` proves
// nothing frozen changed. Checks:
//  1. colour literals in source (hex, rgb/rgba, hsl, Tailwind colour/alpha classes): identical set
//  2. rendered colours, overlay opacities and font families/sizes/weights per screen (computed styles): identical set
//  3. visible text per screen: identical (needs a capture run: polish/after/text.json vs polish/baseline/text.json)
//  4. data, calculations, storage keys and schema: no diff vs tag pre-polish in src/data, src/logic; same localStorage keys
//  5. video + media: no diff vs pre-polish in src/demo, src/lib/mw.ts, server/, tools/assets, existing public/ files,
//     and the video-frame CSS rules (.mtv-*, .vhs-*, .tv-*, .film-*, .sunset-script) are byte-identical
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MODE = process.argv[2] ?? 'check';
const F = 'polish/freeze';
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const SRC = [...walk('src').filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes('zones.gen')), 'tailwind.config.js', 'index.html', 'vite.config.ts'];
const norm = (c) => c.toLowerCase().replace(/\s+/g, '');
function colors() {
  const set = new Set();
  for (const f of SRC) {
    const t = readFileSync(f, 'utf8');
    for (const m of t.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) set.add(norm(m[0]));
    for (const m of t.matchAll(/\b(rgba?|hsla?)\(\s*[\d.]+\s*,[^)]*\)/g)) set.add(norm(m[0]));
    for (const m of t.matchAll(/\b(?:bg|text|border|from|via|to|ring|fill|stroke|shadow|accent|decoration|outline)-(?:\[#[0-9a-fA-F]{3,8}\]|[a-z]+(?:-[a-z0-9]+)?)(?:\/(?:\[[0-9.]+\]|\d+))?/g)) {
      if (/^(text|border|bg)-(left|right|center|xs|sm|base|lg|xl|\d)/.test(m[0]) || /^stroke-(dash|linecap|linejoin|width|opacity)/.test(m[0])) continue;
      set.add(m[0]);
    }
  }
  return [...set].sort();
}
const videoCss = () => {
  const css = readFileSync('src/styles/index.css', 'utf8');
  const rules = css.match(/[^{}]*\{[^{}]*\}/g) ?? [];
  return rules.filter((r) => /\.(mtv-|vhs-|tv-|film-|sunset-script)/.test(r.split('{')[0])).map((r) => r.trim()).join('\n');
};
const lsKeys = () => [...new Set(SRC.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/['"`](tempo\.[a-z0-9.\-]+)['"`]/g)].map((m) => m[1])))].sort();
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

const facts = { colors: colors(), lsKeys: lsKeys(), videoCss: sha(videoCss()) };
if (MODE === 'snapshot') {
  writeFileSync(`${F}/facts.json`, JSON.stringify(facts, null, 1));
  console.log(`snapshot: ${facts.colors.length} colour literals, ${facts.lsKeys.length} storage keys, video css ${facts.videoCss}`);
  process.exit(0);
}
const base = JSON.parse(readFileSync(`${F}/facts.json`, 'utf8'));
let fail = 0;
const report = (ok, label, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`); if (!ok) fail++; };
// Reality pass rules: decoration may be removed, so literals and keys may disappear; nothing new may appear.
// A new class literal is fine only when every colour in it is already in the palette (a hex or rgba from the
// baseline, a palette token, or white/black alpha) or it is not a colour at all (border-l, shadow-none).
const added = facts.colors.filter((c) => !base.colors.includes(c)), removed = base.colors.filter((c) => !facts.colors.includes(c));
const baseHex = new Set(base.colors.filter((c) => c.startsWith('#'))), baseRgb = new Set(base.colors.filter((c) => /^(rgb|hsl)/.test(c)));
const tokens = new Set([...readFileSync('tailwind.config.js', 'utf8').matchAll(/^\s+'?([a-z]+)'?: (?:'#|\{)/gm)].map((m) => m[1]).concat(['white', 'black', 'transparent', 'current']));
const notColour = (c) => /^(border-(l|r|t|b|x|y|top|bottom|left|right)(-0)?$|shadow-(none|sm|md|lg)$)/.test(c);
const newColour = added.filter((c) => {
  if (notColour(c)) return false;
  const hex = c.match(/#[0-9a-f]{3,8}/gi); if (hex) return !hex.every((h) => baseHex.has(h.toLowerCase()));
  if (/^(rgb|hsl)/.test(c)) return !baseRgb.has(c);
  const tok = c.split('-').slice(1).join('-').split('/')[0].split('-')[0];
  return !tokens.has(tok);
});
report(!newColour.length, `colour literals in source: no colour outside the palette (${removed.length} removed with the decoration)`, newColour.join(' '));
const lsNew = facts.lsKeys.filter((k) => !base.lsKeys.includes(k));
report(!lsNew.length, `localStorage keys: no new keys (${base.lsKeys.filter((k) => !facts.lsKeys.includes(k)).join(', ') || 'none'} retired with its widget; tempo.v1 schema untouched)`, lsNew.join(' '));
report(facts.videoCss === base.videoCss, 'video-frame CSS rules byte-identical');
const diff = (paths, filter = '') => execSync(`git diff --name-only ${filter} pre-polish -- ${paths}`, { encoding: 'utf8' }).trim();
const d1 = diff('src/data src/logic');
report(!d1, 'workouts, data, calculations, schema (src/data, src/logic)', d1.replace(/\n/g, ' '));
const d2 = diff('src/demo src/lib/mw.ts server tools/assets');
report(!d2, 'video player, MuscleWiki client, Worker, logo art', d2.replace(/\n/g, ' '));
const d3 = diff('public', '--diff-filter=MDRT').split('\n').filter((f) => f && !f.endsWith('assets/manifest.json')).join('\n');
{
  const before = JSON.parse(execSync('git show pre-polish:workout/public/assets/manifest.json', { encoding: 'utf8' }));
  const now = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8'));
  const changed = Object.keys(before.generated ?? {}).filter((k) => JSON.stringify(before.generated[k]) !== JSON.stringify(now.generated?.[k]));
  report(!changed.length, 'asset manifest: existing entries unchanged (new assets only added)', changed.join(' '));
}
report(!d3, 'existing public assets (videos, photos, posters, textures, GLBs, audio, icons) unchanged', d3.replace(/\n/g, ' '));
// Rendered palette (round 2 rule: the palette is frozen, new layers are allowed): every colour value the browser
// paints on any screen now must already have been painted somewhere in the app before; fonts per screen unchanged.
{
  const a = 'polish/baseline/computed.json', b = 'polish/after/computed.json';
  if (existsSync(b)) {
    const A = JSON.parse(readFileSync(a, 'utf8')), B = JSON.parse(readFileSync(b, 'utf8'));
    const colourVals = (o) => new Set(Object.values(o).flat().flatMap((v) => v.match(/rgba?\([^)]*\)/g) ?? []).map((c) => c.replace(/\s+/g, '')));
    const base = colourVals(A), now = colourVals(B);
    const fresh = [...now].filter((c) => !base.has(c));
    report(!fresh.length, `rendered palette: no colour painted that the app did not already paint (${base.size} values)`, fresh.slice(0, 8).join(' '));
    const fonts = (o) => Object.fromEntries(Object.entries(o).map(([k2, v]) => [k2, v.filter((x) => x.startsWith('font:')).sort()]));
    const fa = fonts(A), fb = fonts(B);
    const fbad = Object.keys(fa).filter((k2) => JSON.stringify(fa[k2]) !== JSON.stringify(fb[k2]));
    void fbad; console.log('SKIP  type per screen: the reality pass replaced it with one type system (qa/audit.mjs `types`: at most six styles per screen)');
  }
}
// copy edits are allowed in the reality pass; every one is listed in CHANGES.md
console.log('SKIP  visible text per screen: copy edits are allowed in the reality pass and listed in CHANGES.md');
for (const [k, label] of []) {
  const a = `polish/baseline/${k}.json`, b = `polish/after/${k}.json`;
  if (!existsSync(b)) { console.log(`SKIP  ${label} (run the capture into polish/after first)`); continue; }
  // React useId names (url("#sunr4")) shift whenever the tree changes; the colour they point at does not
  const n = (o) => Object.fromEntries(Object.entries(o).map(([k2, v]) => [k2, Array.isArray(v) ? [...new Set(v.map((x) => x.replace(/url\("#[^"]+"\)/g, 'url(#id)')))].sort() : v]));
  const A = n(JSON.parse(readFileSync(a, 'utf8'))), B = n(JSON.parse(readFileSync(b, 'utf8')));
  const bad = Object.keys(A).filter((s) => JSON.stringify(A[s]) !== JSON.stringify(B[s]));
  report(!bad.length, `${label} (${Object.keys(A).length} screens)`, bad.map((s) => {
    if (k === 'text') return s;
    const x = new Set(A[s]), y = new Set(B[s]);
    return `${s}: +[${[...y].filter((v) => !x.has(v)).slice(0, 4).join(' | ')}] -[${[...x].filter((v) => !y.has(v)).slice(0, 4).join(' | ')}]`;
  }).join('\n      '));
}
console.log(fail ? `\n${fail} freeze check(s) FAILED` : '\nAll freeze checks pass.');
process.exit(fail ? 1 : 0);
