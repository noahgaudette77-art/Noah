// The live wall behind every screen (DESIGN.md section 6, Ambient, and section 8): one fixed canvas at z-index 0,
// lit in real time by the lamp. The still in src/styles/index.css (.backdrop) sits under it and is the designed
// fallback: it shows until the first frame lands. If WebGL is missing, would run in software, or its context is
// lost, a rendered still of the same wall (tools/render-wall-stills.mjs) takes the canvas's place for good.
//
// App.tsx mounts <Ambient /> right after the .backdrop div and calls setAmbientForPath(path) once each cut is over.
// Anything else talks to the wall through `ambient`:
//   ambient.pulse('surge')    a set is logged: the lamp swells and settles
//   ambient.pulse('dim')      rest starts: the room goes down and stays down
//   ambient.pulse('restore')  rest ends: the room comes back up (a route change also restores it)
//   ambient.pulse('leak')     the record, the Cold Open: red light from the right edge, then it drains away
//   ambient.pulse('flicker')  one dip of the lamp (dropped if it would be the fourth in a second)
//   ambient.set({ level: 0 }) override parts of the scene, eased; ambient.set(null) drops the overrides
//   ambient.hold(true)        something opaque covers the wall: draw nothing until ambient.hold(false)
import { createElement, useEffect, useRef, useState } from 'react';
import { useStore } from '../logic/store';
import { currentPath, dimLevel, hold, pulse, set, setCalm, setPath, setTilt, start, stats, subscribe } from './engine';
import { sceneNameForPath } from './scenes';
import './ambient.css';

export type { Pulse } from './engine';
export type { Scene, SceneName } from './scenes';
export { SCENES, sceneForPath, sceneNameForPath } from './scenes';

/** The wall's remote control. Safe to call before the canvas mounts and when there is no WebGL at all. */
export const ambient = { pulse, set, stats, hold };

/** Tell the wall which page is on screen: it eases to that page's scene over 900 ms. */
export function setAmbientForPath(path: string): void { setPath(path); }

const stillUrl = (name: string) => `${import.meta.env.BASE_URL}assets/iron/still-${name}.webp`;
const stillState = () => ({ name: sceneNameForPath(currentPath() ?? '/'), dim: dimLevel() });

/** The wall without WebGL: a rendered still per scene, cross-faded on a route change and dimmed for a rest. */
function Still(): JSX.Element {
  const [dim, setDim] = useState(() => dimLevel());
  // at most two layers: the scene on the wall, and the one arriving over it
  const [layers, setLayers] = useState<string[]>([]);
  useEffect(() => {
    let live = true, wanted = '';
    const follow = () => {
      const s = stillState();
      setDim(s.dim);
      if (s.name === wanted) return;
      wanted = s.name;
      const img = new Image();
      img.src = stillUrl(s.name);
      const land = () => { if (live && wanted === s.name) setLayers((l) => (l[l.length - 1] === s.name ? l : [...l.slice(-1), s.name])); };
      (img.decode ? img.decode() : Promise.reject()).then(land, () => { img.onload = land; if (img.complete && img.naturalWidth) land(); });
    };
    follow();
    const off = subscribe(follow);
    return () => { live = false; off(); };
  }, []);
  return createElement('div', { 'aria-hidden': true, className: 'wall-still', style: { opacity: dim } },
    layers.map((name, i) => createElement('div', { key: name, className: i ? 'is-in' : undefined, style: { backgroundImage: `url("${stillUrl(name)}")` } })));
}

/** The ambient layer: one canvas behind everything, or the still once WebGL has failed. */
export function Ambient(): JSX.Element | null {
  const ref = useRef<HTMLCanvasElement>(null);
  const [gone, setGone] = useState(false);
  // the app's own switches for a still room: battery saver, data saver, clean mode
  const calm = useStore((s) => s.settings.battery === 'on' || s.settings.dataSaver || s.settings.clean);
  const tilt = useStore((s) => s.settings.gyro);
  useEffect(() => { setCalm(calm); }, [calm]);
  useEffect(() => { setTilt(tilt); return () => setTilt(false); }, [tilt]);
  useEffect(() => (ref.current ? start(ref.current, () => setGone(true)) : undefined), []);
  if (gone) return createElement(Still);
  return createElement('canvas', {
    ref,
    className: 'wall-live',
    'aria-hidden': true,
    style: {
      position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 0, display: 'block', pointerEvents: 'none',
      opacity: 0, transition: 'opacity var(--dur-slow) var(--ease-weight)',
    },
  });
}

if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __ambient: typeof ambient }).__ambient = ambient;
