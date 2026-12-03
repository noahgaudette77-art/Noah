// The Cold Open vibe: every asset, generated once at build time and committed as optimized static files.
// Usage: node tools/gen-coldopen.mjs corridor | clip | bleed | blade | hdri | voice | lines | sfx | music | all
// Keys come from the environment only (FAL_KEY, TRIPO_API_KEY, ELEVENLABS_API_KEY); nothing is printed or shipped.
// Everything here is original: no film title, logo, likeness, quote or licensed music.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ASSETS, RAW, ROOT, download, ensureDir, falBudget, fetchJson, key, logCost, manifest, record, sleep } from './lib.mjs';
import { balance as tripoBalance, optimize, runTask } from './gen-props.mjs';

const OUT = ensureDir(join(ASSETS, 'coldopen'));
const RAWD = ensureDir(join(RAW, 'coldopen'));
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'pipe' });
const kb = (f) => `${(statSync(f).size / 1024).toFixed(0)} KB`;

// ---------- fal.ai ----------
const FH = () => ({ Authorization: `Key ${key('FAL_KEY')}`, 'content-type': 'application/json' });
async function fal(model, input) {
  const q = await fetchJson(`https://queue.fal.run/${model}`, { method: 'POST', headers: FH(), body: JSON.stringify(input) });
  for (let i = 0; i < 400; i++) {
    await sleep(4000);
    const s = await fetchJson(q.status_url, { headers: FH() });
    if (s.status === 'COMPLETED') return fetchJson(q.response_url, { headers: FH() });
    if (s.status === 'FAILED' || s.error) throw new Error(`fal ${model} failed`);
  }
  throw new Error(`fal ${model} timed out`);
}
const IMG = 'blackforestlabs/flux-3/text-to-image';
const VID = 'kling/v4/image-to-video';

const CORRIDOR = 'Cinematic 35mm film still. The 40th floor of a 1980s Manhattan corporate tower at night: a long, empty corridor of polished black marble with brushed chrome elevator doors on one side and tall frosted glass panels on the other. Cold blue-white fluorescent light pools on the mirror-like floor, deep shadows between the pools. At the very end of the corridor a single thin horizontal line of red light. Perfectly symmetrical one-point perspective, vertical composition, low camera height. Sterile, expensive, silent, quietly menacing. Fine film grain, anamorphic lens, shallow haze. No people, no text, no letters, no signage, no logos.';
const CLIP = 'An extremely slow, perfectly steady dolly push-in straight down the empty marble corridor toward the thin red light at the end. Smooth, no shake, no cuts. The fluorescent light hums and dims very slightly once, then holds. Faint haze drifts. No people appear. Nothing else moves.';
const BLEED = 'Macro photograph of deep crimson ink blooming through clear water against a pure black background, soft billowing tendrils spreading from the centre, silky and elegant, high contrast, dark red and black only. No text.';

async function corridor() {
  const id = 'co-corridor';
  if (existsSync(join(OUT, 'corridor.webp'))) return console.log('skip corridor');
  falBudget(0.1);
  const r = await fal(IMG, { prompt: CORRIDOR, aspect_ratio: '9:16', resolution: '2k', output_format: 'png', safety_tolerance: 2 });
  const raw = await download(r.images[0].url, join(RAWD, 'corridor.png'));
  logCost({ service: 'fal.ai', asset: id, model: IMG, take: 1, cost: 0.048 });
  await sharp(raw).resize(1080, 1920, { fit: 'cover' }).webp({ quality: 78 }).toFile(join(OUT, 'corridor.webp'));
  await sharp(raw).resize(720, 1280, { fit: 'cover' }).avif({ quality: 50 }).toFile(join(OUT, 'corridor.avif'));
  record(id, { tool: 'fal.ai ' + IMG, prompt: CORRIDOR, file: 'assets/coldopen/corridor.webp', remoteUrl: r.images[0].url });
  console.log('corridor', kb(join(OUT, 'corridor.webp')));
}

