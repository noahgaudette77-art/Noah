// Sound polish (DESIGN.md section 7): the missing interface / cue sounds and a quiet sub-basement room-tone loop,
// made with the ElevenLabs sound-generation endpoint at BUILD time, then cut, picked and loudness-matched.
// Usage: node tools/gen-sound-polish.mjs [<id> ...]      (no ids = all; idempotent: an existing file is skipped)
//        TAKES=2 (default, max 3 per asset in total) · RETAKE=<id>[,<id>] adds a third take (prompt `text3` if given) for those ids · BUDGET=6000 (credits)
// Per sound: generate TAKES candidates, trim the lead to the first event, cut to the target length (short fade-out),
// score each (noise floor, tail) and keep the cleaner one; the winner is normalised by tools/normalize-audio.mjs
// (interface -20 LUFS, cues -18, beds -28, true peak <= -1.5 dBTP, 5 ms fades). The loop is crossfaded so it is seamless.
// The key is read from ELEVENLABS_API_KEY by name; it is never printed or written anywhere.
import { execFileSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASSETS, RAW, canTake, ensureDir, fetchJson, key, logCost, record, takes } from './lib.mjs';
import { measure, normalizeFile } from './normalize-audio.mjs';

const API = 'https://api.elevenlabs.io/v1';
const K = key('ELEVENLABS_API_KEY');
const OUT = ensureDir(join(ASSETS, 'audio'));
const WORK = ensureDir(join(RAW, 'sound-polish'));
const CREDITS_PER_SECOND = 40; // sound generation with an explicit duration
const BUDGET = Number(process.env.BUDGET ?? 6000);
const TAKES = Math.min(3, Number(process.env.TAKES ?? 2));
const RETAKES = (process.env.RETAKE ?? '').split(',').filter(Boolean);

