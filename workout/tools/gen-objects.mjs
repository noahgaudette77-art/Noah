// Rendered objects (DESIGN.md §5): the medals, the seal, the trophy and the blade as real 3D, plus the one
// environment they are all lit by. The seal is a Tripo3D model. The medals, the trophy and the blade are made here:
// they are turned, milled and ground parts, and the Tripo takes of them (kept in tools/.raw/objects) came back with
// melted edges, so the script cuts them itself, crisp to the vertex. The environment is from Poly Haven (CC0).
//
//   node tools/gen-objects.mjs env                 the room environment (free)
//   node tools/gen-objects.mjs medal-iron seal ... build (free) or generate (paid, skipped if the glb exists) and optimise
//   node tools/gen-objects.mjs all                 env + every model
//   node tools/gen-objects.mjs optimize [id...]    re-run the optimiser on the kept raw takes (free)
//   RETAKE=<id> node tools/gen-objects.mjs         one more paid take of one Tripo model (3 at most)
//
// Output: public/assets/objects/<id>.glb (draco, WebP textures of 1k at most, < 450 KB, face +Z, up +Y, largest side 1)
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
  // The trophy is not a Tripo model either. Two paid takes (kept in tools/.raw/objects) came back dented, with
  // wavy plinth edges and a lumpy rim: fine as a relic, wrong for a machined part. It is a turned cup on a milled
  // plinth, so the script turns and mills it (trophy() below). Free and deterministic.
  trophy: {
    build: 'trophy',
    rejected: [
      'A squat brutalist trophy cup, rough sand-cast dark iron [...] (take 1: dented, wavy plinth edges)',
      'A squat brutalist trophy cup machined from solid blackened steel: a short, wide, straight-sided cylindrical cup with thick walls and a flat rim, no handles, on a short thick round stem, standing on a heavy square plinth block of two stacked steps. [...] CNC-milled precision, hard-surface model. (take 2: cleaner, edges still melted)',
    ],
  },
  // Nor is the blade. The one paid take (kept in tools/.raw/objects) was a clean bar, but its paint was blotchy, its
  // bevel was only painted on and its handle came back beige. Every face of a blade is flat, so blade() below grinds it.
  blade: {
    build: 'blade',
    rejected: ['A long straight-edged steel blade like the knife of a guillotine paper cutter or a straight razor: a flat rectangular bar of cold brushed steel 300 mm long and 40 mm wide, one long edge ground to a perfectly straight bevelled cutting edge, a square tip, and a short plain straight handle in matte black at one end. [...] (take 1: flat blotchy paint, no real bevel, beige handle)'],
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
  if (o.build) return BUILD[o.build](id);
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
  if (OBJECTS[id]?.build) return BUILD[OBJECTS[id].build](id);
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
const CAP = 32; // corners of the cap that closes a turned face at its axis
const snap = (r, j, seg) => { // ring vertex j of seg, moved onto the CAP-gon so the ring and the cap share an outline
  const s = seg / CAP, j0 = Math.floor(j / s) * s, t = (j - j0) / s, a0 = (j0 / seg) * 2 * Math.PI, a1 = ((j0 + s) / seg) * 2 * Math.PI;
  return [r * (Math.cos(a0) * (1 - t) + Math.cos(a1) * t), r * (Math.sin(a0) * (1 - t) + Math.sin(a1) * t)];
};
const zigzag = (m, base) => { for (let k = 0; k < CAP / 2 - 1; k++) { tri(m, base + k, base + k + 1, base + CAP - 1 - k); tri(m, base + k + 1, base + CAP - 2 - k, base + CAP - 1 - k); } };
const MR = 0.5, MT = 0.042; // radius and half thickness (the medal is 1 wide, 0.084 thick)
// radii and depths: a plain, very slightly domed field (it takes the lamp as a gradient), a bevelled wall up to the border, one fine groove turned into the border,
// a chamfer down to the edge. The field stays blank: the app sets the record figure there in type.
const M = { field: 0.356, step: 0.382, g0: 0.399, g1: 0.405, g2: 0.411, border: 0.470, dome: 0.008, recess: 0.012, groove: 0.006, chamfer: 0.022 };
const UVS = 0.88, UVC = [0.5, 0.44], STRIP = [0.91, 1.0]; // the faces share one round chart; the edge is a strip that repeats 4 times
function medalMesh(seg = 256) {
  // profile runs of the front half, centre to edge: [r, z, nr, nz] with hard breaks between runs
  const runs = [];
  const field = [];
  for (let i = 4; i <= 14; i++) { // from the fourth ring out: the centre is capped below, not fanned
    const r = (M.field * i) / 14, k = (2 * M.dome * r) / (M.field * M.field), l = Math.hypot(k, 1);
    field.push([r, MT - M.recess - M.dome * (r / M.field) ** 2, k / l, 1 / l]);
  }
  const flat = (r0, z0, r1, z1) => { const dr = r1 - r0, dz = z1 - z0, l = Math.hypot(dr, dz); return [[r0, z0, -dz / l, dr / l], [r1, z1, -dz / l, dr / l]]; };
  runs.push(field, flat(M.field, MT - M.recess - M.dome, M.step, MT), flat(M.step, MT, M.g0, MT), flat(M.g0, MT, M.g1, MT - M.groove), flat(M.g1, MT - M.groove, M.g2, MT),
    flat(M.g2, MT, M.border, MT), flat(M.border, MT, MR, MT - M.chamfer), flat(MR, MT - M.chamfer, MR, 0));
  const pos = [], nor = [], uv = [], idx = [], E = runs.length - 2; // the last two runs are the edge
  for (const side of [1, -1]) {
    for (const [ri, run] of runs.entries()) {
      const base = pos.length / 3, edge = ri >= E;
      for (const [pi, [r, z, nr, nz]] of run.entries()) for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
        const [x, y] = ri === 0 && pi === 0 ? snap(r, j, seg) : [r * c, r * sn]; // the innermost ring sits on the cap's outline
        pos.push(x, y, z * side); nor.push(nr * c, nr * sn, nz * side);
        if (edge) { const t = ri === E ? pi * 0.35 : 0.35 + pi * 0.65; uv.push((j / seg) * 4, STRIP[0] + (side > 0 ? t : 1 - t) * 0.5 * (STRIP[1] - STRIP[0]) + (side > 0 ? 0 : 0.5 * (STRIP[1] - STRIP[0]))); }
        else uv.push(UVC[0] + side * x * UVS, UVC[1] - y * UVS);
      }
      for (let i = 0; i < run.length - 1; i++) for (let j = 0; j < seg; j++) {
        const p = base + i * (seg + 1) + j, q = p + seg + 1;
        const tri = side > 0 ? [[p, q, p + 1], [p + 1, q, q + 1]] : [[p, p + 1, q], [p + 1, q + 1, q]];
        idx.push(...tri[0], ...tri[1]);
      }
    }
    // the centre: a cap of a few wide triangles (flat to within a hair; its normals still follow the dome). A fan of
    // 256 slivers meeting at one point is thinner than a pixel there, and the renderer's per-pixel tangent frame (normal map, anisotropy) breaks up into a star.
    const [r1, z1, nr1, nz1] = field[0], cb = pos.length / 3;
    for (let k = 0; k < CAP; k++) {
      const a = (k / CAP) * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
      pos.push(r1 * c, r1 * sn, z1 * side); nor.push(nr1 * c, nr1 * sn, nz1 * side); uv.push(UVC[0] + side * r1 * c * UVS, UVC[1] - r1 * sn * UVS);
    }
    zigzag({ pos, nor, idx }, cb);
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), uv: new Float32Array(uv), index: new Uint32Array(idx) };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// Struck metal, not sand-cast: a satin field, a turned and polished border, bright wear on every corner, a little
// dirt where a cloth cannot reach. Marks are few and small; the field carries no pattern.
const METAL = {
  iron: { field: ['#2A2B2D', '#343537'], border: ['#585A5E', '#686A6E'], wear: '#B4B8BC', crevice: '#141312', stain: '#4A2A18', rough: { field: 0.36, border: 0.24, wear: 0.16 }, grain: 1, pits: 8, scratches: 6, stainAmt: 0.03 },
  brass: { field: ['#7A5622', '#8C662A'], border: ['#C2944A', '#D6A858'], wear: '#F6D488', crevice: '#2A1B0C', stain: '#5A3A16', rough: { field: 0.3, border: 0.18, wear: 0.12 }, grain: 0.8, pits: 4, scratches: 9, stainAmt: 0.1 },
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
  const gs = (x, w) => Math.exp(-((x / w) ** 2));
  const H = new Float32Array(S * S), base = Buffer.alloc(S * S * 3), mr = Buffer.alloc(S * S * 3), an = Buffer.alloc(S * S * 3);
  // marks shared by height and colour: a few pits in the field, a few hairline scratches
  const pit = new Float32Array(S * S), scr = new Float32Array(S * S);
  for (let i = 0; i < P.pits; i++) {
    const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * M.field * 0.95, rad = 0.8 + rnd() * 1.2;
    const cx = (UVC[0] + rr * Math.cos(a) * UVS) * S, cy = (UVC[1] - rr * Math.sin(a) * UVS) * S;
    for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++) for (let x = Math.floor(cx - rad - 1); x <= cx + rad + 1; x++) { const d = Math.hypot(x - cx, y - cy); if (d < rad + 1) pit[y * S + x] = Math.max(pit[y * S + x], 1 - sm(rad - 1, rad + 1, d)); }
  }
  for (let i = 0; i < P.scratches; i++) {
    const a = rnd() * 6.283, rr = M.step + rnd() * (MR * 0.93 - M.step), ang = rnd() * Math.PI, len = (0.02 + rnd() * 0.07) * UVS * S, amt = 0.15 + rnd() * 0.3; // on the border only: the field stays clean for type
    const cx = (UVC[0] + rr * Math.cos(a) * UVS) * S, cy = (UVC[1] - rr * Math.sin(a) * UVS) * S;
    for (let t = -len / 2; t <= len / 2; t += 0.5) { const x = Math.round(cx + Math.cos(ang) * t), y = Math.round(cy + Math.sin(ang) * t); if (x > 0 && y > 0 && x < S && y < S * 0.89) scr[y * S + x] = Math.max(scr[y * S + x], amt * (1 - Math.abs(t) / (len / 2)) ** 0.5); }
  }
  const [f0, f1, b0, b1, wearC, crevC, stainC] = [P.field[0], P.field[1], P.border[0], P.border[1], P.wear, P.crevice, P.stain].map(hex);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, u = (x + 0.5) / S, v = (y + 0.5) / S;
    let fieldM, wear, crev, lines, g, low, st = 0, ad = [0, 1], as = 0.3; // ad, as: the direction the highlight stretches (across the tool marks, in u, v) and how far
    if (v < 0.895) { // the round chart
      const mx = (u - UVC[0]) / UVS, my = (UVC[1] - v) / UVS, r = Math.hypot(mx, my);
      fieldM = 1 - sm(M.field - 0.003, M.field + 0.003, r);
      // bright worn metal on the convex corners, dirt in the concave ones
      const br = fbm(x / 9, y / 9, 40, 3);
      wear = Math.max(gs(r - M.step, 0.003), gs(r - M.g0, 0.002), gs(r - M.g2, 0.002), gs(r - M.border, 0.0035)) * (0.8 + 0.25 * br);
      crev = Math.max(gs(r - M.field + 0.003, 0.007) * (r < M.field + 0.004 ? 1 : 0.5) * (0.45 + 0.55 * sm(0.3, 0.7, fbm(x / 26, y / 26, 60, 4))), gs(r - M.g1, 0.0025) * 0.8);
      const flatB = sm(M.step, M.step + 0.004, r) * (1 - sm(M.border - 0.004, M.border, r)); // the turned top of the border
      lines = flatB * (0.5 + 0.5 * Math.sin(r * UVS * S * (6.283 / 4.5))) * (0.7 + 0.3 * vnoise(Math.atan2(my, mx) * 14, r * 300, 70));
      g = 0.6 * vnoise(x / 1.3, y / 1.3, 1) + 0.4 * vnoise(x / 2.9, y / 2.9, 2); low = fbm(x / 110, y / 110, 20, 2);
      as = Math.max(flatB * 0.85, sm(M.field, M.field + 0.004, r) * 0.2); ad = r > M.field - 0.02 ? [mx / r, -my / r] : [1, 0]; // radial where it shows; never a field that averages to nothing
      st = fieldM * sm(0.82, 1.0, r / M.field) * sm(0.4, 0.75, fbm(x / 30, y / 30, 90, 4)) * P.stainAmt * 4; // pooled against the wall only
    } else { // the edge strip: turned, with fine lines running round it
      fieldM = 0; crev = 0; const t = (v - STRIP[0]) / (STRIP[1] - STRIP[0]);
      wear = gs(Math.abs(t - 0.5) - 0.325, 0.03) * 0.7;
      lines = 0.5 + 0.5 * Math.sin(y * (6.283 / 4.2));
      g = fbm(x / 2.2, y / 2.2, 1, 3, Math.round(S / 2.2)); low = fbm(x / 64, y / 64, 20, 3, 16);
    }
    const grain = (g - 0.5) * (fieldM * 1 + (1 - fieldM) * 0.25) * P.grain;
    H[i] = grain * 0.22 + (lines - 0.5) * 0.14 * (1 - fieldM) - pit[i] * 1.4 - scr[i] * 0.5 + (low - 0.5) * 0.06 * fieldM;
    const mixc = (a, b, t) => a.map((c, k) => c + (b[k] - c) * t);
    let col = mixc(mixc(b0, b1, Math.min(1, Math.max(0, low * 0.9 + 0.05 + (lines - 0.5) * 0.12))), mixc(f0, f1, Math.min(1, Math.max(0, low * 0.8 + 0.1 + grain * 0.25))), fieldM);
    col = mixc(col, stainC, Math.min(1, st));
    col = mixc(col, crevC, Math.min(1, crev * 0.8 + pit[i] * 0.6));
    col = mixc(col, wearC, Math.min(1, wear * 0.85 + scr[i] * 0.5));
    let rough = P.rough.border + (P.rough.field - P.rough.border) * fieldM + (g - 0.5) * 0.07 + (lines - 0.5) * 0.05 * (1 - fieldM) + st * 0.2 + crev * 0.3;
    rough += (P.rough.wear - rough) * Math.min(1, wear * 0.85 + scr[i] * 0.4);
    for (let k = 0; k < 3; k++) base[i * 3 + k] = Math.round(Math.min(255, Math.max(0, col[k])));
    an[i * 3] = Math.round((ad[0] * 0.5 + 0.5) * 255); an[i * 3 + 1] = Math.round((ad[1] * 0.5 + 0.5) * 255); an[i * 3 + 2] = Math.round(255 * as * (1 - Math.min(1, pit[i] + scr[i])));
    mr[i * 3] = 255; mr[i * 3 + 1] = Math.round(255 * Math.min(1, Math.max(0.08, rough))); mr[i * 3 + 2] = Math.round(255 * (1 - Math.min(0.5, crev * 0.5 + st * 0.3)));
  }
  const nrm = Buffer.alloc(S * S * 3), K = 1.5;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const xl = Math.max(0, x - 1), xr = Math.min(S - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(S - 1, y + 1);
    const nx = -(H[y * S + xr] - H[y * S + xl]) * K * 0.5, ny = (H[yd * S + x] - H[yu * S + x]) * K * 0.5, l = Math.hypot(nx, ny, 1);
    nrm[(y * S + x) * 3] = Math.round((nx / l * 0.5 + 0.5) * 255); nrm[(y * S + x) * 3 + 1] = Math.round((ny / l * 0.5 + 0.5) * 255); nrm[(y * S + x) * 3 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
  }
  const enc = (b, q, size = S) => sharp(b, { raw: { width: S, height: S, channels: 3 } }).resize(size, size).webp({ quality: q, effort: 6, smartSubsample: false });
  return { base, nrm, mr, an, enc };
}