async function clip() {
  const id = 'co-clip';
  if (existsSync(join(OUT, 'push.mp4'))) return console.log('skip clip');
  const start = manifest().generated['co-corridor']?.remoteUrl;
  if (!start) throw new Error('run corridor first');
  falBudget(0.8);
  const r = await fal(VID, { start_image_url: start, prompt: CLIP, duration: 5, resolution: '1080p' });
  const raw = await download(r.video.url, join(RAWD, 'push.mp4'));
  logCost({ service: 'fal.ai', asset: id, model: VID + ' (5 s, 1080p)', take: 1, cost: 0.785 });
  // 720x1280, no audio, faststart; a VP9 webm for browsers that prefer it; first frame as the poster
  const vf = 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,eq=saturation=0.82:contrast=1.06';
  ff('-i', raw, '-an', '-vf', vf, '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'slow', '-movflags', '+faststart', join(OUT, 'push.mp4'));

  record(id, { tool: 'fal.ai ' + VID, prompt: CLIP, file: 'assets/coldopen/push.mp4' });
  console.log('clip', kb(join(OUT, 'push.mp4')));
}

async function bleed() {
  const id = 'co-bleed';
  if (existsSync(join(OUT, 'bleed.webp'))) return console.log('skip bleed');
  falBudget(0.1);
  const r = await fal(IMG, { prompt: BLEED, aspect_ratio: '1:1', resolution: '1k', output_format: 'png', safety_tolerance: 2 });
  const raw = await download(r.images[0].url, join(RAWD, 'bleed.png'));
  logCost({ service: 'fal.ai', asset: id, model: IMG, take: 1, cost: 0.048 });
  await sharp(raw).resize(768, 768).webp({ quality: 72 }).toFile(join(OUT, 'bleed.webp'));
  record(id, { tool: 'fal.ai ' + IMG, prompt: BLEED, file: 'assets/coldopen/bleed.webp' });
  console.log('bleed', kb(join(OUT, 'bleed.webp')));
}

// ---------- Tripo3D ----------
const BLADE = 'A modern luxury hatchet: a mirror-polished chrome steel head with a long razor-sharp bevelled cutting edge, and a slim straight handle in glossy black lacquered wood with a small chrome end cap. Sleek minimalist executive design, immaculate and clean, single object, no text, no logo, no blood.';
async function blade() {
  const id = 'co-blade';
  const final = join(OUT, 'blade.glb');
  if (existsSync(final)) return console.log('skip blade');
  const before = await tripoBalance();
  const r = await runTask({ type: 'text_to_model', prompt: BLADE, texture: true, pbr: true, face_limit: 16000 });
  const raw = await download(r.output.pbr_model ?? r.output.model ?? r.output.base_model, join(RAWD, 'blade.glb'));
  if (r.output.rendered_image) await download(r.output.rendered_image, join(RAWD, 'blade-render.webp'));
  const size = optimize(raw, final);
  const after = await tripoBalance();
  logCost({ service: 'Tripo3D', asset: id, model: 'text_to_model (texture, PBR)', take: 1, cost: `${before - after} credits` });
  record(id, { tool: 'Tripo3D text_to_model', prompt: BLADE, file: 'assets/coldopen/blade.glb', bytes: size });
  console.log('blade', kb(final));
}

// ---------- Poly Haven (CC0) ----------
const HDRI = 'studio_small_09';
async function hdri() {
  const dst = join(RAW, 'ph', `${HDRI}_1k.hdr`);
  if (!existsSync(dst)) {
    const files = await fetchJson(`https://api.polyhaven.com/files/${HDRI}`, { headers: { 'User-Agent': 'iron-room-build/1.0' } });
    await download(files.hdri['1k'].hdr.url, ensureDir(join(RAW, 'ph')) && dst);
  }
  execFileSync('node', [join(ROOT, 'tools', 'hdr-to-env.mjs')], { env: { ...process.env, HDRI, EXPOSURE: '1.1' }, stdio: 'inherit' });
  record(`ph-${HDRI}`, { tool: 'Poly Haven (CC0)', author: 'Poly Haven', license: 'CC0' });
}

// ---------- ElevenLabs ----------
const EL = 'https://api.elevenlabs.io/v1';
const EH = () => ({ 'xi-api-key': key('ELEVENLABS_API_KEY'), 'content-type': 'application/json' });
async function elAudio(path, body) {
  const r = await fetch(`${EL}${path}`, { method: 'POST', headers: { ...EH(), accept: 'audio/mpeg' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`ElevenLabs ${path.split('?')[0]} HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return Buffer.from(await r.arrayBuffer());
}
/** loudness-normalize to mono mp3 */
function master(raw, dst, { lufs = -18, loop = false, hp = 0, rate = '96k' } = {}) {
  const f = [];
  if (hp) f.push(`highpass=f=${hp}`);
  f.push(`loudnorm=I=${lufs}:TP=-1.5:LRA=11`);
  ff('-i', raw, '-af', f.join(','), '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', loop ? '80k' : rate, dst);
}

// A designed voice, not a clone: described from scratch, never modelled on a real person or actor.
const VOICE_DESC = 'A calm, detached American male baritone in his late twenties. Low, smooth and very even, precise diction, unhurried, quiet and close to the microphone, polished like a late-night corporate voicemail. Composed, faintly amused, never warm, never shouting. Studio quality, dry, no reverb.';
const VOICE_SAMPLE = 'Good evening. Your appointment is confirmed, and the room is ready. Everything is exactly where it should be. Take your time. Then begin, precisely on schedule.';

async function voice() {
  const m = manifest().generated['co-voice'];
  if (m?.voiceId) return console.log('skip voice: designed already');
  const d = await fetchJson(`${EL}/text-to-voice/design`, { method: 'POST', headers: EH(), body: JSON.stringify({ voice_description: VOICE_DESC, text: VOICE_SAMPLE, model_id: 'eleven_multilingual_ttv_v2', guidance_scale: 5, loudness: 0.4 }) });
  const previews = d.previews ?? [];
  if (!previews.length) throw new Error('no voice previews');
  // keep every preview on disk so the pick can be heard; take the first (lowest-variance) one
  previews.forEach((p, i) => writeFileSync(join(RAWD, `voice-preview-${i}.mp3`), Buffer.from(p.audio_base_64, 'base64')));
  const pick = previews[0];
  const v = await fetchJson(`${EL}/text-to-voice`, { method: 'POST', headers: EH(), body: JSON.stringify({ voice_name: 'Iron Room Narrator (designed)', voice_description: VOICE_DESC, generated_voice_id: pick.generated_voice_id }) });
  record('co-voice', { tool: 'ElevenLabs voice design', description: VOICE_DESC, voiceId: v.voice_id, previews: previews.length });
  console.log('voice designed', previews.length, 'previews');
}

async function lines() {
  const voiceId = manifest().generated['co-voice']?.voiceId;
  if (!voiceId) throw new Error('run voice first');
  const L = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'narrator.json'), 'utf8'));
  const dir = ensureDir(join(OUT, 'vo'));
  let n = 0;
  for (const [group, list] of Object.entries(L)) {
    if (group.startsWith('_')) continue;
    for (let i = 0; i < list.length; i++) {
      const dst = join(dir, `${group}-${i}.mp3`);
      if (existsSync(dst)) continue;
      const buf = await elAudio(`/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
        text: list[i], model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.62, similarity_boost: 0.8, style: 0.12, use_speaker_boost: true, speed: 0.92 },
      });
      const raw = join(RAWD, `vo-${group}-${i}.mp3`);
      writeFileSync(raw, buf);
      master(raw, dst, { lufs: -17, hp: 70, rate: '64k' });
      n++;
    }
  }
  logCost({ service: 'ElevenLabs', asset: 'co-narrator-lines', model: 'TTS multilingual v2', take: 1, cost: `${n} lines` });
  record('co-lines', { tool: 'ElevenLabs TTS', voice: 'co-voice', count: n });
  console.log('lines', n);
}

