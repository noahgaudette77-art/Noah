// Product renders of the rendered objects (DESIGN.md §5), so the app never needs 3D for the common case.
// three.js in headless Chromium (Playwright, WebGL on SwiftShader): physically based, ACES tone mapping,
// transparent background, a soft contact shadow baked in. One light for everything: the graded room
// environment from tools/gen-objects.mjs (the lamp is painted into it), an amber key from the lamp's
// direction and a cold rim. Metal also gets reflection cards (RENDERS below).
//
//   node tools/render-objects.mjs [id...]          stills and @512 copies (default: all)
//   node tools/render-objects.mjs --sheet [dir]    contact sheets of the stills on soot and on bone
//   node tools/render-objects.mjs --probe <glb> <out.png>   six axis views of any glb (to find its orientation)
//
// Output: public/assets/objects/renders/<id>.webp        1024x1024, alpha
//         public/assets/objects/renders/<id>@512.webp    512x512, alpha
//         public/assets/objects/renders/<id>-spin.webp   only for an id with `spin: true` (none now: a medal is
//                                                        struck, not turned): 6x4 cells of 320 px, 24 frames
// The three medal stills are post-processed (`post`): their raw renders go to tools/.raw/renders, and
// tools/grade-brass.py then writes the shipped files (and their manifest entries) from them. `node
// tools/render-objects.mjs medal-iron medal-brass medal-iron-plain` does both; by hand it is
//   RENDER_OUT=tools/.raw/renders node tools/render-objects.mjs medal-iron medal-brass medal-iron-plain
//   python3 -I tools/grade-brass.py tools/.raw/renders public/assets/objects/renders
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import sharp from 'sharp';
import { ASSETS, RAW, ROOT, ensureDir, record } from './lib.mjs';
import { LAMP, RIM } from './gen-objects.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
// RENDER_OUT=<dir> and RENDER_CFG='{"blade":{"tilt":[0,-10,38]}}' are for trying a look without touching the shipped files
const OUT = ensureDir(process.env.RENDER_OUT ?? join(ASSETS, 'objects', 'renders'));
const TRY = JSON.parse(process.env.RENDER_CFG ?? '{}');
const kb = (f) => `${(statSync(f).size / 1024).toFixed(0)} KB`;

