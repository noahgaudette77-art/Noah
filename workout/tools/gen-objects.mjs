// Rendered objects (DESIGN.md §5): the medals, the seal, the trophy and the blade as real 3D, plus the one
// environment they are all lit by. Models come from Tripo3D, the environment from Poly Haven (CC0).
//
//   node tools/gen-objects.mjs env                 the room environment (free)
//   node tools/gen-objects.mjs medal-iron seal ... generate (paid, skipped if the glb exists) and optimise
//   node tools/gen-objects.mjs all                 env + every model
//   node tools/gen-objects.mjs optimize [id...]    re-run the optimiser on the kept raw takes (free)
//   RETAKE=<id> node tools/gen-objects.mjs         one more paid take of one model (3 at most)
//
// Output: public/assets/objects/<id>.glb (draco, 1k WebP textures, < 450 KB, face +Z, up +Y, largest side 1)
//         public/assets/objects/env-room.webp (2048x1024 equirectangular, tone-mapped)
//         tools/.raw/objects/* (originals and the float environment the renderer uses; not shipped)
// Keys are read from the environment by name and never printed. Renders: tools/render-objects.mjs.
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ASSETS, RAW, canTake, download, ensureDir, fetchJson, key, logCost, manifest, record, sleep, takes } from './lib.mjs';

const OUT = ensureDir(join(ASSETS, 'objects'));
const RAWD = ensureDir(join(RAW, 'objects'));
const kb = (f) => `${(statSync(f).size / 1024).toFixed(0)} KB`;
const TRIPO_CAP = 250; // credits this script may spend in total (counted from the manifest)
const MAX_BYTES = 450 * 1024;

// ---------- the models ----------
const NEG = 'text, letters, numbers, logo, emblem, engraving, star, wreath, laurel, figure, face, crest, ribbon, chain, blood, blobby, melted, soft lumpy edges, low poly, cartoon, toy';
// orient: Euler XYZ in degrees applied to the raw model so the shipped glb has its face on +Z and its top on +Y.
// depth: thickness as a share of the width (the generator makes discs too thick). tint / rough / metal: material factors.
export const OBJECTS = {
  // The medals are not Tripo models. Two paid takes of medal-iron (kept in tools/.raw/objects) both came back as
  // hockey pucks with wavy, melted rims and marks on the border that read as lettering, so they were rejected.
  // A medal is a turned part: the script turns it (a lathe profile, crisp to the vertex) and makes its metal
  // (grain, lathe lines, wear, patina) procedurally. One casting, two metals. Free and deterministic.
  'medal-iron': {
    lathe: 'iron',
    rejected: [
      'A heavy round medal cast in dark iron, a thick coin 70 mm wide and 8 mm thick. A wide raised flat rim with a crisp bevelled edge surrounds a smooth, perfectly plain recessed centre field. Both faces identical and completely blank [...]',
      'A blank cast-iron medallion shaped like a large coin: a flat round disc 80 mm in diameter and only 7 mm thick. Around the edge runs a broad, flat raised border ring 9 mm wide [...] (v3.0, detailed geometry)',
    ],
  },
  'medal-brass': { lathe: 'brass' },
  seal: {
    prompt: 'A round pressed wax seal in deep blood-red sealing wax: a thick disc 50 mm wide with a soft, slightly irregular bulging outer lip where the molten wax squeezed out, and a crisp circular stamped centre made of one plain raised ring around a smooth flat blank middle. No emblem, no letter, no monogram, no figure, no pattern, no text. Glossy dark crimson wax, one colour, lying flat, single object.',
    faces: 30000, orient: [0, -90, 0], depth: 0.15, tint: [0.72, 0.5, 0.55],
  },
  trophy: {
    // take 2 (take 1 was dented, with wavy plinth edges: "rough sand-cast" was read too literally): machined
    prompt: 'A squat brutalist trophy cup machined from solid blackened steel: a short, wide, straight-sided cylindrical cup with thick walls and a flat rim, no handles, on a short thick round stem, standing on a heavy square plinth block of two stacked steps. Monolithic, blocky, architectural. Perfectly flat smooth faces, crisp chamfered edges, exact right angles, CNC-milled precision, hard-surface model. Completely plain: no engraving, no plaque, no text, no emblem, no ornament, no rivets, no dents. Smooth satin dark graphite-grey metal. Single object.',
    faces: 30000, orient: [0, 0, 0],
  },
  blade: {
    prompt: 'A long straight-edged steel blade like the knife of a guillotine paper cutter or a straight razor: a flat rectangular bar of cold brushed steel 300 mm long and 40 mm wide, one long edge ground to a perfectly straight bevelled cutting edge, a square tip, and a short plain straight handle in matte black at one end. Minimal, exact, industrial, clinical. No curve, no serrations, no guard, no text, no logo, no engraving. Hard-surface precision, sharp flat planes, single object.',
    faces: 20000, orient: [0, -90, 0],
  },
};