const SFX = {
  drone: { text: 'Deep, cold cinematic synth drone, a slowly evolving sub-bass hum with a faint metallic shimmer high above, dark, still and ominous, seamless loop', dur: 10, loop: true, lufs: -22 },
  tick: { text: 'A single tick of an expensive mechanical wristwatch, crisp tiny click, close-mic, dry', dur: 0.5, lufs: -24 },
  heart: { text: 'A single slow human heartbeat, deep muffled double thump, cinematic, dry, no music', dur: 1.2, lufs: -20 },
  rise: { text: 'Cold dark synth riser swelling with tension and a faint reversed metallic shimmer, cinematic, ends abruptly', dur: 3, lufs: -22 },
  hit: { text: 'Massive cinematic impact hit, deep sub boom with a bright steel ring on top, a dark trailer slam, single hit with a long tail', dur: 2.6, lufs: -15 },
  slash: { text: 'A sharp steel blade slicing through the air, a fast metallic swish ending in a bright ringing shing', dur: 0.9, lufs: -18 },
  click: { text: 'A heavy precise mechanical switch click, solid expensive metal, dry close-up, single click', dur: 0.5, lufs: -20 },
  strike: { text: 'A razor-sharp blade drawn fast across thick card stock, one short crisp scrape', dur: 0.5, lufs: -21 },
  low: { text: 'A single low muffled cinematic boom, deep sub hit with a short dark decay', dur: 1.5, lufs: -17 },
  wipe: { text: 'A very short dry swish of a sheet of heavy paper cut through the air, fast, subtle', dur: 0.5, lufs: -26 },
};
async function sfx() {
  const dir = ensureDir(join(OUT, 'sfx'));
  for (const [id, j] of Object.entries(SFX)) {
    const dst = join(dir, `${id}.mp3`);
    if (existsSync(dst)) continue;
    const buf = await elAudio('/sound-generation?output_format=mp3_44100_128', { text: j.text, duration_seconds: j.dur, prompt_influence: 0.6, model_id: 'eleven_text_to_sound_v2', ...(j.loop ? { loop: true } : {}) });
    const raw = join(RAWD, `sfx-${id}.mp3`);
    writeFileSync(raw, buf);
    master(raw, dst, { lufs: j.lufs, loop: j.loop });
    logCost({ service: 'ElevenLabs', asset: `co-sfx-${id}`, model: 'sound-generation v2', take: 1, cost: `${Math.ceil(j.dur * 40)} credits (est.)` });
    console.log('sfx', id, kb(dst));
  }
  record('co-sfx', { tool: 'ElevenLabs sound effects', ids: Object.keys(SFX) });
}

