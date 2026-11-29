// Build metadata (vite define) and the service-worker update flow.
declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
export const BUILD_DATE = typeof __BUILD_DATE__ === 'string' ? __BUILD_DATE__ : '';

let apply: ((reload?: boolean) => Promise<void>) | null = null;
let waiting = false;
let reg: ServiceWorkerRegistration | undefined;
const subs = new Set<() => void>();
export const updateWaiting = () => waiting;
export const onUpdateChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function setUpdater(fn: (reload?: boolean) => Promise<void>, r?: ServiceWorkerRegistration) { apply = fn; if (r) reg = r; }
export function markWaiting() { waiting = true; subs.forEach((f) => f()); }
export const applyUpdate = () => { void apply?.(true); };
/** Ask the server for a new version now; resolves true if one is waiting afterwards. */
export async function checkForUpdate(): Promise<boolean> {
  try { await reg?.update(); } catch { /* offline */ }
  await new Promise((r) => setTimeout(r, 1200));
  return waiting;
}