// rig 'flat': the object lies on a sheet facing the camera, the shadow falls on the sheet.
// rig 'stand': the object stands on the floor, seen from a little above.
// cards: what a product photographer hangs around metal so it has something to reflect (see environment() in the
// page). They are panels of the lamp's own light, in the renderer's frame (camera on +Z, +Y up); the room and its
// lamp stay as they are. A standing object gets a tall strip at the lamp's side, a cold strip behind for the rim, a
// panel behind for its top faces and the bounce off the sheet for its front. The medals get none: the overhead lamp
// alone (a studio panel at the top left made them read as stock coins).
const STAND_CARDS = [
  { dir: [-0.75, 0.35, 0.55], size: 11, stretch: [1, 3.2], power: 5 }, { dir: [0.2, 0.75, 0.6], size: 24, power: 1.2 },
  { dir: [0.9, 0.1, -0.25], size: 5, stretch: [1, 5], power: 6, color: '#DDE3E6' },
  { dir: [0, 0.3, -0.95], size: 14, stretch: [2.5, 1], power: 1.8 }, { dir: [0.25, -0.25, 0.93], size: 16, stretch: [2, 1], power: 1.1 },
];
const GRAZE = [0.75, -0.35, 0.3]; // the cold rim light for the flat rig: low, from the side away from the lamp, so every raised edge shows
// The medals hang on the wall under the lamp (DESIGN.md: one lamp, every surface lit from above by it). The key is
// straight overhead and a little in front, with no studio panels: the upper bevels catch it, the lower rim falls
// away, and the metal is satin (roughness doubled), not a mirror. The record's enamel ring is inlaid in the band
// between the field's wall and the border's groove (tools/gen-objects.mjs M.step to M.g2), in --blood.
// tools/grade-brass.py then grades the brass, cleans both metals and grades the enamel (render to tools/.raw/renders).
const OVERHEAD = [0, 0.9, 0.44];
const ENAMEL = { r: [0.3835, 0.4105], z: 0.0422, dome: 0.0012, color: '#8A0611', rough: 0.3, clear: 0.06 };
const MEDAL = { rig: 'flat', fill: 0.8, lamp: OVERHEAD, cards: [], mat: { rough: 2 }, rimDir: GRAZE, rimLight: 0.4, enamel: ENAMEL, post: true };
export const RENDERS = {
  'medal-iron': { src: 'assets/objects/medal-iron.glb', ...MEDAL },
  'medal-brass': { src: 'assets/objects/medal-brass.glb', ...MEDAL },
  // the medal not earned yet: the same iron blank before its record's enamel is laid in (Medal.tsx earned={false})
  'medal-iron-plain': { src: 'assets/objects/medal-iron.glb', ...MEDAL, enamel: null },
  seal: { src: 'assets/objects/seal.glb', rig: 'flat' }, // wax is not metal: the lamp alone
  trophy: { src: 'assets/objects/trophy.glb', rig: 'stand', turn: [0, 24, 0], fill: 1.3, look: [0, -0.01], cards: STAND_CARDS },
  // the blade's flat mirrors one small patch of the room: a tight panel puts the light on its tip, a cold one on its bevel
  blade: {
    src: 'assets/objects/blade.glb', rig: 'flat', tilt: [0, 0, 38], fill: 0.84, key: 0.25, rimLight: 0.5, rimDir: GRAZE,
    cards: [{ dir: [-0.15, 0.5, 0.85], size: 20, power: 0.25 }, { dir: [-0.05, -0.04, 1], size: 3.5, power: 10 }, { dir: [0.15, -0.3, 0.945], size: 4, power: 5, color: '#E6EAEC' }],
  },
  // No dumbbell: props/prop-dumbbell.glb was tried as it is (a molten orange rock) and in plain cast iron (lumpy heads,
  // a bent handle). It does not pass as a product photograph, so it is not rendered.
};