const MUSIC = 'An original, instrumental dark 1980s analog synth bed at 72 bpm. A cold, minimal arpeggio on a detuned polysynth, a slow sustained pad underneath, sparse drum-machine rimshots, a deep sub-bass pulse. Corporate night, polished and quietly menacing. No vocals. Steady from start to end so it can loop.';
async function music() {
  const dst = join(OUT, 'bed.mp3');
  if (existsSync(dst)) return console.log('skip music');
  const buf = await elAudio('/music?output_format=mp3_44100_128', { prompt: MUSIC, music_length_ms: 24000, model_id: 'music_v1', force_instrumental: true });
  const raw = join(RAWD, 'bed.mp3');
  writeFileSync(raw, buf);
  master(raw, dst, { lufs: -24, loop: true });
  logCost({ service: 'ElevenLabs', asset: 'co-bed', model: 'music v1 (24 s)', take: 1, cost: 'credits' });
  record('co-bed', { tool: 'ElevenLabs music', prompt: MUSIC, file: 'assets/coldopen/bed.mp3' });
  console.log('music', kb(dst));
}

const JOBS = { corridor, clip, bleed, blade, hdri, voice, lines, sfx, music };
const want = process.argv.slice(2);
for (const j of want[0] === 'all' ? Object.keys(JOBS) : want) {
  try { await JOBS[j](); } catch (e) { console.error(`FAIL ${j}: ${e.message}`); }
}