const DRY = 'extremely dry, close-miked, no reverb, no echo, no room sound, no music, no voice, one isolated sound';
// keep = seconds kept after the first event; dur = what we ask the API for (it accepts 0.5 to 30 s)
export const SOUNDS = {
  'ui-tick': { text: `A single tiny machined steel ratchet tick, one precise click of a fine watch-grade mechanism, ${DRY}`, dur: 0.5, keep: 0.06, cls: 'interface', cen: [1800, 5500], eq: 'highpass=f=250,treble=g=-8:f=4000,lowpass=f=9000', text3: `A single dry mechanical click of a fine steel ratchet pawl dropping into a gear tooth, mid-pitched, solid with a little woody body, no hiss, no whine, ${DRY}` },
  'ui-press': { text: `A single soft low thud, a thumb pressing a dense rubber pad onto cast iron, muffled and heavy, ${DRY}`, dur: 0.5, keep: 0.1, cls: 'interface', peak: -4, cen: [90, 500], eq: 'highpass=f=90:poles=2,highpass=f=90:poles=2,equalizer=f=260:t=q:w=0.9:g=9,equalizer=f=1200:t=q:w=1:g=4,volume=\'exp(-t/0.035)\':eval=frame', text3: `A single muted thump of a rubber stopper tapped on a metal table, mid-low pitched around 200 Hz, soft and round, no sub-bass rumble, short, ${DRY}` },
  'ui-toggle-on': { text: `A small precision metal toggle switch flipped on, one crisp solid click-clack, slightly higher pitched, ${DRY}`, dur: 0.5, keep: 0.12, cls: 'interface', cen: [2500, 5500], eq: 'treble=g=-5:f=4500,lowpass=f=9000', text3: `A small precision metal toggle switch flipped on, one solid mid-pitched click-clack with a little body, no hiss, no high-pitched whine, ${DRY}` },
  'ui-toggle-off': { text: `A small precision metal toggle switch flipped off, one crisp solid click-clack, slightly lower pitched and duller, ${DRY}`, dur: 0.5, keep: 0.12, cls: 'interface', lowerThan: 'ui-toggle-on', cen: [1200, 4200], eq: 'highpass=f=120,lowpass=f=7000' },
  'ui-nav': { text: `A very short dry blade whisper, a thin airy slice of a knife edge cutting once through the air, not a whoosh, ${DRY}`, dur: 0.5, keep: 0.12, cls: 'interface', cen: [3000, 9500], eq: 'highpass=f=1200,lowpass=f=10000' },
  'ui-sheet': { text: `Heavy felt cloth sliding across a polished wooden table, one short soft dry rub, ${DRY}`, dur: 0.5, keep: 0.18, cls: 'interface' },
  'ui-error': { text: `A single dull knock of a knuckle on thick solid wood, muffled, one knock only, ${DRY}`, dur: 0.5, keep: 0.22, cls: 'interface', cen: [150, 700], eq: 'highpass=f=60' },
  'set-logged': { text: `A rubber stamp landing hard on a thick stack of paper, one firm muffled thud with a faint short ring of an iron plate beneath it, ${DRY}`, dur: 0.5, keep: 0.25, cls: 'cues', cen: [800, 3500], eq: 'highpass=f=60' },
  'rest-tick': { text: `A single quiet tick of a wooden mechanical metronome, a small hollow wood click, ${DRY}`, dur: 0.5, keep: 0.1, cls: 'interface', cen: [1200, 4000], eq: 'highpass=f=150' },
  'rest-done': { text: `One low bell struck once on iron, a deep dark clang with a short natural decay, single strike, dry, close-miked, no reverb tail, no music, no voice`, dur: 1.0, keep: 0.6, cls: 'cues', cen: [200, 1500], eq: 'highpass=f=70' },
  'pr-sting': { text: `A restrained dark sting: one low soft piano note under a single struck anvil shimmer with fading metallic overtones, no melody, no reverb wash, understated, no voice`, dur: 1.5, keep: 1.2, cls: 'cues', cen: [150, 2500], eq: 'highpass=f=90', text3: `A single struck steel anvil, a bright ringing metallic shimmer with clear overtones that fades, with one soft low piano note under it, no melody, no reverb wash, dark and restrained, no voice` },
  'session-start': { text: `A heavy industrial lamp switch thrown with a solid clunk, then a low electrical hum rising in pitch and volume, dry, close-miked, no reverb, no music, no voice`, dur: 1.2, keep: 0.9, cls: 'cues', cen: [150, 2500], eq: 'highpass=f=90', sustain: true, text3: `A heavy industrial lamp switch thrown with a solid clunk, followed immediately by a clearly audible sustained low electrical transformer hum that slowly rises in pitch and volume until the end, dry, close-miked, no reverb, no music, no voice` },
  'session-complete': { text: `Two low soft piano notes played one after the other, the second resolving downward, dark and restrained, dry, no reverb wash, no melody beyond the two notes, no voice`, dur: 2.0, keep: 1.5, cls: 'cues', cen: [100, 1500], eq: 'highpass=f=80,equalizer=f=330:t=q:w=0.8:g=8,equalizer=f=700:t=q:w=0.8:g=6' },
  'lamp-on': { text: `An old tungsten filament lamp switching on: a small filament tick, then a quiet low electrical hum, dry, close-miked, no reverb, no music, no voice`, dur: 1.0, keep: 0.7, cls: 'cues', cen: [150, 2800], eq: 'highpass=f=70', sustain: true, text3: `A small filament tick of an old lamp switching on, then a steady audible low electrical hum of a lamp transformer sustained until the end, dry, close-miked, no reverb, no music, no voice` },
  // Two 30 s sub-basement takes were generated (2,400 credits) and measured: both wander 9-11 dB from second to second
  // and carry small events. The older amb-room-tone take is steadier (std 2.7 dB vs 4.2) but has a distant tick after 22.4 s
  // and a hard seam, so the loop is cut from its clean first 22.4 s and crossfaded: `src` reuses it, no API call.
  'room-tone': { src: 'amb-room-tone', range: [0, 22.4], text: 'Room tone of an empty sub-basement: soft steady ventilation airflow and a distant low machine hum, very quiet, perfectly steady, no discrete events, no taps, no clicks, no voices, no music', dur: 30, loop: true, xfade: 2.2, cls: 'room' },
};

const used = async () => (await fetchJson(`${API}/user/subscription`, { headers: { 'xi-api-key': K } })).character_count;

