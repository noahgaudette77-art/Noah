// fal.ai: the Lifter reference, 4 target-physique posters, 3 video stills, 3 Kling loops (ASSETS.md §C).
// Usage: node tools/gen-fal.mjs ref | posters | stills | loops | <asset-id>
//        RETAKE=<asset-id> node tools/gen-fal.mjs <asset-id>   (one more take, max 3)
// Cost of every call is measured from the account balance before/after and logged to COSTS.md.
// Stops before the running fal total would pass $20.
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ASSETS, RAW, canTake, download, ensureDir, falBudget, fetchJson, key, logCost, manifest, record, sleep, takes } from './lib.mjs';

const H = { Authorization: `Key ${key('FAL_KEY')}`, 'content-type': 'application/json' };
const balance = async () => Number(await (await fetch('https://rest.alpha.fal.ai/billing/user_balance', { headers: H })).text());

const NO_TEXT = 'No text, no letters, no numbers, no logos.';
const REF = 'A 1970s gym poster illustration of an original fictional man in his early 30s, short 1970s-cut dark brown hair, light stubble, square jaw, athletic build, standing in a relaxed three-quarter pose, shown from head to mid-thigh, plain dark training shorts, no shirt. Halftone duotone print in rust orange and black ink on aged cream paper, coarse visible halftone dots, slight ink misregistration, paper fibres and soft creases, dramatic hard side light from the left with deep shadow on the right, plain paper background with wide margins. No text, no letters, no numbers, no logos, no border, no watermark. Not a real person, not a celebrity.';
const POSTER = (phys) => `Same man as the reference image: keep his exact face, hair, skin tone, age and identity, same pose, framing, side light and the same halftone duotone print style in rust orange and black on aged cream paper. Change only his physique to ${phys} Natural and believable. ${NO_TEXT}`;
const STILL = (action) => `A cinematic 16mm film still of the same man as the reference image (same face, hair and build, about 20% body fat), photographed for real, in a dim 1970s underground gym with exposed brick and a black pendant lamp casting a warm tungsten light cone. ${action} Medium shot from the side, shallow depth of field, heavy film grain, faded warm tones, halation around the lamp. Vertical 9:16. No text, no signage, no logos.`;
const LOOP_NEG = 'text, watermark, logo, morphing face, extra fingers, distortion, fast motion, camera shake, cuts';