// ---------- the page ----------
const PAGE = /* html */ `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#000">
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const loader = new GLTFLoader();
loader.setDRACOLoader(new DRACOLoader().setDecoderPath('/three/examples/jsm/libs/draco/gltf/'));
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
const load = async (url) => { if (!cache.has(url)) cache.set(url, (await loader.loadAsync(url)).scene); return cache.get(url); };

// the environment: linear float RGB, row 0 at the top (tools/gen-objects.mjs env). Cards are what a product
// photographer hangs around the object so metal has something to reflect: soft panels of the lamp's own light,
// added to the room before it is filtered. { dir, size (degrees, gaussian), color, power, stretch [across, up] }
let envRaw = null;
const envs = new Map();
async function environment(studio, cards = []) {
  if (studio) { // neutral, for --probe only
    return new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  }
  const id = JSON.stringify(cards);
  if (envs.has(id)) return envs.get(id);
  const W = 2048, H = 1024;
  envRaw ??= new Float32Array(await (await fetch('/raw/objects/env-room.f32')).arrayBuffer());
  const f = Float32Array.from(envRaw);
  for (const c of cards) {
    const d0 = new THREE.Vector3().fromArray(c.dir).normalize();
    const col = new THREE.Color(c.color ?? '#FFE2BF'); // linear
    const right = new THREE.Vector3(0, 1, 0).cross(d0).normalize(), up = d0.clone().cross(right);
    const sx = (c.size * (c.stretch?.[0] ?? 1)) * Math.PI / 180, sy = (c.size * (c.stretch?.[1] ?? 1)) * Math.PI / 180;
    const v = new THREE.Vector3();
    for (let y = 0; y < H; y++) {
      const lat = (0.5 - (y + 0.5) / H) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
      for (let x = 0; x < W; x++) {
        const lon = ((x + 0.5) / W - 0.5) * 2 * Math.PI;
        v.set(cl * Math.cos(lon), sl, cl * Math.sin(lon));
        const f0 = v.dot(d0); if (f0 <= 0.05) continue;
        const a = Math.atan2(v.dot(right), f0) / sx, b = Math.atan2(v.dot(up), f0) / sy;
        const e = a * a + b * b; if (e > 18) continue;
        const k = c.power * Math.exp(-0.5 * e), o = (y * W + x) * 3;
        f[o] += k * col.r; f[o + 1] += k * col.g; f[o + 2] += k * col.b;
      }
    }
  }
  const d = new Uint16Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = ((H - 1 - y) * W + x) * 3, o = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) d[o + c] = THREE.DataUtils.toHalfFloat(Math.min(f[s + c], 60000));
    d[o + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  const env = new THREE.PMREMGenerator(renderer).fromEquirectangular(t).texture;
  t.dispose();
  envs.set(id, env);
  return env;
}

// soft contact shadow (after the three.js contact-shadow example): depth seen from the sheet, blurred twice
function contactShadow(size, reach, res = 512) {
  const g = new THREE.Group();
  const rt = new THREE.WebGLRenderTarget(res, res); rt.texture.generateMipmaps = false;
  const rtB = new THREE.WebGLRenderTarget(res, res); rtB.texture.generateMipmaps = false;
  const geo = new THREE.PlaneGeometry(size, size).rotateX(Math.PI / 2);
  const plane = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture, transparent: true, depthWrite: false, toneMapped: false }));
  plane.renderOrder = -1; plane.scale.y = -1; g.add(plane);
  const blurPlane = new THREE.Mesh(geo); blurPlane.visible = false; g.add(blurPlane);
  const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, reach);
  cam.rotation.x = Math.PI / 2; g.add(cam);
  const depth = new THREE.MeshDepthMaterial(); depth.userData.darkness = { value: 1 };
  depth.onBeforeCompile = (sh) => {
    sh.uniforms.darkness = depth.userData.darkness;
    sh.fragmentShader = 'uniform float darkness;\\n' + sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );');
  };
  depth.depthTest = false; depth.depthWrite = false;
  const hb = new THREE.ShaderMaterial(HorizontalBlurShader); hb.depthTest = false;
  const vb = new THREE.ShaderMaterial(VerticalBlurShader); vb.depthTest = false;
  const blur = (amount) => {
    blurPlane.visible = true;
    blurPlane.material = hb; hb.uniforms.tDiffuse.value = rt.texture; hb.uniforms.h.value = amount / 256;
    renderer.setRenderTarget(rtB); renderer.render(blurPlane, cam);
    blurPlane.material = vb; vb.uniforms.tDiffuse.value = rtB.texture; vb.uniforms.v.value = amount / 256;
    renderer.setRenderTarget(rt); renderer.render(blurPlane, cam);
    blurPlane.visible = false;
  };
  g.userData.update = (scene, { darkness = 1, soft = 3, opacity = 0.8 }) => {
    plane.visible = false; plane.material.opacity = opacity; depth.userData.darkness.value = darkness;
    const bg = scene.background; scene.background = null; scene.overrideMaterial = depth;
    const a = renderer.getClearAlpha(); renderer.setClearAlpha(0);
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    scene.overrideMaterial = null;
    blur(soft); blur(soft * 0.4);
    renderer.setRenderTarget(null); renderer.setClearAlpha(a); scene.background = bg; plane.visible = true;
  };
  return g;
}

window.renderObject = async (c) => {
  const px = c.px ?? 2048;
  renderer.setSize(px, px, false);
  renderer.toneMappingExposure = c.exposure ?? 1;
  const scene = new THREE.Scene();
  scene.environment = await environment(c.studio, c.cards ?? []);
  scene.environmentIntensity = c.env ?? 1;

  // the model, centred, largest side 1
  const src = (await load(c.url)).clone(true);
  const box = new THREE.Box3().setFromObject(src);
  const sz = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  const k = 1 / Math.max(sz.x, sz.y, sz.z);
  const model = new THREE.Group(); src.position.copy(ctr).multiplyScalar(-k); src.scale.setScalar(k); model.add(src);
  const half = sz.clone().multiplyScalar(k / 2);
  const aniso = renderer.capabilities.getMaxAnisotropy();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    const m = o.material = o.material.clone();
    for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) if (t) t.anisotropy = aniso;
    const g = c.mat ?? {};
    if (g.plain) { // drop the model's own paint: one plain metal, its relief kept
      m.map = null; m.metalnessMap = null; m.roughnessMap = null; m.emissiveMap = null; m.emissive?.set(0);
      m.color.set(g.plain); m.roughness = 1; m.metalness = 1;
    }
    if (g.rough != null) m.roughness *= g.rough;
    if (g.roughness != null) { m.roughness = g.roughness; if (g.plain || g.flatRough) m.roughnessMap = null; }
    if (g.metal != null) m.metalness = g.metal;
    if (g.tint) m.color.multiply(new THREE.Color().fromArray(g.tint));
    if (g.normal != null && m.normalMap) m.normalScale.setScalar(g.normal);
    m.envMapIntensity = 1;
  });
  // a ring of vitreous enamel inlaid in a turned band of the face: { r: [inner, outer], z, dome, color, rough, clear }
  // in the model's own units. The band is turned as a shallow dome (outer edge first, so its normals face the
  // camera), glossy under a clear coat, so the lamp leaves one soft highlight along its upper arc.
  if (c.enamel) {
    const e = c.enamel, pts = [], N = 16;
    for (let i = 0; i <= N; i++) { const t = i / N; pts.push(new THREE.Vector2(e.r[1] + (e.r[0] - e.r[1]) * t, e.z + (e.dome ?? 0) * Math.sin(Math.PI * t))); }
    const geo = new THREE.LatheGeometry(pts, 256).rotateX(Math.PI / 2);
    const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(e.color), metalness: 0, roughness: e.rough ?? 0.32, clearcoat: 1, clearcoatRoughness: e.clear ?? 0.1, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(geo, mat);
    ring.castShadow = ring.receiveShadow = true;
    src.add(ring);
  }
  if (c.turn) model.rotation.set(...c.turn.map((d) => d * Math.PI / 180));

  // pose: the object and the sheet (or floor) it rests on move together
  const pose = new THREE.Group(); scene.add(pose);
  const spinner = new THREE.Group(); spinner.add(model); pose.add(spinner);
  const tb = new THREE.Box3().setFromObject(model); // after 'turn'
  const h = tb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const flat = c.rig === 'flat';
  // two shadows: a tight one where the object touches, and a softer one thrown away from the lamp
  const shadows = c.studio ? [] : (c.shadows ?? [{ soft: 1.1, opacity: 0.7, reach: 0.12 }, { soft: 4.2, opacity: 0.42, reach: 0.6, shift: [0.03, -0.045] }])
    .map((o) => Object.assign(contactShadow(c.shadowSize ?? 2.4, o.reach), { userData2: o }));
  for (const sh of shadows) pose.add(sh);
  const yaw = (c.yaw ?? 0) * Math.PI / 180;
  spinner.rotation.y = yaw;
  if (flat) {
    // the sheet is the plane z = 0 of the pose; a spinning medal stays in touch with it
    spinner.position.z = h.x * Math.abs(Math.sin(yaw)) + h.z * Math.abs(Math.cos(yaw));
    for (const sh of shadows) { sh.rotation.x = Math.PI / 2; sh.position.set(sh.userData2.shift?.[0] ?? 0, sh.userData2.shift?.[1] ?? 0, 0); }
    pose.rotation.set(...[0, 1, 2].map((i) => (c.tilt?.[i] ?? 0) * Math.PI / 180));
  } else {
    spinner.position.y = h.y;
    pose.position.y = -h.y;
    for (const sh of shadows) sh.position.set(sh.userData2.shift?.[0] ?? 0, 0, -(sh.userData2.shift?.[1] ?? 0));
  }

  // the lamp (amber key, from the direction painted into the environment) and a faint cold rim
  if (!c.studio) {
    const key = new THREE.DirectionalLight(new THREE.Color(c.keyColor ?? '#FFE2BF'), c.key ?? 2.2);
    key.position.fromArray(c.lamp).multiplyScalar(4); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01;
    Object.assign(key.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 1, far: 8 });
    scene.add(key);
    const rim = new THREE.DirectionalLight(new THREE.Color(c.rimColor ?? '#DDE3E6'), c.rimLight ?? 0.9);
    rim.position.fromArray(c.rimDir ?? c.rim).multiplyScalar(4); scene.add(rim);
  }

  // a long lens, framed on the object
  const cam = new THREE.PerspectiveCamera(c.fov ?? 20, 1, 0.1, 50);
  const el = (c.elev ?? (flat ? 0 : 14)) * Math.PI / 180, az = (c.azim ?? 0) * Math.PI / 180;
  const fill = c.fill ?? (flat ? 0.76 : 0.8); // share of the frame the object takes
  const r = c.radius ?? (flat ? Math.max(h.x, h.y) : h.length());
  const dist = r / (fill * Math.tan((cam.fov / 2) * Math.PI / 180));
  cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist);
  const look = new THREE.Vector3(c.look?.[0] ?? 0, c.look?.[1] ?? 0, 0);
  cam.position.add(look); cam.lookAt(look);
  if (c.view) { cam.position.fromArray(c.view).multiplyScalar(dist); cam.up.fromArray(c.up ?? [0, 1, 0]); cam.lookAt(0, 0, 0); }

  scene.updateMatrixWorld(true);
  for (const sh of shadows) sh.visible = false;
  for (const sh of shadows) { sh.visible = true; sh.userData.update(scene, sh.userData2); sh.visible = false; }
  for (const sh of shadows) sh.visible = true;
  renderer.setRenderTarget(null); renderer.clear();
  renderer.render(scene, cam);
  return canvas.toDataURL('image/png');
};
window.ready = true;
</script>`;