async function medal(id) {
  const kind = OBJECTS[id].lathe, mid = `obj-${id}`, final = join(OUT, `${id}.glb`);
  const { Document, NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTTextureWebP, KHRMaterialsAnisotropy } = await import('@gltf-transform/extensions');
  const F = await import('@gltf-transform/functions');
  const draco3d = (await import('draco3dgltf')).default;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
  const g = medalMesh(), t = await medalTextures(kind);
  let size = 0;
  for (const q of [88, 80, 72, 64, 56]) {
    const doc = new Document(); doc.createExtension(EXTTextureWebP).setRequired(true);
    const buf = doc.createBuffer();
    const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buf);
    const tex = async (name, b, qq, size) => doc.createTexture(name).setMimeType('image/webp').setImage(await t.enc(b, qq, size).toBuffer());
    const mat = doc.createMaterial(`${kind}`).setMetallicFactor(1).setRoughnessFactor(1)
      .setBaseColorTexture(await tex('base', t.base, q)).setNormalTexture(await tex('normal', t.nrm, q)).setMetallicRoughnessTexture(await tex('metalRough', t.mr, q - 8));
    // turned metal: the highlight runs across the tool marks (KHR_materials_anisotropy; the app's 3D reads it too)
    mat.setExtension('KHR_materials_anisotropy', doc.createExtension(KHRMaterialsAnisotropy).createAnisotropy().setAnisotropyStrength(1)
      .setAnisotropyTexture(doc.createTexture('anisotropy').setMimeType('image/webp').setImage(await sharp(t.an, { raw: { width: 1024, height: 1024, channels: 3 } }).resize(256, 256).webp({ lossless: true, effort: 6 }).toBuffer()))); // lossless: it is a direction field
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

// ---------- hard-surface parts made here: shared mesh helpers ----------
const mk = () => ({ pos: [], nor: [], uv: [], idx: [] });
const pack = (m) => ({ position: new Float32Array(m.pos), normal: new Float32Array(m.nor), uv: new Float32Array(m.uv), index: new Uint32Array(m.idx) });
function tri(m, a, b, c3) { // wind each triangle to agree with its vertex normals; drop slivers
  const v = (i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], [A, B, C] = [v(a), v(b), v(c3)];
  const e1 = B.map((x, i) => x - A[i]), e2 = C.map((x, i) => x - A[i]);
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  if (Math.hypot(...n) < 1e-10) return;
  const d = n[0] * m.nor[a * 3] + n[1] * m.nor[a * 3 + 1] + n[2] * m.nor[a * 3 + 2];
  m.idx.push(...(d >= 0 ? [a, b, c3] : [a, c3, b]));
}
/** One flat convex polygon with its own vertices (a hard edge all round). out: a point the face looks away from. */
function face(m, pts, out, uvOf = (q) => [q[0] + q[1] * 0.5, q[2] + q[1] * 0.5]) {
  const base = m.pos.length / 3, [A, B, C] = pts;
  const e1 = B.map((x, i) => x - A[i]), e2 = C.map((x, i) => x - A[i]);
  let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...n); n = n.map((x) => x / l);
  const ctr = pts.reduce((s2, q) => s2.map((x, i) => x + q[i] / pts.length), [0, 0, 0]);
  if (n[0] * (ctr[0] - out[0]) + n[1] * (ctr[1] - out[1]) + n[2] * (ctr[2] - out[2]) < 0) n = n.map((x) => -x);
  for (const q of pts) { m.pos.push(...q); m.nor.push(...n); m.uv.push(...uvOf(q)); }
  for (let i = 1; i < pts.length - 1; i++) tri(m, base, base + i, base + i + 1);
}
/** Grind lines: a tiny tileable strip (lines run along v) as a normal map and a roughness map. */
async function grindTextures(S = 512, T = 4) {
  const hsh = (i, k) => { let n = Math.imul(i | 0, 374761393) ^ Math.imul(k, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const h = new Float32Array(S);
  for (let x = 0; x < S; x++) {
    let v = 0, w = 0;
    for (const [o, a] of [[16, 0.5], [48, 0.6], [128, 0.8], [256, 1], [512, 0.7]].entries()) { // [cells per tile, weight]
      const t = (x / S) * a[0], i = Math.floor(t), f = t - i, sm = f * f * (3 - 2 * f);
      v += a[1] * (hsh(i % a[0], o) * (1 - sm) + hsh((i + 1) % a[0], o) * sm); w += a[1];
    }
    h[x] = v / w;
  }
  const nrm = Buffer.alloc(S * T * 3), mr = Buffer.alloc(S * T * 3);
  for (let y = 0; y < T; y++) for (let x = 0; x < S; x++) {
    const nx = -(h[(x + 1) % S] - h[(x + S - 1) % S]) * 1.6, l = Math.hypot(nx, 1), o = (y * S + x) * 3;
    nrm[o] = Math.round((nx / l * 0.5 + 0.5) * 255); nrm[o + 1] = 128; nrm[o + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
    mr[o] = 255; mr[o + 1] = Math.round(255 * Math.min(1, Math.max(0.3, 0.8 + (h[x] - 0.5) * 0.5))); mr[o + 2] = 255;
  }
  const enc = (b) => sharp(b, { raw: { width: S, height: T, channels: 3 } }).webp({ lossless: true, effort: 6 }).toBuffer();
  return { normal: await enc(nrm), metalRough: await enc(mr) };
}
/** Write parts { name: mesh } as one draco glb with plain PBR factors; grind: true adds the grind-line strip. */
async function writeParts(id, parts, materials, note) {
  const mid = `obj-${id}`, final = join(OUT, `${id}.glb`);
  const { Document, NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS, EXTTextureWebP, KHRMaterialsAnisotropy } = await import('@gltf-transform/extensions');
  const F = await import('@gltf-transform/functions');
  const draco3d = (await import('draco3dgltf')).default;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
  const doc = new Document(), buf = doc.createBuffer();
  let grind = null;
  const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buf);
  const mats = {};
  for (const [name, o] of Object.entries(materials)) { // aniso: [strength, rotation]: the highlight stretches across the tool marks
    mats[name] = doc.createMaterial(name).setBaseColorFactor([...srgb(o.color), 1]).setMetallicFactor(1).setRoughnessFactor(o.rough);
    if (o.grind) {
      if (!grind) { doc.createExtension(EXTTextureWebP).setRequired(true); const g = await grindTextures(); grind = { n: doc.createTexture('grind-normal').setMimeType('image/webp').setImage(g.normal), mr: doc.createTexture('grind-metalRough').setMimeType('image/webp').setImage(g.metalRough) }; }
      mats[name].setNormalTexture(grind.n).setNormalScale(o.grind).setMetallicRoughnessTexture(grind.mr);
    }
    if (o.aniso) mats[name].setExtension('KHR_materials_anisotropy', doc.createExtension(KHRMaterialsAnisotropy).createAnisotropy().setAnisotropyStrength(o.aniso[0]).setAnisotropyRotation(o.aniso[1]));
  }
  const mesh = doc.createMesh(id); let tris = 0;
  for (const [name, m] of Object.entries(parts)) {
    const g = pack(m); tris += g.index.length / 3;
    mesh.addPrimitive(doc.createPrimitive().setMaterial(mats[name]).setIndices(acc(g.index, 'SCALAR')).setAttribute('POSITION', acc(g.position, 'VEC3')).setAttribute('NORMAL', acc(g.normal, 'VEC3')).setAttribute('TEXCOORD_0', acc(g.uv, 'VEC2')));
  }
  doc.createScene(id).addChild(doc.createNode(id).setMesh(mesh));
  doc.getRoot().getAsset().generator = 'tools/gen-objects.mjs (hard-surface mesh, plain PBR metal) + glTF-Transform';
  await doc.transform(F.draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 12, quantizeTexcoord: 12 }));
  await io.write(final, doc);
  record(mid, { status: 'done', tool: `built by tools/gen-objects.mjs: ${note} (no API)`, file: `assets/objects/${id}.glb`, bytes: statSync(final).size, triangles: tris });
  console.log(`built ${id}: ${kb(final)}, ${tris} triangles`);
}