export const JOBS = {
  'lifter-ref': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: REF, aspect_ratio: '2:3', resolution: '1K', output_format: 'png' } },
  'poster-24': { kind: 'edit', est: 0.15, prompt: POSTER('about 24% body fat: solid and broad, soft midsection with no visible abs, thick waist, rounded chest and shoulders.'), ar: '2:3' },
  'poster-19': { kind: 'edit', est: 0.15, prompt: POSTER('about 19% body fat: a visibly leaner waist, a faint outline of the upper abs, more shape in the shoulders and arms.'), ar: '2:3' },
  'poster-15': { kind: 'edit', est: 0.15, prompt: POSTER('about 15% body fat: lean and athletic, upper abs and obliques visible, defined shoulders and arms, faint veins on the forearms.'), ar: '2:3' },
  'poster-12': { kind: 'edit', est: 0.15, prompt: POSTER('about 12% body fat: lean and muscular, a clear six-pack, defined chest and shoulders, athletic and natural, not a bodybuilder, not extreme.'), ar: '2:3' },
  'still-hero': { kind: 'edit', est: 0.15, prompt: STILL('He claps chalk from his hands and a cloud of chalk dust hangs in the light.'), ar: '9:16' },
  'still-rest': { kind: 'edit', est: 0.15, prompt: STILL('He sits on the end of a worn leather bench between sets, forearms on his knees, head slightly down, breathing, a towel over one shoulder, dust motes drifting in the lamp light behind him.'), ar: '9:16' },
  'still-complete': { kind: 'edit', est: 0.15, prompt: STILL('He sets a rusted hex dumbbell back on a steel rack and exhales, chalk on his hands, a slight satisfied smile, warm lamp light from above.'), ar: '9:16' },
  // input for the optional Tripo athlete (image-to-3D wants a full body, front-on, arms away from the body)
  'athlete-apose': { kind: 'edit', est: 0.15, prompt: 'The same man as the reference image (same face, hair, skin tone and build, about 20% body fat), photographed for real: full body from head to feet, standing straight and facing the camera, arms held slightly away from the body in an A-pose, plain dark training shorts, barefoot, plain light grey studio background, even soft lighting, sharp focus. No text, no logos.', ar: '2:3' },
  // 1980s gym photographs, no people (the owner's reference); stills only, no animation
  'photo80-hero': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Candid photograph of an empty 1980s bodybuilding gym, shot on 35mm Kodak film in 1986: a long wooden rack loaded with worn black hex dumbbells running along a mirrored, dark wood-panelled wall, red-painted steel benches and racks, worn hardwood floor, warm fluorescent and tungsten light, faint haze, visible film grain, faded colours, slightly underexposed, documentary feel. No people, no text, no logos, no posters, no signage.', aspect_ratio: '4:5', resolution: '1K', output_format: 'png' } },
  'photo80-rest': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Candid photograph in an empty 1980s gym, shot on 35mm film in 1986: a worn red vinyl weight bench with cracked padding next to a rack of black hex dumbbells, a towel over the end of the bench, wood-panelled wall and mirror behind, fluorescent light, film grain, faded colours. No people, no text, no logos, no posters.', aspect_ratio: '4:5', resolution: '1K', output_format: 'png' } },
  'photo80-complete': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Candid photograph at closing time in an empty 1980s gym, shot on 35mm film in 1986: two chalky black hex dumbbells resting on a worn hardwood floor in the foreground, the dumbbell rack and red benches soft in the background, half the fluorescent lights switched off, warm film grain, faded colours. No people, no text, no logos, no posters.', aspect_ratio: '4:5', resolution: '1K', output_format: 'png' } },
  'bg80-entrance': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Candid photograph of an empty 1980s bodybuilding gym, shot on 35mm Kodak film in 1986, slightly underexposed, faded warm colours, visible film grain, documentary feel, vertical frame: seen from the doorway, long wooden racks of worn black hex dumbbells run along a mirrored dark wood-panelled wall, red-painted steel benches, worn hardwood floor, fluorescent tubes, faint haze. No people, no text, no logos, no posters, no signage.', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bg80-bench': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Candid photograph of an empty 1980s bodybuilding gym, shot on 35mm Kodak film in 1986, slightly underexposed, faded warm colours, visible film grain, documentary feel, vertical frame: a row of worn red vinyl benches on steel frames with dumbbells on the floor beside them, a red squat rack, wood panelling and mirrors behind, fluorescent light. No people, no text, no logos, no posters, no signage.', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bg80-wall': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Candid photograph of an empty 1980s bodybuilding gym, shot on 35mm Kodak film in 1986, slightly underexposed, faded warm colours, visible film grain, documentary feel, vertical frame: the back wall of dark wood panelling with a red steel rack of old iron weight plates and a few kettlebells on the floor, a chalk bucket, warm tungsten light. No people, no text, no logos, no posters, no signage.', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bg80-floor': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Candid photograph of an empty 1980s bodybuilding gym, shot on 35mm Kodak film in 1986, slightly underexposed, faded warm colours, visible film grain, documentary feel, vertical frame: open worn hardwood floor with a faded red stripe painted along it, a thick climbing rope hanging from the ceiling, rubber mats stacked against the wood-panelled wall. No people, no text, no logos, no posters, no signage.', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bg80-ceiling': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Candid photograph of an empty 1980s bodybuilding gym, shot on 35mm Kodak film in 1986, slightly underexposed, faded warm colours, visible film grain, documentary feel, vertical frame: looking up at stained acoustic ceiling tiles and long rows of fluorescent tube lights, the top of the wood-panelled walls and mirrors at the edges. No people, no text, no logos, no posters, no signage.', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bgi-entrance': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an industrial loft strength gym in an old brick warehouse, warm and atmospheric, shot on 35mm film, vertical frame: seen from the entrance down the length of the loft, a long dumbbell rack along the brick wall, a leather bench in the middle, the arched windows at the far end. Exposed red-brown brick walls, black steel pipes and beams overhead, large black factory pendant lamps glowing warm, tall arched steel-framed factory windows, distressed wide oak plank floor, oxblood leather benches, worn black iron plates and dumbbells, riveted steel and wood cabinets. No people, no text, no letters, no numbers, no signs, no logos, no posters, no framed pictures (a large vintage wall clock with a plain blank face is fine).', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bgi-bench': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an industrial loft strength gym in an old brick warehouse, warm and atmospheric, shot on 35mm film, vertical frame: close on a worn oxblood leather flat bench and an adjustable bench, a rack of iron dumbbells and stacked iron plates behind them against the brick wall, a large blank-faced wall clock above. Exposed red-brown brick walls, black steel pipes and beams overhead, large black factory pendant lamps glowing warm, tall arched steel-framed factory windows, distressed wide oak plank floor, oxblood leather benches, worn black iron plates and dumbbells, riveted steel and wood cabinets. No people, no text, no letters, no numbers, no signs, no logos, no posters, no framed pictures (a large vintage wall clock with a plain blank face is fine).', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bgi-wall': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of a dark, gritty old-school strength gym, cinematic and moody, shot on 35mm film, vertical frame: a rusty steel squat rack with heavy chains hanging from the barbell, iron plates stacked beside it, directly under the caged lamp. Cracked grey concrete floor with rust stains and chalk dust, peeling paint and stained plaster walls, rusted steel and chain-link panels, a single caged industrial pendant lamp casting a hard cone of light through haze, shafts of daylight through a dusty window. No people, no text, no letters, no signs, no exit signs, no logos, no posters.', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bgi-floor': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of a dark, gritty old-school strength gym, cinematic and moody, shot on 35mm film, vertical frame: the open concrete floor of the gym in the foreground with a worn bench and a pair of iron dumbbells, hard light shafts falling across the floor from the side window. Cracked grey concrete floor with rust stains and chalk dust, peeling paint and stained plaster walls, rusted steel and chain-link panels, a single caged industrial pendant lamp casting a hard cone of light through haze, shafts of daylight through a dusty window. No people, no text, no letters, no signs, no exit signs, no logos, no posters.', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bgi-ceiling': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an industrial loft strength gym in an old brick warehouse, warm and atmospheric, shot on 35mm film, vertical frame: looking up at the black steel beams, pipes and a row of factory pendant lamps under the brick warehouse ceiling, the tops of the arched windows at the edges. Exposed red-brown brick walls, black steel pipes and beams overhead, large black factory pendant lamps glowing warm, tall arched steel-framed factory windows, distressed wide oak plank floor, oxblood leather benches, worn black iron plates and dumbbells, riveted steel and wood cabinets. No people, no text, no letters, no numbers, no signs, no logos, no posters, no framed pictures (a large vintage wall clock with a plain blank face is fine).', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'photoi-hero': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of a dark, gritty old-school strength gym, cinematic and moody, shot on 35mm film, vertical frame: a rusty squat rack with chains on the barbell standing alone under the caged pendant lamp, iron plates on the floor, worn benches at the sides, light shafts through haze. Cracked grey concrete floor with rust stains and chalk dust, peeling paint and stained plaster walls, rusted steel and chain-link panels, a single caged industrial pendant lamp casting a hard cone of light through haze, shafts of daylight through a dusty window. No people, no text, no letters, no signs, no exit signs, no logos, no posters.', aspect_ratio: '4:5', resolution: '1K', output_format: 'png' } },
  'photoi-complete': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an industrial loft strength gym in an old brick warehouse, warm and atmospheric, shot on 35mm film, vertical frame: closing time: two worn iron dumbbells resting on the oak floor in the foreground, the leather bench and plate rack soft behind them, evening light through the arched windows, only one pendant lamp still on. Exposed red-brown brick walls, black steel pipes and beams overhead, large black factory pendant lamps glowing warm, tall arched steel-framed factory windows, distressed wide oak plank floor, oxblood leather benches, worn black iron plates and dumbbells, riveted steel and wood cabinets. No people, no text, no letters, no numbers, no signs, no logos, no posters, no framed pictures (a large vintage wall clock with a plain blank face is fine).', aspect_ratio: '4:5', resolution: '1K', output_format: 'png' } },
  'photo70-hero': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an empty 1970s training gym, shot on 35mm film in 1976: a wooden rack of worn iron dumbbells along the wall, oxblood leather benches on chrome frames, a heavy leather punching bag hanging in warm lamplight, late afternoon sun through tall windows. Warm cream plaster walls with oak wainscoting, worn honey-coloured oak plank floor, black enamel pendant lamps with brass fittings, accents of burnt orange, harvest gold, oxblood leather and teal, rich warm Kodachrome colours, soft film grain. No people, no text, no letters, no logos, no signage (any framed art is abstract colour blocks only).', aspect_ratio: '4:5', resolution: '1K', output_format: 'png' } },
  'photo70-complete': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph at closing time in an empty 1970s training gym, shot on 35mm film in 1976: two worn iron dumbbells resting on the oak floor in the foreground, an oxblood leather bench and the dumbbell rack soft in the background, only one pendant lamp still glowing, golden evening light. Warm cream plaster walls with oak wainscoting, worn honey-coloured oak plank floor, black enamel pendant lamps with brass fittings, accents of burnt orange, harvest gold, oxblood leather and teal, rich warm Kodachrome colours, soft film grain. No people, no text, no letters, no logos, no signage (any framed art is abstract colour blocks only).', aspect_ratio: '4:5', resolution: '1K', output_format: 'png' } },
  'bg70-entrance': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an empty 1970s private training gym, warm and inviting, shot on 35mm Kodachrome film in 1976, rich warm colours, soft film grain, vertical frame: seen from the doorway down the length of the room, a wooden rack of worn iron dumbbells along the left wall, oxblood leather benches, a tall window with daylight on the right. Warm cream plaster walls with oak wainscoting, worn honey-coloured oak plank floor, black enamel pendant lamps with brass fittings casting warm pools of light, accents of burnt orange, harvest gold, oxblood leather and teal. No people, no text, no letters, no logos, no signage, no posters with writing (any framed art is abstract colour blocks only).', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bg70-bench': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an empty 1970s private training gym, warm and inviting, shot on 35mm Kodachrome film in 1976, rich warm colours, soft film grain, vertical frame: a row of oxblood leather benches on chrome frames, iron dumbbells on the floor beside them, a large mirror on the wall reflecting the warm lamps. Warm cream plaster walls with oak wainscoting, worn honey-coloured oak plank floor, black enamel pendant lamps with brass fittings casting warm pools of light, accents of burnt orange, harvest gold, oxblood leather and teal. No people, no text, no letters, no logos, no signage, no posters with writing (any framed art is abstract colour blocks only).', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bg70-wall': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an empty 1970s private training gym, warm and inviting, shot on 35mm Kodachrome film in 1976, rich warm colours, soft film grain, vertical frame: the back wall with a wooden rack of old iron weight plates and kettlebells, framed abstract art in orange, gold and teal stripes hanging above. Warm cream plaster walls with oak wainscoting, worn honey-coloured oak plank floor, black enamel pendant lamps with brass fittings casting warm pools of light, accents of burnt orange, harvest gold, oxblood leather and teal. No people, no text, no letters, no logos, no signage, no posters with writing (any framed art is abstract colour blocks only).', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bg70-floor': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an empty 1970s private training gym, warm and inviting, shot on 35mm Kodachrome film in 1976, rich warm colours, soft film grain, vertical frame: open oak floor in the centre of the room with a worn leather heavy punching bag hanging from a chain, a rolled exercise mat and a medicine ball nearby. Warm cream plaster walls with oak wainscoting, worn honey-coloured oak plank floor, black enamel pendant lamps with brass fittings casting warm pools of light, accents of burnt orange, harvest gold, oxblood leather and teal. No people, no text, no letters, no logos, no signage, no posters with writing (any framed art is abstract colour blocks only).', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'bg70-ceiling': { kind: 'image', model: 'fal-ai/nano-banana-pro', est: 0.15, input: { prompt: 'Photograph of an empty 1970s private training gym, warm and inviting, shot on 35mm Kodachrome film in 1976, rich warm colours, soft film grain, vertical frame: looking up at a warm cream ceiling with exposed black iron pipes and a row of black enamel pendant lamps glowing warm, the tops of the walls and window frames at the edges. Warm cream plaster walls with oak wainscoting, worn honey-coloured oak plank floor, black enamel pendant lamps with brass fittings casting warm pools of light, accents of burnt orange, harvest gold, oxblood leather and teal. No people, no text, no letters, no logos, no signage, no posters with writing (any framed art is abstract colour blocks only).', aspect_ratio: '9:16', resolution: '1K', output_format: 'png' } },
  'loop-hero': { kind: 'loop', from: 'still-hero', est: 0.35, prompt: '16mm film look, flickering warm tungsten lamp, dust motes drifting in the light cone, slow push-in. The man claps chalk from his hands once and rubs them together, chalk dust swirling in the light. Subtle natural motion, steady camera, no cuts.' },
  'loop-rest': { kind: 'loop', from: 'still-rest', est: 0.35, prompt: '16mm film look, flickering warm tungsten lamp, dust motes drifting, slow push-in. The man breathes slowly, shoulders rising and falling, otherwise still. Steady camera, no cuts.' },
  'loop-complete': { kind: 'loop', from: 'still-complete', est: 0.35, prompt: '16mm film look, flickering warm tungsten lamp, dust motes drifting, slow push-in. The man lets go of the dumbbell on the rack and exhales, then looks up into the light. Steady camera, no cuts.' },
};
const GROUPS = { grit: ['bgi-entrance', 'bgi-bench', 'bgi-wall', 'bgi-floor', 'bgi-ceiling', 'photoi-hero', 'photoi-complete'], photos70: ['photo70-hero', 'photo70-complete'], bg70: ['bg70-entrance', 'bg70-bench', 'bg70-wall', 'bg70-floor', 'bg70-ceiling'], bg80: ['bg80-entrance', 'bg80-bench', 'bg80-wall', 'bg80-floor', 'bg80-ceiling'], photos80: ['photo80-hero', 'photo80-rest', 'photo80-complete'], ref: ['lifter-ref'], posters: ['poster-24', 'poster-19', 'poster-15', 'poster-12'], stills: ['still-hero', 'still-rest', 'still-complete'], loops: ['loop-hero', 'loop-rest', 'loop-complete'] };