// ---------- Tripo3D ----------
const API = 'https://api.tripo3d.ai/v2/openapi';
const TH = () => ({ Authorization: `Bearer ${key('TRIPO_API_KEY')}`, 'content-type': 'application/json' });
const balance = async () => (await fetchJson(`${API}/user/balance`, { headers: TH() })).data.balance;
const spent = () => Object.entries(manifest().generated).filter(([k]) => k.startsWith('obj-')).reduce((s, [, v]) => s + (v.creditsTotal ?? 0), 0);
async function runTask(body) {
  const t = await fetchJson(`${API}/task`, { method: 'POST', headers: TH(), body: JSON.stringify(body) }, 1);
  const id = t.data.task_id;
  for (let i = 0; i < 240; i++) {
    await sleep(5000);
    const r = (await fetchJson(`${API}/task/${id}`, { headers: TH() })).data;
    if (r.status === 'success') return r;
    if (['failed', 'cancelled', 'unknown', 'banned', 'expired'].includes(r.status)) throw new Error(`task ${id} ${r.status}`);
  }
  throw new Error(`task ${id} timed out`);
}

async function generate(id) {
  const o = OBJECTS[id];
  const mid = `obj-${id}`;
  const final = join(OUT, `${id}.glb`);
  if (o.lathe) return medal(id);
  const retake = process.env.RETAKE === id;
  if (existsSync(final) && !retake) { console.log(`skip ${id}: exists`); return; }
  if (!canTake(mid)) return;
  const take = takes(mid) + 1;
  const before = await balance(); // free call
  const est = o.detail ? 60 : 40;
  if (spent() + est > TRIPO_CAP) throw new Error(`Tripo budget: ${spent()} credits spent of ${TRIPO_CAP}; not starting ${id}`);
  if (before < est) throw new Error('Tripo balance too low');
  let body;
  if (o.retextureOf) {
    const src = manifest().generated[`obj-${o.retextureOf}`]?.taskId;
    if (!src) throw new Error(`generate ${o.retextureOf} first`);
    body = { type: 'texture_model', original_model_task_id: src, texture: true, pbr: true, texture_quality: 'detailed', texture_prompt: { text: o.prompt } };
  } else {
    body = { type: 'text_to_model', prompt: o.prompt, negative_prompt: NEG, model_version: process.env.TRIPO_MODEL ?? 'v3.0-20250812', texture: true, pbr: true, texture_quality: 'detailed', face_limit: o.faces, ...(o.detail ? { geometry_quality: 'detailed' } : {}) };
  }
  record(mid, { takes: take, tool: `Tripo3D ${body.type}`, prompt: o.prompt, status: 'pending' });
  let r;
  try { r = await runTask(body); } catch (e) {
    const after = await balance();
    if (before - after > 0) logCost({ service: 'Tripo3D', asset: mid, model: `${body.type} (failed)`, take, cost: `${before - after} credits` });
    record(mid, { status: 'failed', creditsTotal: (manifest().generated[mid]?.creditsTotal ?? 0) + (before - after) });
    throw e;
  }
  const raw = await download(r.output.pbr_model ?? r.output.model ?? r.output.base_model, join(RAWD, `${id}-t${take}.glb`));
  if (r.output.rendered_image) await download(r.output.rendered_image, join(RAWD, `${id}-t${take}-preview.webp`));
  const after = await balance();
  const credits = before - after;
  logCost({ service: 'Tripo3D', asset: mid, model: `${body.type} (${body.model_version ?? 'retexture'}, detailed PBR texture)`, take, cost: `${credits} credits` });
  record(mid, { status: 'raw', pick: take, taskId: r.task_id, credits, creditsTotal: (manifest().generated[mid]?.creditsTotal ?? 0) + credits });
  console.log(`generated ${id} take ${take}: ${kb(raw)}, ${credits} credits (${spent()} of ${TRIPO_CAP} used)`);
  await optimize(id);
}