// ---------- the trophy: a turned cup and stem on a milled, two-step plinth ----------
function trophyMesh(seg = 160) {
  const y0 = 0.22, y1 = 0.32, y2 = 0.82, c = 0.007, K = 1 / 0.82, YC = 0.41, RC = 0.03; // plinth top, cup underside, rim; edge break; scale and centre; floor cap
  // the turned part: profile runs [r, y] from the foot of the stem, up the outside, over the rim and down the inside
  const P = [
    [[0.168, y0], [0.168, y0 + 0.018]], [[0.168, y0 + 0.018], [0.114, y0 + 0.038]], [[0.114, y0 + 0.038], [0.114, y1]],
    [[0.114, y1], [0.236, y1]], [[0.236, y1], [0.286, y1 + 0.05]], [[0.286, y1 + 0.05], [0.332, y2 - c]],
    [[0.332, y2 - c], [0.332 - c, y2]], [[0.332 - c, y2], [0.292 + c, y2]], [[0.292 + c, y2], [0.292, y2 - c]],
    [[0.292, y2 - c], [0.258, y1 + 0.115]], [[0.258, y1 + 0.115], [0.226, y1 + 0.085]], [[0.226, y1 + 0.085], [RC, y1 + 0.085]],
  ];
  const turned = mk(); let len = 0;
  for (const [[r0, ya], [r1, yb]] of P) {
    const dr = r1 - r0, dy = yb - ya, l = Math.hypot(dr, dy), nr = dy / l, ny = -dr / l, base = turned.pos.length / 3;
    for (const [r, y, t] of [[r0, ya, len], [r1, yb, len + l]]) for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * 2 * Math.PI, cs = Math.cos(a), sn = Math.sin(a), [x, z] = r === RC ? snap(r, j, seg) : [r * cs, r * sn];
      turned.pos.push(x * K, (y - YC) * K, z * K); turned.nor.push(nr * cs, ny, nr * sn); turned.uv.push((j / seg) * 4, t * 2);
    }
    for (let j = 0; j < seg; j++) { const p = base + j, q = p + seg + 1; tri(turned, p, q, p + 1); tri(turned, p + 1, q, q + 1); }
    len += l;
  }
  const cb = turned.pos.length / 3; // the floor of the cup: a cap, not a fan (see medalMesh)
  for (let k = 0; k < CAP; k++) { const a = (k / CAP) * 2 * Math.PI; turned.pos.push(RC * Math.cos(a) * K, (y1 + 0.085 - YC) * K, RC * Math.sin(a) * K); turned.nor.push(0, 1, 0); turned.uv.push((k / CAP) * 4, len * 2); }
  zigzag(turned, cb);
  // the plinth: two square blocks, every edge broken with a small flat chamfer
  const milled = mk();
  const ring = (h, k, y) => [[h, -(h - k)], [h, h - k], [h - k, h], [-(h - k), h], [-h, h - k], [-h, -(h - k)], [-(h - k), -h], [h - k, -h]].map(([x, z]) => [x * K, (y - YC) * K, z * K]);
  for (const [h, ya, yb] of [[0.40, 0, 0.12], [0.30, 0.12, 0.22]]) {
    const ch = 0.011, R0 = ring(h, ch, ya), R1 = ring(h, ch, yb - ch), R2 = ring(h - ch, ch, yb), mid = [0, ((ya + yb) / 2 - YC) * K, 0];
    for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; face(milled, [R0[i], R0[j], R1[j], R1[i]], mid); face(milled, [R1[i], R1[j], R2[j], R2[i]], mid); }
    face(milled, R2, mid); face(milled, R0, mid);
  }
  return { turned, milled };
}
// blackened steel, two finishes: turned (the highlight runs up the cup, across the tool marks) and milled
const trophy = (id) => writeParts(id, trophyMesh(), {
  turned: { color: '#62646A', rough: 0.3, aniso: [0.6, Math.PI / 2] },
  milled: { color: '#54565B', rough: 0.4 },
}, 'turned cup on a milled plinth, plain PBR steel; the two Tripo takes were rejected');