async function queue(model, input) {
  const q = await fetchJson(`https://queue.fal.run/${model}`, { method: 'POST', headers: H, body: JSON.stringify(input) });
  for (let i = 0; i < 360; i++) {
    await sleep(i < 10 ? 2000 : 5000);
    const s = await fetchJson(q.status_url, { headers: H });
    if (s.status === 'COMPLETED') return fetchJson(q.response_url, { headers: H });
    if (s.status === 'FAILED' || s.error) throw new Error(`fal ${model} failed: ${JSON.stringify(s).slice(0, 300)}`);
  }
  throw new Error('fal timed out');
}

const urlOf = (id) => manifest().generated[id]?.url;

async function one(id) {
  const job = JOBS[id];
  const out = ensureDir(join(ASSETS, 'art'));
  const done = manifest().generated[id]?.status === 'done';
  if (done && process.env.RETAKE !== id) { console.log(`skip ${id}: exists`); return; }
  if (!canTake(id)) return;
  falBudget(job.est);
  const take = takes(id) + 1;
  const before = await balance();
  let res, model, input;
  if (job.kind === 'image') { model = job.model; input = job.input; }
  else if (job.kind === 'edit') {
    const ref = urlOf('lifter-ref');
    if (!ref) throw new Error('make lifter-ref first');
    model = 'fal-ai/nano-banana-pro/edit';
    input = { prompt: job.prompt, image_urls: [ref], aspect_ratio: job.ar, resolution: '1K', output_format: 'png' };
  } else {
    const still = urlOf(job.from);
    if (!still) throw new Error(`make ${job.from} first`);
    model = 'fal-ai/kling-video/v2.5-turbo/pro/image-to-video';
    // tail = start frame: the clip returns to where it began, so it loops without a seam
    input = { prompt: job.prompt, image_url: still, tail_image_url: still, duration: '5', negative_prompt: LOOP_NEG, cfg_scale: 0.5 };
  }
  record(id, { takes: take, tool: 'fal.ai', model, prompt: job.prompt ?? job.input?.prompt, status: 'pending' });
  res = await queue(model, input);
  await sleep(3000);
  const after = await balance();
  const cost = Math.max(0, +(before - after).toFixed(3)) || job.est;
  logCost({ service: 'fal.ai', asset: id, model, take, cost });

  if (job.kind === 'loop') {
    const raw = await download(res.video.url, join(ensureDir(RAW), `${id}-t${take}.mp4`));
    const mp4 = join(out, `${id}.mp4`), webm = join(out, `${id}.webm`), poster = join(out, `${id}.webp`);
    const vf = 'scale=720:-2,fps=24';
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-an', '-vf', vf, '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', '27', '-preset', 'slow', '-movflags', '+faststart', mp4]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-an', '-vf', vf, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '40', '-row-mt', '1', webm]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vf', 'scale=720:-2', '-frames:v', '1', join(RAW, `${id}-frame.png`)]);
    await sharp(join(RAW, `${id}-frame.png`)).webp({ quality: 72 }).toFile(poster);
    record(id, { status: 'done', url: res.video.url, cost, files: [`assets/art/${id}.mp4`, `assets/art/${id}.webm`, `assets/art/${id}.webp`], bytes: { mp4: statSync(mp4).size, webm: statSync(webm).size } });
    console.log(`done ${id} $${cost} mp4 ${(statSync(mp4).size / 1024).toFixed(0)} KB`);
    return;
  }
  const img = res.images[0];
  const raw = await download(img.url, join(ensureDir(RAW), `${id}-t${take}.png`));
  const files = [];
  if (id !== 'lifter-ref') {
    const w = id.startsWith('poster') ? 900 : id.startsWith('photo80') || id.startsWith('photo70') || id.startsWith('photoi') ? 1000 : id.startsWith('bg80') || id.startsWith('bg70') || id.startsWith('bgi') ? 900 : 720;
    await sharp(raw).resize({ width: w }).webp({ quality: 80 }).toFile(join(out, `${id}.webp`));
    await sharp(raw).resize({ width: w }).avif({ quality: 52 }).toFile(join(out, `${id}.avif`));
    files.push(`assets/art/${id}.webp`, `assets/art/${id}.avif`);
  }
  record(id, { status: 'done', url: img.url, cost, files, size: `${img.width ?? '?'}x${img.height ?? '?'}` });
  console.log(`done ${id} $${cost}`);
}

const args = process.argv.slice(2);
const ids = args.flatMap((a) => GROUPS[a] ?? [a]);
for (const id of ids) {
  if (!JOBS[id]) { console.error(`unknown ${id}`); continue; }
  try { await one(id); } catch (e) { console.error(`FAIL ${id}: ${e.message}`); if (/budget/.test(e.message)) break; }
}