// ---------- gltf-transform: dedup, prune, weld, simplify, 1k WebP textures, draco ----------
async function optimize(id) {
  const mid = `obj-${id}`;
  if (OBJECTS[id]?.lathe) return medal(id);
  const pick = Number(process.env.PICK ?? manifest().generated[mid]?.pick ?? 1);
  const src = join(RAWD, `${id}-t${pick}.glb`);
  if (!existsSync(src)) { console.log(`skip optimize ${id}: no raw take`); return; }
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const F = await import('@gltf-transform/functions');
  const draco3d = (await import('draco3dgltf')).default;
  const { MeshoptSimplifier, MeshoptDecoder } = await import('meshoptimizer');
  await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule(), 'meshopt.decoder': MeshoptDecoder,
  });
  const final = join(OUT, `${id}.glb`);
  let size = 0, tris = 0;
  // step the texture quality down until the file fits the budget
  for (const q of [82, 74, 66, 58, 50]) {
    const doc = await io.read(src);
    const root = doc.getRoot();
    const scene = root.listScenes()[0];
    // two wrapper nodes: the inner one turns the raw model to face +Z / up +Y; the outer one centres it, scales
    // its largest side to 1 and (for the discs) presses its depth to a believable thickness
    const o = OBJECTS[id] ?? {};
    const turn = doc.createNode(`${id}-turn`), wrap = doc.createNode(id).addChild(turn);
    for (const c of scene.listChildren()) { scene.removeChild(c); turn.addChild(c); }
    scene.addChild(wrap);
    const [x, y, z] = (o.orient ?? [0, 0, 0]).map((d) => (d * Math.PI) / 360);
    const [cx, sx, cy, sy, cz, sz] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
    turn.setRotation([sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz]); // XYZ order
    const b = F.getBounds(scene);
    const press = [1, 1, o.depth ? o.depth / ((b.max[2] - b.min[2]) / Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1])) : 1];
    const dim = b.max.map((v, i) => (v - b.min[i]) * press[i]);
    const s = 1 / Math.max(...dim);
    wrap.setScale(press.map((p) => p * s));
    wrap.setTranslation(b.min.map((v, i) => -((v + b.max[i]) / 2) * s * press[i]));
    // the grade lives in the material factors, so the app's 3D matches the stills
    for (const m of root.listMaterials()) {
      if (o.tint) m.setBaseColorFactor([...o.tint.map((t, i) => t * m.getBaseColorFactor()[i]), 1]);
      if (o.rough != null) m.setRoughnessFactor(o.rough);
      if (o.metal != null) m.setMetallicFactor(o.metal);
    }
    await doc.transform(F.dedup(), F.prune(), F.weld());
    tris = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
    if (tris > 40000) await doc.transform(F.simplify({ simplifier: MeshoptSimplifier, ratio: 40000 / tris, error: 0.0005 }));
    await doc.transform(
      F.textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: q, effort: 6 }),
      F.prune(),
      F.draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
    );
    root.getAsset().generator = 'Tripo3D + glTF-Transform (tools/gen-objects.mjs)';
    await io.write(final, doc);
    size = statSync(final).size;
    if (size <= MAX_BYTES) break;
  }
  record(mid, { status: 'done', file: `assets/objects/${id}.glb`, bytes: size, triangles: Math.round(tris) });
  console.log(`optimised ${id}: ${kb(final)}${size > MAX_BYTES ? ' (OVER 450 KB)' : ''}`);
}