async function generate(id, j, take) {
  const before = await used();
  const body = { text: take >= 3 && j.text3 ? j.text3 : j.text, duration_seconds: j.dur, prompt_influence: 0.7, model_id: 'eleven_text_to_sound_v2', ...(j.loop ? { loop: true } : {}) };
  const r = await fetch(`${API}/sound-generation?output_format=mp3_44100_128`, { method: 'POST', headers: { 'xi-api-key': K, 'content-type': 'application/json', accept: 'audio/mpeg' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  writeFileSync(join(WORK, `${id}-t${take}.mp3`), Buffer.from(await r.arrayBuffer()));
  const est = Math.round(j.dur * CREDITS_PER_SECOND), counter = (await used()) - before;
  logCost({ service: 'ElevenLabs', asset: `snd-${id}`, model: 'sound-generation v2', take, cost: `${Math.max(est, counter)} credits (${counter > 0 ? 'counter' : 'est.'})` });
  record(`snd-${id}`, { takes: take, tool: 'ElevenLabs sound effects', prompt: j.text, seconds: j.dur, credits: Math.max(est, counter), file: `assets/audio/${id}.mp3` });
  return Math.max(est, counter);
}

// ---- analysis on decoded float samples
const decode = (file, extra = []) => {
  const b = execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-i', file, ...extra, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
};
const FR = 440, HOP = 220; // 10 ms frames, 5 ms hop
function frames(x) {
  const out = [];
  for (let i = 0; i + FR <= x.length; i += HOP) { let s = 0; for (let k = 0; k < FR; k++) s += x[i + k] * x[i + k]; out.push(10 * Math.log10(s / FR + 1e-12)); }
  return out; // dB per 5 ms hop
}
/** Seconds to the first frame within 30 dB of the loudest frame. */
function onsetOf(x) {
  const f = frames(x), pk = Math.max(...f);
  const i = f.findIndex((v) => v > pk - 30);
  return Math.max(0, (i * HOP) / 44100);
}
/** Mean level of the last 20% of a sound, in dB below its loudest frame (near 0 = still sounding at the end). */
function holdDb(x) {
  const f = frames(x), pk = Math.max(...f), tail = f.slice(Math.floor(f.length * 0.8));
  return tail.reduce((a, b) => a + b, 0) / Math.max(1, tail.length) - pk;
}
/** Cleanliness score of a cut sound (lower is better): noise floor under the event + any tail past the kept length. */
function score(x) {
  const f = frames(x), pk = Math.max(...f);
  const sorted = [...f].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)] - pk; // dB below the peak frame
  const hold = f.slice(Math.floor(f.length * 0.8)).reduce((a, b) => a + b, 0) / Math.max(1, f.length - Math.floor(f.length * 0.8)) - pk; // energy still ringing at the end
  return floor * 0.5 + hold; // both negative when clean
}
/** Spectral centroid (Hz): radix-2 FFT of the first 16k samples (zero padded). */
function centroid(x) {
  let n = 1024; const m = Math.min(x.length, 16384); while (n < m) n *= 2;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < m; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (m - 1)));
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(ang * k), wi = Math.sin(ang * k), a = i + k, b = i + k + len / 2;
      const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
  let num = 0, den = 0;
  for (let k = 1; k < n / 2; k++) { const p = re[k] * re[k] + im[k] * im[k], f = (k * 44100) / n; num += p * f; den += p; }
  return den ? num / den : 0;
}

function cut(id, j, take) {
  const raw = join(WORK, `${id}-t${take}.mp3`), wav = join(WORK, `${id}-t${take}-cut.wav`);
  const start = Math.max(0, onsetOf(decode(raw)) - 0.008);
  const fade = Math.min(0.12, j.keep * 0.3);
  execFileSync('ffmpeg', ['-y', '-nostdin', '-loglevel', 'error', '-ss', start.toFixed(4), '-t', String(j.keep), '-i', raw, '-af', `${j.eq ? j.eq + ',' : ''}afade=t=out:st=${(j.keep - fade).toFixed(4)}:d=${fade.toFixed(4)}`, '-ac', '1', '-ar', '44100', '-c:a', 'pcm_f32le', wav]);
  return wav;
}

/** A seamless loop: cut [start, start+len] s, then crossfade (equal power, quarter-sine curves) the tail into the head, so the last sample runs into the first. */
function seamless(raw, wavOut, xf, range) {
  const probeLen = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw]).toString());
  const [start, len] = range ?? [0, probeLen];
  const seg = wavOut.replace(/\.wav$/, '-seg.wav');
  execFileSync('ffmpeg', ['-y', '-nostdin', '-loglevel', 'error', '-ss', String(start), '-t', String(len), '-i', raw, '-af', 'highpass=f=30', '-ac', '1', '-ar', '44100', '-c:a', 'pcm_f32le', seg]);
  const L = Math.min(len, probeLen - start);
  const g = `[0]atrim=0:${xf},asetpts=PTS-STARTPTS[h];[0]atrim=${(L - xf).toFixed(3)}:${L.toFixed(3)},asetpts=PTS-STARTPTS[t];[0]atrim=${xf}:${(L - xf).toFixed(3)},asetpts=PTS-STARTPTS[b];[t]afade=t=out:d=${xf}:curve=qsin[tf];[h]afade=t=in:d=${xf}:curve=qsin[hf];[tf][hf]amix=inputs=2:normalize=0:duration=longest[x];[x][b]concat=n=2:v=0:a=1[o]`;
  execFileSync('ffmpeg', ['-y', '-nostdin', '-loglevel', 'error', '-i', seg, '-filter_complex', g, '-map', '[o]', '-ac', '1', '-ar', '44100', '-c:a', 'pcm_f32le', wavOut]);
}

