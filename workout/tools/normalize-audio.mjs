// Loudness-matches every committed mp3 (DESIGN.md section 7) in place, keeping names, sample rate and channels.
//   interface sounds ~ -20 LUFS, session cues -18, narrator -16 (all lines within 1 LU), beds / room tone -28,
//   true peak <= -1.5 dBTP. Sounds under 0.4 s are too short for an integrated reading:
//     narrator words are measured on a seamless repeat of the word; other short sounds are matched by peak (shortPeak).
//   Interface sounds also lose any lead silence over 15 ms and get 5 ms fades in and out (nothing clicks).
// Usage: node tools/normalize-audio.mjs [--report <file.md>] [--dry] [files...]
// Idempotent: a file already within tolerance is left untouched. Originals are copied once to tools/.raw/audio-orig/ (gitignored).
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ASSETS, RAW } from './lib.mjs';

export const CLASSES = {
  interface: { lufs: -20, fades: true, trim: true, shortPeak: -6 },
  // cues: a light, fast compressor first so impulsive sounds (stamp, clunk) can get near -18 LUFS without the limiter flattening them
  cues: { lufs: -18, fades: true, trim: false, shortPeak: -4, pre: 'acompressor=threshold=0.063:ratio=2.5:attack=2:release=60:knee=4:makeup=1' },
  // speech: a gentle compressor first, so every line can reach -16 LUFS without a hard limiter doing the work
  narrator: { lufs: -16, fades: false, trim: false, loopMeasure: true, kbps: 64, pre: 'acompressor=threshold=0.063:ratio=5:attack=3:release=80:knee=6:makeup=1' },
  room: { lufs: -28, fades: false, trim: false, kbps: 80 },
};
const TP_MAX = -1.5; // dBTP ceiling after the final mp3 encode
const TP_AIM = -2.5; // aim a little under it: mp3 encoding overshoots by a few tenths of a dB
const MAX_LIMIT_DB = { interface: 6, cues: 9, narrator: 14, room: 3 }; // never squash a sound by more than this to reach its loudness target
const TOL = 0.4; // LU: a file already this close to target is left alone

const TAG = 'iron-room-normalized-v1'; // written into the mp3 so a re-run never re-encodes a finished file (peak-limited sounds would otherwise never converge)
const ff = (args) => execFileSync('ffmpeg', ['-y', '-nostdin', '-loglevel', 'error', ...args]);
const ffText = (args) => { const r = spawnSync('ffmpeg', ['-nostdin', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }); return `${r.stdout ?? ''}${r.stderr ?? ''}`; };
const probe = (f, entries) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', entries, '-of', 'csv=p=0', f]).toString().trim().split(/[,\n]/);
export const durationOf = (f) => Number(probe(f, 'format=duration')[0]);