// ---------- the blade: a ground bar with one honed bevel, a slanted tip and a blackened grip ----------
function bladeMesh() {
  const w = 0.105, t = 0.012, b = 0.036, x0 = 0.30, slope = 0.85; // width, thickness, bevel, where the grip starts, the tip's slant
  const sec = [[w / 2, t / 2], [w / 2, -t / 2], [-w / 2 + b, -t / 2], [-w / 2, 0], [-w / 2 + b, t / 2]]; // [y, z]: spine, back, bevel, edge, bevel
  const tipX = (y) => -0.5 + slope * (y + w / 2);
  const A = sec.map(([y, z]) => [x0 + 0.02, y, z]), B = sec.map(([y, z]) => [tipX(y), y, z]);
  const uv = (q) => [q[0] * 1.4, (q[1] + q[2]) * 1.4], mid = [0, 0.01, 0]; // u runs along the blade: the grind lines cross it
  const ground = mk(), honed = mk(), grip = mk();
  for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; face(i === 2 || i === 3 ? honed : ground, [A[i], A[j], B[j], B[i]], mid, uv); }
  face(ground, A, mid, uv); face(ground, B, mid, uv);
  // the grip: an eight-sided bar flush with the spine
  const gw = 0.074, gt = 0.036, gc = 0.009, yc = w / 2 - gw / 2 + 0.004, x1 = 0.5, e = 0.006;
  const oct = (hw, ht) => [[hw, ht - gc], [hw - gc, ht], [-(hw - gc), ht], [-hw, ht - gc], [-hw, -(ht - gc)], [-(hw - gc), -ht], [hw - gc, -ht], [hw, -(ht - gc)]];
  const R = (x, hw, ht) => oct(hw, ht).map(([y, z]) => [x, yc + y, z]);
  const rings = [R(x0, gw / 2 - e, gt / 2 - e), R(x0 + e, gw / 2, gt / 2), R(x1 - e, gw / 2, gt / 2), R(x1, gw / 2 - e, gt / 2 - e)], gm = [(x0 + x1) / 2, yc, 0];
  for (let k = 0; k < 3; k++) for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; face(grip, [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], gm, uv); }
  face(grip, rings[0], gm, uv); face(grip, rings[3], gm, uv);
  return { ground, honed, grip };
}
const blade = (id) => writeParts(id, bladeMesh(), {
  ground: { color: '#74767B', rough: 0.3, aniso: [0.5, 0], grind: 0.3 }, // satin, ground across its width: the light runs along it
  honed: { color: '#B4B6BA', rough: 0.14 },
  grip: { color: '#3C3D40', rough: 0.4 },
}, 'ground bar, honed bevel and grip, plain PBR steel; the Tripo take was rejected');
const BUILD = { trophy, blade };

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