// ---------- the medals: a lathe-turned disc and its metal, made here ----------
const MR = 0.5, MT = 0.042; // radius and half thickness (the medal is 1 wide, 0.084 thick)
const M = { field: 0.372, step: 0.384, border: 0.474, dish: 0.005, recess: 0.012, chamfer: 0.02 }; // radii and depths
const UVS = 0.88, UVC = [0.5, 0.44], STRIP = [0.91, 1.0]; // the faces share one round chart; the edge is a strip that repeats 4 times
function medalMesh(seg = 256) {
  // profile runs of the front half, centre to edge: [r, z, nr, nz, t] with hard breaks between runs
  const runs = [];
  const field = [];
  for (let i = 0; i <= 14; i++) {
    const r = (M.field * i) / 14, k = (2 * M.dish * r) / (M.field * M.field), l = Math.hypot(k, 1);
    field.push([r, MT - M.recess - M.dish + M.dish * (r / M.field) ** 2, -k / l, 1 / l]);
  }
  const flat = (r0, z0, r1, z1) => { const dr = r1 - r0, dz = z1 - z0, l = Math.hypot(dr, dz); return [[r0, z0, -dz / l, dr / l], [r1, z1, -dz / l, dr / l]]; };
  runs.push(field, flat(M.field, MT - M.recess, M.step, MT), flat(M.step, MT, M.border, MT), flat(M.border, MT, MR, MT - M.chamfer), flat(MR, MT - M.chamfer, MR, 0));
  const pos = [], nor = [], uv = [], idx = [];
  for (const side of [1, -1]) {
    for (const [ri, run] of runs.entries()) {
      const base = pos.length / 3, edge = ri >= 3;
      for (const [pi, [r, z, nr, nz]] of run.entries()) for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
        pos.push(r * c, r * sn, z * side); nor.push(nr * c, nr * sn, nz * side);
        if (edge) { const t = ri === 3 ? pi * 0.35 : 0.35 + pi * 0.65; uv.push((j / seg) * 4, STRIP[0] + (side > 0 ? t : 1 - t) * 0.5 * (STRIP[1] - STRIP[0]) + (side > 0 ? 0 : 0.5 * (STRIP[1] - STRIP[0]))); }
        else uv.push(UVC[0] + side * r * c * UVS, UVC[1] - r * sn * UVS);
      }
      for (let i = 0; i < run.length - 1; i++) for (let j = 0; j < seg; j++) {
        const p = base + i * (seg + 1) + j, q = p + seg + 1;
        const tri = side > 0 ? [[p, q, p + 1], [p + 1, q, q + 1]] : [[p, p + 1, q], [p + 1, q + 1, q]];
        for (const t of tri) if (!(run[i][0] === 0 && (t.includes(p) && t.includes(p + 1)))) idx.push(...t);
      }
    }
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), uv: new Float32Array(uv), index: new Uint32Array(idx) };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const METAL = {
  iron: { field: ['#1F1E1D', '#3A3835'], border: ['#4E4B46', '#6A665F'], wear: '#A39E94', crevice: '#0F0E0D', stain: '#5A2E18', rough: { field: 0.6, border: 0.4, wear: 0.26 }, grain: 1, pits: 90, scratches: 10, stainAmt: 0.22 },
  brass: { field: ['#4A3418', '#7A5A2A'], border: ['#B4843C', '#D4A452'], wear: '#F0CC80', crevice: '#22170B', stain: '#3A2812', rough: { field: 0.5, border: 0.3, wear: 0.2 }, grain: 0.55, pits: 30, scratches: 46, stainAmt: 0.5 },
};
async function medalTextures(kind, S = 1024) {
  const P = METAL[kind];
  let seed = kind === 'iron' ? 0x1207 : 0x77a1;
  const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const h2 = (x, y, k) => { let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(k, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const vnoise = (x, y, k, per = 0) => { // value noise; per > 0 makes it repeat every per cells along x
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, w = (v) => (per ? ((v % per) + per) % per : v);
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = h2(w(xi), yi, k), b = h2(w(xi + 1), yi, k), c = h2(w(xi), yi + 1, k), d = h2(w(xi + 1), yi + 1, k);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const fbm = (x, y, k, oct, per = 0) => { let v = 0, a = 0.5, n = 0; for (let o = 0; o < oct; o++) { v += a * vnoise(x, y, k + o, per); n += a; x *= 2; y *= 2; per *= 2; a *= 0.5; } return v / n; };
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const H = new Float32Array(S * S), base = Buffer.alloc(S * S * 3), mr = Buffer.alloc(S * S * 3);
  // marks shared by height and colour: pits in the field, hairline scratches
  const pit = new Float32Array(S * S), scr = new Float32Array(S * S);
  for (let i = 0; i < P.pits; i++) {
    const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * M.field * 0.97, rad = 1.2 + rnd() * 2.6;
    const cx = (UVC[0] + rr * Math.cos(a) * UVS) * S, cy = (UVC[1] - rr * Math.sin(a) * UVS) * S;
    for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++) for (let x = Math.floor(cx - rad - 1); x <= cx + rad + 1; x++) { const d = Math.hypot(x - cx, y - cy); if (d < rad + 1) pit[y * S + x] = Math.max(pit[y * S + x], 1 - sm(rad - 1, rad + 1, d)); }
  }
  for (let i = 0; i < P.scratches; i++) {
    const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * MR * 0.95, ang = rnd() * Math.PI, len = (0.03 + rnd() * 0.16) * UVS * S, amt = 0.25 + rnd() * 0.6;
    const cx = (UVC[0] + rr * Math.cos(a) * UVS) * S, cy = (UVC[1] - rr * Math.sin(a) * UVS) * S;
    for (let t = -len / 2; t <= len / 2; t += 0.5) { const x = Math.round(cx + Math.cos(ang) * t), y = Math.round(cy + Math.sin(ang) * t); if (x > 0 && y > 0 && x < S && y < S * 0.89) scr[y * S + x] = Math.max(scr[y * S + x], amt * (1 - Math.abs(t) / (len / 2)) ** 0.5); }
  }
  const [f0, f1, b0, b1, wearC, crevC, stainC] = [P.field[0], P.field[1], P.border[0], P.border[1], P.wear, P.crevice, P.stain].map(hex);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, u = (x + 0.5) / S, v = (y + 0.5) / S;
    let fieldM, wear, crev, lines, g, low;
    if (v < 0.895) { // the round chart
      const mx = (u - UVC[0]) / UVS, my = (UVC[1] - v) / UVS, r = Math.hypot(mx, my);
      fieldM = 1 - sm(M.field - 0.004, M.field + 0.004, r);
      // bright worn metal on the two convex corners of the border, dirt in the concave corner of the field
      const br = fbm(x / 9, y / 9, 40, 3);
      wear = Math.max(Math.exp(-(((r - M.step - 0.002) / 0.0035) ** 2)), Math.exp(-(((r - M.border + 0.001) / 0.004) ** 2))) * (0.45 + 0.75 * br);
      crev = Math.exp(-(((r - M.field + 0.004) / 0.012) ** 2)) * sm(0.25, 0.75, fbm(x / 26, y / 26, 60, 4) + 0.25) * (r < M.field + 0.006 ? 1 : 0.4);
      lines = (1 - fieldM) * (0.5 + 0.5 * Math.sin(r * UVS * S * (6.283 / 3.4))) * (0.6 + 0.4 * vnoise(Math.atan2(my, mx) * 14, r * 300, 70));
      g = fbm(x / 2.2, y / 2.2, 1, 4); low = fbm(x / 70, y / 70, 20, 4);
    } else { // the edge strip: turned, with fine lines running round it
      fieldM = 0; crev = 0; const t = (v - STRIP[0]) / (STRIP[1] - STRIP[0]);
      wear = Math.exp(-(((Math.abs(t - 0.5) - 0.325) / 0.03) ** 2)) * 0.7;
      lines = 0.5 + 0.5 * Math.sin(y * (6.283 / 3.1));
      g = fbm(x / 2.2, y / 2.2, 1, 4, Math.round(S / 2.2)); low = fbm(x / 64, y / 64, 20, 3, 16);
    }
    const grain = (g - 0.5) * (fieldM * 1 + (1 - fieldM) * 0.3) * P.grain;
    H[i] = grain * 2.2 + (lines - 0.5) * 0.5 * (1 - fieldM) - pit[i] * 2.4 - scr[i] * 0.9 + (low - 0.5) * 0.8 * fieldM;
    const mixc = (a, b, t) => a.map((c, k) => c + (b[k] - c) * t);
    let col = mixc(mixc(b0, b1, Math.min(1, Math.max(0, low * 1.3 - 0.15 + (lines - 0.5) * 0.25))), mixc(f0, f1, Math.min(1, Math.max(0, low * 1.5 - 0.25 + grain * 0.5))), fieldM);
    const st = fieldM * sm(0.52, 0.8, fbm(x / 38, y / 38, 90, 4)) * P.stainAmt; // patina (brass) or a breath of rust (iron) pooled in the field
    col = mixc(col, stainC, st);
    col = mixc(col, crevC, Math.min(1, crev * 0.85 + pit[i] * 0.7));
    col = mixc(col, wearC, Math.min(1, wear * 0.8 + scr[i] * 0.5));
    let rough = P.rough.border + (P.rough.field - P.rough.border) * fieldM + (g - 0.5) * 0.14 + (lines - 0.5) * 0.08 * (1 - fieldM) + st * 0.25 + crev * 0.3;
    rough += (P.rough.wear - rough) * Math.min(1, wear * 0.85 + scr[i] * 0.4);
    for (let k = 0; k < 3; k++) base[i * 3 + k] = Math.round(Math.min(255, Math.max(0, col[k])));
    mr[i * 3] = 255; mr[i * 3 + 1] = Math.round(255 * Math.min(1, Math.max(0.08, rough))); mr[i * 3 + 2] = Math.round(255 * (1 - Math.min(0.5, crev * 0.5 + st * 0.3)));
  }
  const nrm = Buffer.alloc(S * S * 3), K = 1.5;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const xl = Math.max(0, x - 1), xr = Math.min(S - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(S - 1, y + 1);
    const nx = -(H[y * S + xr] - H[y * S + xl]) * K * 0.5, ny = (H[yd * S + x] - H[yu * S + x]) * K * 0.5, l = Math.hypot(nx, ny, 1);
    nrm[(y * S + x) * 3] = Math.round((nx / l * 0.5 + 0.5) * 255); nrm[(y * S + x) * 3 + 1] = Math.round((ny / l * 0.5 + 0.5) * 255); nrm[(y * S + x) * 3 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
  }
  const enc = (b, q) => sharp(b, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: q, effort: 6, smartSubsample: false });
  return { base, nrm, mr, enc };
}

async function medal(id) {
  const kind = OBJECTS[id].lathe, mid = `obj-${id}`, final = join(OUT, `${id}.glb`);
  const { Document, NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTTextureWebP } = await import('@gltf-transform/extensions');
  const F = await import('@gltf-transform/functions');
  const draco3d = (await import('draco3dgltf')).default;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
  const g = medalMesh(), t = await medalTextures(kind);
  let size = 0;
  for (const q of [88, 80, 72, 64, 56]) {
    const doc = new Document(); doc.createExtension(EXTTextureWebP).setRequired(true);
    const buf = doc.createBuffer();
    const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buf);
    const tex = async (name, b, qq) => doc.createTexture(name).setMimeType('image/webp').setImage(await t.enc(b, qq).toBuffer());
    const mat = doc.createMaterial(`${kind}`).setMetallicFactor(1).setRoughnessFactor(1)
      .setBaseColorTexture(await tex('base', t.base, q)).setNormalTexture(await tex('normal', t.nrm, q)).setMetallicRoughnessTexture(await tex('metalRough', t.mr, q - 8));
    const prim = doc.createPrimitive().setMaterial(mat).setIndices(acc(g.index, 'SCALAR')).setAttribute('POSITION', acc(g.position, 'VEC3')).setAttribute('NORMAL', acc(g.normal, 'VEC3')).setAttribute('TEXCOORD_0', acc(g.uv, 'VEC2'));
    doc.createScene(id).addChild(doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(prim)));
    doc.getRoot().getAsset().generator = 'tools/gen-objects.mjs (lathe mesh, procedural metal) + glTF-Transform';
    await doc.transform(F.draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 12, quantizeTexcoord: 13 }));
    await io.write(final, doc);
    size = statSync(final).size;
    if (size <= MAX_BYTES) break;
  }
  record(mid, { status: 'done', tool: 'built by tools/gen-objects.mjs: lathe-turned mesh, procedural PBR metal (no API)', file: `assets/objects/${id}.glb`, bytes: size, triangles: g.index.length / 3, cost: 'free' });
  console.log(`built ${id}: ${kb(final)}, ${g.index.length / 3} triangles`);
}

