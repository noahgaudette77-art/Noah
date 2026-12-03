// The hero blade: a Tripo3D hatchet (glTF, meshopt) lit by a Poly Haven studio HDRI, chrome and black lacquer,
// with a cold key, a crimson rim and a light that sweeps the edge so it catches. Lazy chunk: three.js only loads
// when the Cold Open or a hero moment asks for it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type BladeMode = 'intro' | 'hero';
export interface Blade { ready: Promise<boolean>; start: () => void; stop: () => void; dispose: () => void; render: () => void }

let model: Promise<THREE.Object3D | null> | null = null;
let envTex: Promise<THREE.Texture | null> | null = null;
/** Fetch the model and the HDRI ahead of time (safe to call repeatedly). */
export function preloadBlade() {
  if (!model) {
    const l = new GLTFLoader();
    l.setMeshoptDecoder(MeshoptDecoder);
    model = l.loadAsync('assets/coldopen/blade.glb').then((g) => g.scene).catch(() => null);
  }
  if (!envTex) envTex = new THREE.TextureLoader().loadAsync('assets/ph/studio_small_09_env.webp').catch(() => null);
  return Promise.all([model, envTex]);
}

export function mountBlade(canvas: HTMLCanvasElement, mode: BladeMode, opts: { still?: boolean } = {}): Blade {
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: mode === 'intro', powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = mode === 'intro' ? 1.05 : 1.15;
  r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(mode === 'intro' ? 30 : 26, 1, 0.1, 50);
  const size = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    r.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
  };
  size();
  const ro = new ResizeObserver(size); ro.observe(canvas);

  // cold key from above-left, a crimson rim from behind-below, and a narrow sweep light that crosses the edge
  const key = new THREE.DirectionalLight(0xdfe9ff, 2.2); key.position.set(-2, 3, 2.5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff1a24, 2.6); rim.position.set(1.5, -1.5, -2.5); scene.add(rim);
  const sweep = new THREE.PointLight(0xffffff, 0, 6, 1.6); scene.add(sweep);

  const pivot = new THREE.Group(); scene.add(pivot);
  let alive = true, raf = 0, t0 = 0;
  const ready = preloadBlade().then(([m, eq]) => {
    if (!alive) return false;
    if (eq) {
      eq.mapping = THREE.EquirectangularReflectionMapping; eq.colorSpace = THREE.SRGBColorSpace;
      const pm = new THREE.PMREMGenerator(r);
      scene.environment = pm.fromEquirectangular(eq).texture;
      scene.environmentIntensity = 0.9;
      pm.dispose();
    }
    if (!m) return false;
    const o = m.clone(true);
    o.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh) return;
      const old = mesh.material as THREE.MeshStandardMaterial;
      // chrome where the texture is light, black lacquer where it is dark: metal everywhere, mirror-smooth, a clear coat
      mesh.material = new THREE.MeshPhysicalMaterial({ map: old.map ?? null, color: 0xffffff, metalness: 1, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 });
    });
    const box = new THREE.Box3().setFromObject(o);
    const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    o.position.sub(c);
    const wrap = new THREE.Group();
    wrap.add(o);
    wrap.scale.setScalar(2 / Math.max(s.x, s.y, s.z));
    pivot.add(wrap);
    return true;
  });

  // pose over time (seconds)
  const pose = (t: number) => {
    if (mode === 'intro') {
      // the push-in: the camera drifts closer, the blade turns a few degrees and the sweep light runs along the edge
      const k = Math.min(1, t / 5.2), e = 1 - Math.pow(1 - k, 3);
      cam.position.set(0.1, 0.05, 7.2 - 1.4 * e); cam.lookAt(0, 0, 0);
      pivot.rotation.set(0.1, -1.05 + 0.6 * e, -0.28 + 0.04 * Math.sin(t * 0.8));
      pivot.position.set(-0.12, 0.05, 0);
      const sw = THREE.MathUtils.clamp((t - 1.6) / 2.4, 0, 1);
      sweep.position.set(-2.2 + 4.4 * sw, 1.3 - 1.0 * sw, 1.6);
      sweep.intensity = 26 * Math.sin(Math.PI * sw);
    } else {
      // hero: one slow turn that settles side-on, then a gentle breathe
      const k = Math.min(1, t / 2.2), e = 1 - Math.pow(1 - k, 4);
      cam.position.set(0, 0, 3.4); cam.lookAt(0, 0, 0);
      pivot.rotation.set(0.1, -Math.PI * 1.15 * (1 - e) - 0.45 + 0.05 * Math.sin(t * 0.7), -1.0);
      const sw = THREE.MathUtils.clamp((t - 0.9) / 1.6, 0, 1);
      sweep.position.set(-2 + 4 * sw, 1.1 - 0.8 * sw, 1.6);
      sweep.intensity = 22 * Math.sin(Math.PI * sw);
    }
  };
  const render = () => { pose(t0 ? (performance.now() - t0) / 1000 : 0); r.render(scene, cam); };
  const loop = () => {
    render();
    const t = (performance.now() - t0) / 1000;
    // the hero settles and stops drawing (battery); the intro runs until it is cut
    if (mode === 'hero' && t > 4) return;
    raf = requestAnimationFrame(loop);
  };
  return {
    ready,
    render,
    start: () => { t0 = performance.now(); cancelAnimationFrame(raf); if (opts.still) { t0 -= 4000; render(); } else loop(); },
    stop: () => cancelAnimationFrame(raf),
    dispose: () => {
      alive = false; cancelAnimationFrame(raf); ro.disconnect();
      scene.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { (m.material as THREE.Material).dispose(); } });
      scene.environment?.dispose();
      r.dispose(); r.forceContextLoss();
    },
  };
}
