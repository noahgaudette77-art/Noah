// The live wall behind every screen (DESIGN.md section 6, Ambient, and section 8): one fixed canvas at z-index 0,
// lit in real time by the lamp. The still in src/styles/index.css (.backdrop) sits under it and is the designed
// fallback: it shows until the first frame lands, and for good if WebGL is missing or its context is lost.
//
// App.tsx mounts <Ambient /> right after the .backdrop div and calls setAmbientForPath(path) on every route change.
// Anything else talks to the wall through `ambient`:
//   ambient.pulse('surge')    a set is logged: the lamp swells and settles
//   ambient.pulse('dim')      rest starts: the room goes down and stays down
//   ambient.pulse('restore')  rest ends: the room comes back up (a route change also restores it)
//   ambient.pulse('leak')     the record, the Cold Open: red light from the right edge, then it drains away
//   ambient.pulse('flicker')  one dip of the lamp (dropped if it would be the fourth in a second)
//   ambient.set({ level: 0 }) override parts of the scene, eased; ambient.set(null) drops the overrides
import { createElement, useEffect, useRef, useState } from 'react';
import { useStore } from '../logic/store';
import { pulse, set, setCalm, setPath, setTilt, start, stats } from './engine';

export type { Pulse } from './engine';
export type { Scene, SceneName } from './scenes';
export { SCENES, sceneForPath, sceneNameForPath } from './scenes';

/** The wall's remote control. Safe to call before the canvas mounts and when there is no WebGL at all. */
export const ambient = { pulse, set, stats };

/** Tell the wall which page is on screen: it eases to that page's scene over 900 ms. */
export function setAmbientForPath(path: string): void { setPath(path); }

/** The ambient layer: one canvas behind everything. Renders nothing once WebGL has failed. */
export function Ambient(): JSX.Element | null {
  const ref = useRef<HTMLCanvasElement>(null);
  const [gone, setGone] = useState(false);
  // the app's own switches for a still room: battery saver, data saver, clean mode
  const calm = useStore((s) => s.settings.battery === 'on' || s.settings.dataSaver || s.settings.clean);
  const tilt = useStore((s) => s.settings.gyro);
  useEffect(() => { setCalm(calm); }, [calm]);
  useEffect(() => { setTilt(tilt); return () => setTilt(false); }, [tilt]);
  useEffect(() => (ref.current ? start(ref.current, () => setGone(true)) : undefined), []);
  if (gone) return null;
  return createElement('canvas', {
    ref,
    'aria-hidden': true,
    style: {
      position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 0, display: 'block', pointerEvents: 'none',
      opacity: 0, transition: 'opacity var(--dur-slow) var(--ease-weight)',
    },
  });
}

if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __ambient: typeof ambient }).__ambient = ambient;