// ---------- the environment: one Poly Haven HDRI (CC0), graded to the room, with the lamp painted in ----------
const HDRI = process.env.HDRI ?? 'concrete_tunnel';
const EW = 2048, EH = 1024;
function readHdr(file) { // Radiance RGBE, new-style RLE -> linear Float32 RGB
  const buf = readFileSync(file);
  let p = 0;
  const line = () => { let s = ''; while (buf[p] !== 0x0a) s += String.fromCharCode(buf[p++]); p++; return s; };
  while (line() !== '') { /* header */ }
  const dims = line().split(' ');
  const H = Number(dims[1]), W = Number(dims[3]);
  const out = new Float32Array(W * H * 3);
  const row = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    if (buf[p] !== 2 || buf[p + 1] !== 2) throw new Error('only RLE RGBE supported');
    p += 4;
    for (let c = 0; c < 4; c++) {
      let x = 0;
      while (x < W) {
        let n = buf[p++];
        if (n > 128) { n -= 128; const v = buf[p++]; while (n--) row[(x++) * 4 + c] = v; } else { while (n--) row[(x++) * 4 + c] = buf[p++]; }
      }
    }
    for (let x = 0; x < W; x++) {
      const e = row[x * 4 + 3];
      const f = e ? Math.pow(2, e - 136) : 0;
      const o = (y * W + x) * 3;
      out[o] = row[x * 4] * f; out[o + 1] = row[x * 4 + 1] * f; out[o + 2] = row[x * 4 + 2] * f;
    }
  }
  return { W, H, data: out };
}
const norm = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
const srgb = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));
// The room's light, in the renderer's frame (camera on +Z looking at the origin, +Y up).
export const LAMP = { dir: norm([-0.28, 0.78, 0.56]), core: srgb('#FFE2BF'), glow: srgb('#FF9A2E') };
export const RIM = { dir: norm([0.8, 0.22, -0.56]) };