let spent = 0;
async function make(id) {
  const j = SOUNDS[id], dst = join(OUT, `${id}.mp3`);
  if (existsSync(dst) && !RETAKES.includes(id)) { console.log(`skip ${id}`); return; }
  const have = takes(`snd-${id}`);
  const want = RETAKES.includes(id) ? Math.min(3, Math.max(have, 2) + 1) : TAKES;
  for (let t = 1; t <= (j.src ? 0 : want); t++) {
    if (existsSync(join(WORK, `${id}-t${t}.mp3`))) continue;
    if (!canTake(`snd-${id}`)) break;
    const est = j.dur * CREDITS_PER_SECOND;
    if (spent + est > BUDGET) { console.log(`budget: stop before ${id} take ${t} (${spent} of ${BUDGET} credits used)`); return; }
    spent += await generate(id, j, t);
    console.log(`take ${id} #${t}  ~${spent} credits so far`);
  }
  const cand = [];
  // a `src` reuses an existing take (the raw ElevenLabs original if it is still in tools/.raw, else the committed file)
  const srcFile = j.src && [join(RAW, `${j.src}-t1.mp3`), join(OUT, `${j.src}.mp3`)].find(existsSync);
  for (let t = 1; t <= (j.src ? 1 : 3); t++) {
    const raw = j.src ? srcFile : join(WORK, `${id}-t${t}.mp3`);
    if (!raw || !existsSync(raw)) continue;
    let wav;
    if (j.loop) { wav = join(WORK, `${id}-t${t}-loop.wav`); seamless(raw, wav, j.xfade, j.range); }
    else wav = cut(id, j, t);
    // loop candidates: reject discrete events (a tap or click sticks out of a steady bed)
    const x = decode(wav);
    const f = frames(x), med = [...f].sort((a, b) => a - b)[Math.floor(f.length / 2)];
    const sc = j.loop ? Math.max(...f) - med : score(x);
    let pen = 0;
    if (j.cen) { const c = centroid(x); pen = c < j.cen[0] ? 60 * Math.log2(j.cen[0] / c) : c > j.cen[1] ? 60 * Math.log2(c / j.cen[1]) : 0; }
    cand.push({ t, wav, sc: (j.loop ? sc : j.sustain ? -holdDb(x) : score(x)) + pen, x, pen }); // lower is cleaner / closer to the intended tone
  }
  if (!cand.length) { console.log(`no takes for ${id}`); return; }
  cand.sort((a, b) => a.sc - b.sc);
  let best = cand[0];
  console.log(`${id}: ${cand.map((c) => `t${c.t}=${c.sc.toFixed(1)}${c.pen ? '(tone off)' : ''}`).join(' ')} -> keep t${best.t}`);
  // the "off" switch must sit lower than "on": shift it down if the take is not lower already
  if (j.lowerThan && existsSync(join(OUT, `${j.lowerThan}.mp3`))) {
    const on = centroid(decode(join(OUT, `${j.lowerThan}.mp3`)));
    if (centroid(best.x) > on * 0.85) {
      const sh = join(WORK, `${id}-shift.wav`);
      execFileSync('ffmpeg', ['-y', '-nostdin', '-loglevel', 'error', '-i', best.wav, '-af', 'asetrate=44100*0.78,aresample=44100', '-c:a', 'pcm_f32le', sh]);
      best = { ...best, wav: sh };
      console.log(`${id}: shifted down to sit under ${j.lowerThan}`);
    }
  }
  const r = normalizeFile(best.wav, dst, j.cls, { force: true, shortPeak: j.peak });
  const m = measure(dst);
  record(`snd-${id}`, { file: `assets/audio/${id}.mp3`, bytes: statSync(dst).size, lufs: Number(m.I.toFixed(1)), truePeak: Number(m.TP.toFixed(1)), seconds: Number(m.dur.toFixed(2)), pickedTake: best.t, status: 'done' });
  console.log(`done ${id}  ${m.dur.toFixed(2)} s  I ${m.I.toFixed(1)}  TP ${m.TP.toFixed(1)}  ${(statSync(dst).size / 1024).toFixed(1)} KB  (${r.note})`);
}

const ids = process.argv.slice(2).filter((a) => SOUNDS[a]);
// the "on" click is made first so the "off" click can be checked against its pitch
for (const id of ids.length ? ids : Object.keys(SOUNDS)) {
  try { await make(id); } catch (e) { console.error(`FAIL ${id}: ${e.message}`); }
}
console.log(`credits used this run (estimate): ${spent}`);
