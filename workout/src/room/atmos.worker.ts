// Worker entry: the atmosphere renders here, on an OffscreenCanvas, off the main thread.
import { type Msg, Renderer } from './atmosRender';

let r: Renderer | null = null;
self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.t === 'init') {
    try { r = new Renderer(m.canvas!, m.colours, m.w, m.h, m.scale, m.still, () => (self as unknown as Worker).postMessage('first')); }
    catch { (self as unknown as Worker).postMessage('fail'); }
    return;
  }
  r?.handle(m);
};