/** Integrated loudness (LUFS), true peak (dBTP) and loudness range of any audio file. `loop` measures a seamless repeat (for very short words). */
export function measure(file, { loop = false } = {}) {
  const pre = loop ? ['-stream_loop', '40', '-i', file, '-t', '4'] : ['-i', file];
  const out = ffText([...pre, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const tail = out.slice(out.lastIndexOf('Summary:'));
  const num = (re) => { const m = tail.match(re); return m ? Number(m[1]) : NaN; };
  return { I: num(/\n\s*I:\s+(-?[\d.]+|-inf)\s+LUFS/), LRA: num(/LRA:\s+(-?[\d.]+)\s+LU/), TP: num(/Peak:\s+(-?[\d.]+|-inf)\s+dBFS/), dur: durationOf(file) };
}

const isMarked = (f) => probe(f, 'format_tags=comment').join('').includes(TAG);
/** Stream-copy the mp3 with the marker tag (no re-encode): adopts a file that an earlier run already finished. */
export function mark(file) {
  const t = mkdtempSync(join(tmpdir(), 'mark-'));
  try { const o = join(t, 'm.mp3'); ff(['-i', file, '-c', 'copy', '-metadata', `comment=${TAG}`, '-write_xing', '1', o]); copyFileSync(o, file); } finally { rmSync(t, { recursive: true, force: true }); }
}

export function classOf(rel) {
  if (/(^|\/)vo\/|(^|\/)vo-[^/]*\.mp3$/.test(rel)) return 'narrator';
  if (/amb-room-tone|room-tone|coldopen\/bed\.mp3|coldopen\/sfx\/drone\.mp3/.test(rel)) return 'room';
  if (/coldopen\/sfx\/(tick|click|wipe)\.mp3/.test(rel)) return 'interface';
  if (/coldopen\/sfx\//.test(rel)) return 'cues';
  if (/(^|\/)ui-[^/]*\.mp3$|sfx-(press|flap|tack|whoosh|roll|peel|stopwatch-tick)\.mp3$|rest-tick\.mp3$/.test(rel)) return 'interface';
  return 'cues'; // stamp, plate-drop, chalk-clap, lamp-hum, flare, set-logged, rest-done, pr-sting, session-*, lamp-on
}

/** Seconds of silence (below -50 dB) at the start of a file. */
export function leadSilence(file) {
  const out = ffText(['-i', file, '-af', 'silencedetect=n=-50dB:d=0.002', '-f', 'null', '-']);
  const m = out.match(/silence_start: (-?[\d.]+)[\s\S]*?silence_end: ([\d.]+)/);
  return m && Number(m[1]) <= 0.001 ? Number(m[2]) : 0;
}

/** How a file is measured: 'loudness' (integrated), 'loop' (narrator word, measured on a seamless repeat) or 'peak' (other sub-0.4 s sounds). */
const modeFor = (c, dur) => (c.loopMeasure ? (dur < 1.0 ? 'loop' : 'loudness') : dur < 0.4 ? 'peak' : 'loudness');
const level = (mode, m, c) => (mode === 'peak' ? m.TP : m.I);
const goal = (mode, c) => (mode === 'peak' ? c.shortPeak : c.lufs);

/**
 * Normalise one file. `src` may equal `dst` (in place). Returns { before, after, note }.
 * Closed loop: encode, measure the mp3, correct the gain, encode again (always from the float source, so one lossy generation).
 * Re-runs are no-ops when the file is already within tolerance.
 */
export function normalizeFile(src, dst, cls, { dry = false, force = false, shortPeak } = {}) {
  const c = { ...CLASSES[cls], ...(shortPeak != null ? { shortPeak } : {}) }; // shortPeak: per-sound peak target (dBTP) for sounds under 0.4 s
  if (!force && src === dst && isMarked(src)) { const m0 = measure(src, { loop: modeFor(c, durationOf(src)) === 'loop' }); return { before: m0, after: m0, note: 'unchanged (marked)' }; }
  const mode0 = modeFor(c, durationOf(src));
  const before = measure(src, { loop: mode0 === 'loop' });
  const sr = probe(src, 'stream=sample_rate')[0], ch = probe(src, 'stream=channels')[0];
  const lead = c.trim ? leadSilence(src) : 0;
  const needsTrim = lead > 0.0155;
  const tol = mode0 === 'peak' ? 0.5 : TOL;
  if (!force && !needsTrim && before.TP <= TP_MAX && Math.abs(level(mode0, before, c) - goal(mode0, c)) <= tol) return { before, after: before, note: 'unchanged' };
  if (dry) return { before, after: null, note: 'dry' };

  const tmp = mkdtempSync(join(tmpdir(), 'norm-'));
  try {
    const a = join(tmp, 'a.wav'), b = join(tmp, 'b.wav'), out = join(tmp, 'o.mp3');
    // 1. decode (+ trim lead silence on interface sounds, keeping 15 ms)
    const f1 = c.trim ? ['-af', 'silenceremove=start_periods=1:start_duration=0:start_threshold=-50dB:start_silence=0.015'] : [];
    ff(['-i', src, ...f1, '-ar', sr, '-ac', ch, '-c:a', 'pcm_f32le', a]);
    // 2. 5 ms fades in and out
    let cur = a;
    if (c.fades) {
      const d = durationOf(a);
      ff(['-i', a, '-af', `afade=t=in:d=0.005,afade=t=out:st=${Math.max(0, d - 0.005).toFixed(4)}:d=0.005`, '-c:a', 'pcm_f32le', b]);
      cur = b;
    }
    if (c.pre) { const d = join(tmp, 'c.wav'); ff(['-i', cur, '-af', c.pre, '-c:a', 'pcm_f32le', d]); cur = d; }
    // 3. gain from the processed signal; a bounded limiter lets impulsive sounds get closer to the target
    const mode = modeFor(c, durationOf(cur));
    const m = measure(cur, { loop: mode === 'loop' });
    const want = goal(mode, c);
    const cap = MAX_LIMIT_DB[cls];
    // bitrate: the class default, but never above what an mp3 source already had (no pointless growth)
    const srcK = src.endsWith('.mp3') ? Math.round(Number(probe(src, 'format=bit_rate')[0]) / 1000) : Infinity;
    const kbps = Math.max(48, Math.min(srcK || Infinity, c.kbps ?? 96));
    let ceiling = mode === 'peak' ? Math.min(c.shortPeak, TP_AIM) : TP_AIM;
    const maxGain = mode === 'peak' ? Infinity : TP_AIM - m.TP + cap;
    let gain = Math.min(want - level(mode, m, c), maxGain), enc, limited = false;
    const bestFile = join(tmp, 'best.mp3');
    let best = null; // the encode closest to the target that stays under the true-peak ceiling
    for (let i = 0; i < 10; i++) {
      const lim = `alimiter=limit=${Math.pow(10, ceiling / 20).toFixed(5)}:attack=5:release=60:level=disabled`;
      ff(['-i', cur, '-af', `volume=${gain.toFixed(3)}dB,${lim}`, '-ar', sr, '-ac', ch, '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-metadata', `comment=${TAG}`, out]);
      enc = measure(out, { loop: mode === 'loop' });
      const err = want - level(mode, enc, c);
      if (enc.TP <= TP_MAX) {
        if (!best || Math.abs(err) < Math.abs(best.err)) { best = { err, enc, gain }; copyFileSync(out, bestFile); }
        if (Math.abs(err) <= (mode === 'peak' ? 0.3 : 0.2)) break;
      } else ceiling -= Math.min(1, enc.TP - TP_MAX + 0.2); // mp3 overshoot: lower the ceiling a little
      const next = enc.TP <= TP_MAX ? Math.min(gain + err, maxGain) : gain; // over the ceiling: only the limiter ceiling changes
      if (enc.TP <= TP_MAX && Math.abs(next - gain) < 0.05) break; // at the limiter cap
      gain = next;
    }
    if (best) { copyFileSync(bestFile, out); enc = best.enc; gain = best.gain; }
    limited = mode !== 'peak' && gain > TP_AIM - m.TP + 0.05;
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(out, dst);
    const note = [mode === 'peak' ? 'peak-matched (<0.4 s)' : mode === 'loop' ? 'word measured on repeat' : 'loudness', limited ? `limiter ${(gain - (TP_AIM - m.TP)).toFixed(1)} dB` : '', needsTrim ? `trimmed ${(lead * 1000 - 15).toFixed(0)} ms lead` : ''].filter(Boolean).join(', ');
    return { before, after: enc, note };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

export function backup(file) {
  const dst = join(RAW, 'audio-orig', relative(ASSETS, file));
  if (!existsSync(dst)) { mkdirSync(dirname(dst), { recursive: true }); copyFileSync(file, dst); }
}

export function allMp3() {
  const roots = [join(ASSETS, 'audio'), join(ASSETS, 'coldopen', 'sfx'), join(ASSETS, 'coldopen', 'vo')];
  const files = roots.flatMap((r) => (existsSync(r) ? readdirSync(r).filter((f) => f.endsWith('.mp3')).map((f) => join(r, f)) : []));
  const bed = join(ASSETS, 'coldopen', 'bed.mp3');
  if (existsSync(bed)) files.push(bed);
  return files;
}

const fmt = (x) => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry'), adopt = args.includes('--mark');
  const ri = args.indexOf('--report');
  const report = ri >= 0 ? args[ri + 1] : null;
  const picks = args.filter((a, i) => !a.startsWith("--") && (ri < 0 || i !== ri + 1));
  const files = (picks.length ? picks : allMp3()).sort();
  const rows = [];
  for (const f of files) {
    const rel = relative(ASSETS, f), cls = classOf(rel);
    if (adopt) { mark(f); console.log(`marked ${rel}`); continue; }
    if (!dry) backup(f);
    const sizeB = statSync(f).size;
    const r = normalizeFile(f, f, cls, { dry });
    rows.push({ rel, cls, sizeB, sizeA: statSync(f).size, ...r });
    console.log(`${rel} [${cls}] I ${fmt(r.before.I)} -> ${fmt(r.after?.I)}  TP ${fmt(r.before.TP)} -> ${fmt(r.after?.TP)}  ${r.note}`);
  }
  if (report) {
    const L = ['# Loudness before / after', '',
      'LUFS = integrated (BS.1770 / R128), TP = true peak dBTP. Files under 0.4 s: narrator words are measured on a seamless repeat of the word; other short sounds are matched by peak (note "peak").', '',
      '| file | class | dur s | I before | I after | TP before | TP after | LRA after | KB before | KB after | note |', '|---|---|---|---|---|---|---|---|---|---|---|'];
    for (const r of rows) L.push(`| ${r.rel} | ${r.cls} | ${fmt(r.after?.dur ?? r.before.dur)} | ${fmt(r.before.I)} | ${fmt(r.after?.I)} | ${fmt(r.before.TP)} | ${fmt(r.after?.TP)} | ${fmt(r.after?.LRA)} | ${(r.sizeB / 1024).toFixed(0)} | ${(r.sizeA / 1024).toFixed(0)} | ${r.note} |`);
    writeFileSync(report, L.join('\n') + '\n');
  }
}