// ---------- a tiny static server: three from node_modules, the assets, the raw environment ----------
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.f32': 'application/octet-stream', '.json': 'application/json' };
const MOUNT = { '/three/': join(ROOT, 'node_modules', 'three'), '/assets/': ASSETS, '/raw/': RAW };
function serve() {
  const extra = new Map(); // url -> absolute file (for --probe)
  const srv = createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
    let file = extra.get(url);
    for (const [m, dir] of Object.entries(MOUNT)) if (!file && url.startsWith(m)) { const f = normalize(join(dir, url.slice(m.length))); if (f.startsWith(dir)) file = f; }
    if (!file || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}/`, extra, close: () => srv.close() })));
}

async function session() {
  const srv = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text()); });
  await page.goto(srv.url);
  await page.waitForFunction('window.ready === true', null, { timeout: 60000 });
  const shot = async (cfg) => Buffer.from((await page.evaluate((c) => window.renderObject(c), { lamp: LAMP.dir, rim: RIM.dir, ...cfg })).split(',')[1], 'base64');
  return { srv, shot, close: async () => { await browser.close(); srv.close(); } };
}

/** WebP with alpha under a byte budget: step the quality down until it fits. */
async function webp(img, file, max) {
  for (const q of [90, 84, 78, 72, 66, 60, 54, 48, 42, 36]) {
    await img.clone().webp({ quality: q, alphaQuality: 90, effort: 6, smartSubsample: true }).toFile(file);
    if (statSync(file).size <= max) return q;
  }
  return 0;
}

async function render(ids) {
  const s = await session();
  // the medals' raw renders, for tools/grade-brass.py (unless RENDER_OUT asks for everything in one place)
  const RAWR = join(RAW, 'renders');
  let post = false;
  try {
    for (const id of ids) {
      const c = { ...RENDERS[id], ...TRY[id] };
      const glb = join(ASSETS, '..', c.src);
      if (!existsSync(glb)) { console.log(`skip ${id}: ${c.src} is missing`); continue; }
      const cfg = { ...c, url: '/' + c.src };
      const png = await s.shot({ ...cfg, px: 2048 });
      const dir = c.post && !process.env.RENDER_OUT ? ensureDir(RAWR) : OUT;
      post ||= !!c.post;
      const still = join(dir, `${id}.webp`), half = join(dir, `${id}@512.webp`);
      await webp(sharp(png).resize(1024, 1024, { kernel: 'lanczos3' }), still, 140 * 1024);
      await webp(sharp(png).resize(512, 512, { kernel: 'lanczos3' }), half, 50 * 1024);
      const files = [`assets/objects/renders/${id}.webp`, `assets/objects/renders/${id}@512.webp`];
      let line = `${id}: ${kb(still)}, @512 ${kb(half)}`;
      if (c.spin && !process.env.NO_SPIN) {
        const cells = [];
        for (let i = 0; i < 24; i++) {
          const f = await s.shot({ ...cfg, px: 640, yaw: i * 15 });
          cells.push({ input: await sharp(f).resize(320, 320, { kernel: 'lanczos3' }).png().toBuffer(), left: (i % 6) * 320, top: Math.floor(i / 6) * 320 });
        }
        const sheet = join(dir, `${id}-spin.webp`);
        const img = sharp(await sharp({ create: { width: 1920, height: 1280, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(cells).png().toBuffer());
        await webp(img, sheet, 500 * 1024);
        files.push(`assets/objects/renders/${id}-spin.webp`);
        line += `, spin ${kb(sheet)}`;
      }
      if (!process.env.RENDER_OUT && !c.post) record(`obj-render-${id}`, { tool: 'three.js in headless Chromium (tools/render-objects.mjs)', source: c.src, files, cost: 'free' });
      console.log(line);
    }
  } finally { await s.close(); }
  // the medals are graded into the app from their raw renders (it records their manifest entries)
  if (post && !process.env.RENDER_OUT) execFileSync('python3', ['-I', join(ROOT, 'tools', 'grade-brass.py'), RAWR, join(ASSETS, 'objects', 'renders')], { stdio: 'inherit' });
}

async function sheet(dir) {
  const ids = Object.keys(RENDERS).filter((id) => existsSync(join(OUT, `${id}.webp`)));
  const cell = 640;
  for (const [name, bg] of [['soot', '#0D0B09'], ['bone', '#EEE9DE']]) {
    const tiles = await Promise.all(ids.map(async (id, i) => ({ input: await sharp(join(OUT, `${id}.webp`)).resize(cell, cell).png().toBuffer(), left: (i % 3) * cell, top: Math.floor(i / 3) * cell })));
    const dst = join(ensureDir(dir), `objects-sheet-${name}.png`);
    await sharp({ create: { width: cell * 3, height: cell * Math.ceil(ids.length / 3), channels: 3, background: bg } }).composite(tiles).png().toFile(dst);
    console.log(dst);
  }
}

async function probe(glb, out) {
  const s = await session();
  try {
    s.srv.extra.set('/probe.glb', glb);
    const views = [[0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0], [1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, -1], [0, -1, 0, 0, 0, 1]]; // +Z -Z +X -X +Y -Y
    const tiles = [];
    for (const [i, v] of views.entries()) {
      const png = await s.shot({ url: '/probe.glb', studio: true, px: 640, view: v.slice(0, 3), up: v.slice(3), fill: 0.9, exposure: 1.1 });
      tiles.push({ input: await sharp(png).flatten({ background: '#3a3a3a' }).png().toBuffer(), left: (i % 3) * 640, top: Math.floor(i / 3) * 640 });
    }
    await sharp({ create: { width: 1920, height: 1280, channels: 3, background: '#3a3a3a' } }).composite(tiles).png().toFile(out);
    console.log(`${out}  (views: +Z -Z +X / -X +Y -Y)`);
  } finally { await s.close(); }
}

if (process.argv[1].endsWith('render-objects.mjs')) {
  const a = process.argv.slice(2);
  if (a[0] === '--probe') await probe(a[1], a[2]);
  else if (a[0] === '--sheet') await sheet(a[1] ?? join(RAW, 'objects'));
  else await render(a.length ? a.filter((id) => RENDERS[id] || console.error(`unknown: ${id}`)) : Object.keys(RENDERS));
}