// Where things are in the source panorama (concrete_tunnel, 2048x1024): the wall lamp, and a framed plate under
// it that is cloned out with the brickwork beside it (nothing that could read as lettering stays in the room).
const SRC = { lamp: [1225, 330], plate: { x0: 1188, x1: 1292, y0: 372, y1: 442, from: -118 } };
const RENDER_LAMP_U = 0.71; // in the renderer the wall lamp sits behind the camera, up and to the right

async function env() {
  const dst = join(OUT, 'env-room.webp');
  const f32 = join(RAWD, 'env-room.f32');
  if (existsSync(dst) && existsSync(f32) && !process.env.FORCE) { console.log('skip env: exists (FORCE=1 to redo)'); return; }
  const UA = { 'User-Agent': 'iron-room-build/1.0' };
  const hdr = join(ensureDir(join(RAW, 'ph')), `${HDRI}_2k.hdr`);
  const info = await fetchJson(`https://api.polyhaven.com/info/${HDRI}`, { headers: UA });
  if (!existsSync(hdr)) {
    const files = await fetchJson(`https://api.polyhaven.com/files/${HDRI}`, { headers: UA });
    await download(files.hdri['2k'].hdr.url, hdr);
  }
  const { W, H, data } = readHdr(hdr);
  if (W !== EW || H !== EH) throw new Error(`expected ${EW}x${EH}, got ${W}x${H}`);
  // 0. clone the plate out (feathered)
  const P = SRC.plate, src0 = Float32Array.from(data);
  for (let y = P.y0; y < P.y1; y++) for (let x = P.x0; x < P.x1; x++) {
    const f = Math.min(1, Math.min(x - P.x0, P.x1 - 1 - x, y - P.y0, P.y1 - 1 - y) / 6);
    for (let c = 0; c < 3; c++) data[(y * W + x) * 3 + c] = src0[(y * W + x) * 3 + c] * (1 - f) + src0[(y * W + x + P.from) * 3 + c] * f;
  }
  // 1. grade: night in the sub-basement. Every colour is pulled toward a warm duotone, the ambient is crushed and
  //    the room falls to soot away from its one lamp. The practicals keep their full range.
  const EXPO = 0.5, warm = [1.0, 0.93, 0.82]; // concrete
  const dirOf = (x, y) => { const lat = (0.5 - (y + 0.5) / H) * Math.PI, lon = ((x + 0.5) / W - 0.5) * 2 * Math.PI; return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)]; }; // three.js equirect
  const lampDir = dirOf(...SRC.lamp);
  const base = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    let r = data[o] * EXPO, gg = data[o + 1] * EXPO, b = data[o + 2] * EXPO;
    const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    const k = 0.92;
    r += (l * warm[0] * 1.25 - r) * k; gg += (l * warm[1] * 1.25 - gg) * k; b += (l * warm[2] * 1.25 - b) * k;
    b = Math.min(b, gg * 0.9); // nothing cooler than concrete
    const d = dirOf(x, y);
    const a = Math.acos(Math.max(-1, Math.min(1, d[0] * lampDir[0] + d[1] * lampDir[1] + d[2] * lampDir[2]))) * (180 / Math.PI);
    const c = Math.pow(Math.min(l, 1) + 1e-4, 0.5) * (0.07 + 0.93 * Math.exp(-((a / 58) ** 2)));
    base[o] = r * c; base[o + 1] = gg * c; base[o + 2] = b * c;
  }
  const roll = (u) => { // a copy turned about the vertical axis so the wall lamp lands at u
    const shift = Math.round(SRC.lamp[0] - u * W), out = new Float32Array(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (y * W + ((x + shift + 2 * W) % W)) * 3, o = (y * W + x) * 3; out[o] = base[s]; out[o + 1] = base[s + 1]; out[o + 2] = base[s + 2]; }
    return out;
  };
  // 2. the renderer's copy: the key lamp (a soft amber disc above and in front, where the DirectionalLight is) and a
  //    faint cold strip behind are painted in as light sources, so metal reflects them
  const g = roll(RENDER_LAMP_U);
  const rl = Math.atan2(RIM.dir[2], RIM.dir[0]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = dirOf(x, y), o = (y * W + x) * 3;
    const a = Math.acos(Math.min(1, d[0] * LAMP.dir[0] + d[1] * LAMP.dir[1] + d[2] * LAMP.dir[2])) * (180 / Math.PI);
    const t = 1 - Math.min(1, Math.max(0, (a - 9) / 5)); // a 9 degree disc with a soft edge
    const halo = Math.exp(-(a * a) / (2 * 16 * 16));
    for (let c = 0; c < 3; c++) g[o + c] += t * t * (3 - 2 * t) * 46 * LAMP.core[c] + halo * 0.35 * LAMP.glow[c];
    const lat = Math.asin(d[1]), lon = Math.atan2(d[2], d[0]);
    let dl = Math.abs(lon - rl); if (dl > Math.PI) dl = 2 * Math.PI - dl;
    const strip = Math.exp(-(dl * dl) / (2 * 0.07 * 0.07)) * Math.exp(-((lat - 0.2) ** 2) / (2 * 0.45 * 0.45)) * 2.4;
    g[o] += strip * 0.80; g[o + 1] += strip * 0.84; g[o + 2] += strip * 0.86;
  }
  writeFileSync(f32, Buffer.from(g.buffer));
  // 3. the shipped copy: the room alone, its lamp at the centre of the image, filmic tone map, sRGB
  const ship = roll(0.5), px = Buffer.alloc(W * H * 3);
  for (let i = 0; i < ship.length; i++) {
    const v = ship[i] * 2.2;
    const t = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14); // ACES fit
    px[i] = Math.round(255 * Math.pow(Math.min(1, Math.max(0, t)), 1 / 2.2));
  }
  for (const q of [80, 72, 64, 56, 48, 40]) {
    await sharp(px, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: q, effort: 6 }).toFile(dst);
    if (statSync(dst).size < 250 * 1024) break;
  }
  record('obj-env-room', { tool: 'Poly Haven (CC0), graded', source: HDRI, name: info.name, authors: Object.keys(info.authors ?? {}), url: `https://polyhaven.com/a/${HDRI}`, license: 'CC0', file: 'assets/objects/env-room.webp', bytes: statSync(dst).size, cost: 'free' });
  console.log(`env ${HDRI}: ${kb(dst)} (+ ${kb(f32)} float copy with the key lamp for the renderer)`);
}

if (process.argv[1].endsWith('gen-objects.mjs')) {
  const args = process.argv.slice(2);
  const ids = Object.keys(OBJECTS);
  const run = async (name, fn) => { try { await fn(); } catch (e) { console.error(`FAIL ${name}: ${e.message}`); process.exitCode = 1; } };
  if (process.env.RETAKE) await run(process.env.RETAKE, () => generate(process.env.RETAKE));
  else if (args[0] === 'optimize') for (const id of args.length > 1 ? args.slice(1) : ids) await run(id, () => optimize(id));
  else for (const a of args[0] === 'all' ? ['env', ...ids] : args) {
    if (a === 'env') await run('env', env);
    else if (OBJECTS[a]) await run(a, () => generate(a));
    else console.error(`unknown: ${a}`);
  }
}
